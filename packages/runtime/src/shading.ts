import type {
  WebGLProgramParametersWithUniforms,
} from "three";
import * as THREE from "three";
import {
  layerHookTokens,
  type ShadingLayerDefinition,
  type ShadingLayerInstance,
} from "@gen-stage/contract";

export interface AttachedShadingLayer {
  definition: ShadingLayerDefinition<Record<string, unknown>>;
  instance: ShadingLayerInstance<Record<string, unknown>>;
}

interface LayerWithShader extends AttachedShadingLayer {
  shader: NonNullable<ShadingLayerInstance<Record<string, unknown>>["shader"]>;
}

const attachedMaterials = new WeakSet<THREE.Material>();

/** Attach resolved layers to every material-bearing mesh under a root. */
export function attachShadingLayers(
  root: THREE.Object3D,
  layers: AttachedShadingLayer[],
): void {
  if (layers.length === 0) return;
  const withShader = layers.map((layer) => {
    if (!layer.instance.shader) {
      throw new Error(`Shading layer "${layer.definition.id}" did not provide a shader`);
    }
    return { ...layer, shader: layer.instance.shader };
  });

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material || attachedMaterials.has(material)) continue;
      attachToMaterial(material, withShader);
      attachedMaterials.add(material);
    }
  });
}

function attachToMaterial(
  material: THREE.Material,
  layers: LayerWithShader[],
): void {
  const vertexLayers = layers.filter((layer) => layer.definition.hook === "vertex");
  const baseColorLayers = layers.filter((layer) => layer.definition.hook === "baseColor");
  const unsupported = layers.filter(
    (layer) => layer.definition.hook !== "vertex" && layer.definition.hook !== "baseColor",
  );
  if (unsupported.length) {
    throw new Error(
      `Shading hook "${unsupported[0].definition.hook}" is not supported by this backend`,
    );
  }

  validateEntryNames(vertexLayers);
  validateEntryNames(baseColorLayers);

  if (material instanceof THREE.MeshStandardMaterial) {
    attachMaterialShader(material, vertexLayers, baseColorLayers);
    return;
  }
  if (material instanceof THREE.MeshBasicMaterial) {
    attachMaterialShader(material, vertexLayers, baseColorLayers);
    return;
  }
  if (material instanceof THREE.ShaderMaterial) {
    attachShaderMaterial(material, vertexLayers, baseColorLayers);
    return;
  }
  throw new Error(
    `Cannot attach shading layers to ${material.type}; expected MeshBasicMaterial, MeshStandardMaterial, or ShaderMaterial`,
  );
}

function attachMaterialShader(
  material: THREE.Material,
  vertexLayers: LayerWithShader[],
  baseColorLayers: LayerWithShader[],
): void {
  const previousCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey;

  material.onBeforeCompile = (
    shader: WebGLProgramParametersWithUniforms,
    renderer: THREE.WebGLRenderer,
  ) => {
    previousCompile.call(material, shader, renderer);
    if (vertexLayers.length) injectStandardVertex(shader, vertexLayers);
    if (baseColorLayers.length) injectStandardBaseColor(shader, baseColorLayers);
    mergeUniforms(shader.uniforms, [...vertexLayers, ...baseColorLayers]);
  };

  material.customProgramCacheKey = () => [
    previousCacheKey.call(material),
    "gs-layers",
    ...[...vertexLayers, ...baseColorLayers].map(
      (layer) => `${layer.definition.id}@${layer.definition.version}:${layer.definition.hook}`,
    ),
  ].join("|");

  material.needsUpdate = true;
}

function attachShaderMaterial(
  material: THREE.ShaderMaterial,
  vertexLayers: LayerWithShader[],
  baseColorLayers: LayerWithShader[],
): void {
  if (vertexLayers.length) {
    material.vertexShader = prependShader(
      material.vertexShader,
      [...vertexLayers],
      vertexCalls(vertexLayers),
      "GS_LAYER_VERTEX",
    );
  }
  if (baseColorLayers.length) {
    material.fragmentShader = prependShader(
      material.fragmentShader,
      [...baseColorLayers],
      baseColorCalls(baseColorLayers, "baseColor"),
      "GS_LAYER_BASE_COLOR",
    );
  }
  mergeUniforms(material.uniforms, [...vertexLayers, ...baseColorLayers]);
  material.needsUpdate = true;
}

function injectStandardVertex(
  shader: WebGLProgramParametersWithUniforms,
  layers: LayerWithShader[],
): void {
  const projectMarker = "#include <project_vertex>";
  if (!shader.vertexShader.includes(projectMarker)) {
    throw new Error("MeshStandardMaterial shader is missing <project_vertex>");
  }

  const calls = vertexCalls(layers, "gsLayerWorldPosition");
  const replacement = [
    "vec4 gsLayerWorldPosition = vec4( transformed, 1.0 );",
    "#ifdef USE_BATCHING",
    "gsLayerWorldPosition = batchingMatrix * gsLayerWorldPosition;",
    "#endif",
    "#ifdef USE_INSTANCING",
    "gsLayerWorldPosition = instanceMatrix * gsLayerWorldPosition;",
    "#endif",
    "gsLayerWorldPosition = modelMatrix * gsLayerWorldPosition;",
    ...calls,
    "vec4 mvPosition = viewMatrix * gsLayerWorldPosition;",
    "gl_Position = projectionMatrix * mvPosition;",
  ].join("\n");

  shader.vertexShader = prependShader(
    shader.vertexShader.replace(projectMarker, replacement),
    layers,
  );

  const worldMarker = "#include <worldpos_vertex>";
  if (shader.vertexShader.includes(worldMarker)) {
    shader.vertexShader = shader.vertexShader.replace(
      worldMarker,
      "vec4 worldPosition = gsLayerWorldPosition;",
    );
  }
}

function injectStandardBaseColor(
  shader: WebGLProgramParametersWithUniforms,
  layers: LayerWithShader[],
): void {
  const marker = `/* ${layerHookTokens.baseColor} */`;
  const calls = baseColorCalls(layers, "diffuseColor.rgb");
  if (shader.fragmentShader.includes(marker)) {
    shader.fragmentShader = shader.fragmentShader.replace(marker, calls.join("\n"));
  } else {
    const includeMarker = "#include <color_fragment>";
    if (!shader.fragmentShader.includes(includeMarker)) {
      throw new Error(
        "MeshStandardMaterial shader is missing <color_fragment> and the base-color hook token",
      );
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      includeMarker,
      `${includeMarker}\n${calls.join("\n")}`,
    );
  }
  shader.fragmentShader = prependShader(shader.fragmentShader, layers);
}

function prependShader(
  shader: string,
  layers: LayerWithShader[],
  calls?: string[],
  token?: string,
): string {
  if (calls && token) {
    const marker = `/* ${token} */`;
    if (!shader.includes(marker)) {
      throw new Error(`ShaderMaterial is missing the ${token} hook marker`);
    }
    shader = shader.replace(marker, calls.join("\n"));
  }
  return `${collectIncludes(layers)}\n${layers.map((layer) => layer.shader.source).join("\n")}\n${shader}`;
}

function vertexCalls(layers: LayerWithShader[], position = "worldPosition"): string[] {
  return layers.map((layer) => `${layer.shader.entry}(${position}, uv);`);
}

function baseColorCalls(
  layers: LayerWithShader[],
  variable: string,
  uv = "vUv",
): string[] {
  return layers.map((layer) => {
    const entry = `${layer.shader.entry}(${variable}, ${uv})`;
    switch (layer.definition.blend ?? "replace") {
      case "add":
        return `${variable} += ${entry};`;
      case "multiply":
        return `${variable} *= ${entry};`;
      case "mix":
        return `${variable} = mix(${variable}, ${entry}, 0.5);`;
      case "replace":
      default:
        return `${variable} = ${entry};`;
    }
  });
}

function collectIncludes(layers: LayerWithShader[]): string {
  const seen = new Set<string>();
  const sources: string[] = [];
  for (const layer of layers) {
    for (const chunk of layer.shader.includes ?? []) {
      if (seen.has(chunk.name)) continue;
      seen.add(chunk.name);
      sources.push(chunk.source);
    }
  }
  return sources.join("\n");
}

function mergeUniforms(
  uniforms: Record<string, unknown>,
  layers: LayerWithShader[],
): void {
  for (const layer of layers) {
    if (!layer.shader.uniforms) continue;
    Object.assign(uniforms, layer.shader.uniforms);
  }
}

function validateEntryNames(layers: LayerWithShader[]): void {
  const names = new Set<string>();
  for (const layer of layers) {
    if (!layer.shader.entry || !layer.shader.source) {
      throw new Error(`Shading layer "${layer.definition.id}" has an incomplete shader`);
    }
    if (names.has(layer.shader.entry)) {
      throw new Error(`Duplicate shading entry function: ${layer.shader.entry}`);
    }
    names.add(layer.shader.entry);
  }
}
