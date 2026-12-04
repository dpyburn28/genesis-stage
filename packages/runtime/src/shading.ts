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
  const normalLayers = layers.filter((layer) => layer.definition.hook === "normal");
  const emissiveLayers = layers.filter((layer) => layer.definition.hook === "emissive");
  const outputLayers = layers.filter((layer) => layer.definition.hook === "output");

  for (const group of [vertexLayers, baseColorLayers, normalLayers, emissiveLayers, outputLayers]) {
    validateEntryNames(group);
  }

  const hooks: MaterialHookLayers = {
    vertex: vertexLayers,
    baseColor: baseColorLayers,
    normal: normalLayers,
    emissive: emissiveLayers,
    output: outputLayers,
  };

  if (
    material instanceof THREE.MeshStandardMaterial
    || material instanceof THREE.MeshBasicMaterial
    || material instanceof THREE.MeshPhongMaterial
    || material instanceof THREE.MeshLambertMaterial
  ) {
    attachMaterialShader(material, hooks);
    return;
  }
  if (material instanceof THREE.ShaderMaterial) {
    attachShaderMaterial(material, hooks);
    return;
  }
  throw new Error(
    `Cannot attach shading layers to ${material.type}; expected MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial, or ShaderMaterial`,
  );
}

interface MaterialHookLayers {
  vertex: LayerWithShader[];
  baseColor: LayerWithShader[];
  normal: LayerWithShader[];
  emissive: LayerWithShader[];
  output: LayerWithShader[];
}

function allLayers(hooks: MaterialHookLayers): LayerWithShader[] {
  return [...hooks.vertex, ...hooks.baseColor, ...hooks.normal, ...hooks.emissive, ...hooks.output];
}

function attachMaterialShader(
  material: THREE.Material,
  hooks: MaterialHookLayers,
): void {
  const previousCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey;
  const layers = allLayers(hooks);

  material.onBeforeCompile = (
    shader: WebGLProgramParametersWithUniforms,
    renderer: THREE.WebGLRenderer,
  ) => {
    previousCompile.call(material, shader, renderer);
    if (hooks.vertex.length) injectStandardVertex(shader, hooks.vertex);
    if (hooks.baseColor.length) {
      injectStandardFragmentHook(shader, hooks.baseColor, layerHookTokens.baseColor, "#include <color_fragment>", "diffuseColor.rgb");
    }
    if (hooks.normal.length) {
      injectStandardFragmentHook(shader, hooks.normal, layerHookTokens.normal, "#include <normal_fragment_maps>", "normal", true);
    }
    if (hooks.emissive.length) {
      if (material instanceof THREE.MeshBasicMaterial) {
        injectStandardFragmentHook(shader, hooks.emissive, layerHookTokens.emissive, "#include <dithering_fragment>", "gl_FragColor.rgb");
      } else {
        injectStandardFragmentHook(shader, hooks.emissive, layerHookTokens.emissive, "#include <emissivemap_fragment>", "totalEmissiveRadiance");
      }
    }
    if (hooks.output.length) {
      injectStandardFragmentHook(shader, hooks.output, layerHookTokens.output, "#include <dithering_fragment>", "gl_FragColor.rgb");
    }
    mergeUniforms(shader.uniforms, layers);
  };

  material.customProgramCacheKey = () => [
    previousCacheKey.call(material),
    "gs-layers",
    ...layers.map(
      (layer) => `${layer.definition.id}@${layer.definition.version}:${layer.definition.hook}:${layer.definition.blend ?? "replace"}`,
    ),
  ].join("|");

  material.needsUpdate = true;
}

function attachShaderMaterial(
  material: THREE.ShaderMaterial,
  hooks: MaterialHookLayers,
): void {
  if (hooks.vertex.length) {
    material.vertexShader = prependShader(
      material.vertexShader,
      hooks.vertex,
      vertexCalls(hooks.vertex),
      layerHookTokens.vertex,
    );
  }
  const fragLayers: LayerWithShader[] = [];
  if (hooks.baseColor.length) {
    material.fragmentShader = replaceFragmentMarker(
      material.fragmentShader,
      blendCalls(hooks.baseColor, "baseColor"),
      layerHookTokens.baseColor,
    );
    fragLayers.push(...hooks.baseColor);
  }
  if (hooks.normal.length) {
    material.fragmentShader = replaceFragmentMarker(
      material.fragmentShader,
      [...blendCalls(hooks.normal, "normal"), "normal = normalize(normal);"],
      layerHookTokens.normal,
    );
    fragLayers.push(...hooks.normal);
  }
  if (hooks.emissive.length) {
    material.fragmentShader = replaceFragmentMarker(
      material.fragmentShader,
      blendCalls(hooks.emissive, "emissive"),
      layerHookTokens.emissive,
    );
    fragLayers.push(...hooks.emissive);
  }
  if (hooks.output.length) {
    material.fragmentShader = replaceFragmentMarker(
      material.fragmentShader,
      blendCalls(hooks.output, "gl_FragColor.rgb"),
      layerHookTokens.output,
    );
    fragLayers.push(...hooks.output);
  }
  if (fragLayers.length) {
    material.fragmentShader = prependShader(material.fragmentShader, fragLayers);
  }
  mergeUniforms(material.uniforms, allLayers(hooks));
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

function replaceFragmentMarker(
  shader: string,
  calls: string[],
  token: string,
): string {
  const marker = `/* ${token} */`;
  if (!shader.includes(marker)) {
    throw new Error(`ShaderMaterial is missing the ${token} hook marker`);
  }
  return shader.replace(marker, calls.join("\n"));
}

function injectStandardFragmentHook(
  shader: WebGLProgramParametersWithUniforms,
  layers: LayerWithShader[],
  token: string,
  includeMarker: string,
  variable: string,
  normalizeAfter = false,
): void {
  const marker = `/* ${token} */`;
  const uvCalls = blendCalls(layers, variable, "vUv");
  const fallbackCalls = blendCalls(layers, variable, "vec2(0.0)");
  if (normalizeAfter) {
    uvCalls.push(`${variable} = normalize(${variable});`);
    fallbackCalls.push(`${variable} = normalize(${variable});`);
  }
  const block = [
    "#ifdef USE_UV",
    ...uvCalls,
    "#else",
    ...fallbackCalls,
    "#endif",
  ].join("\n");
  if (shader.fragmentShader.includes(marker)) {
    shader.fragmentShader = shader.fragmentShader.replace(marker, block);
  } else {
    if (!shader.fragmentShader.includes(includeMarker)) {
      throw new Error(
        `Material shader is missing ${includeMarker} and the ${token} hook token`,
      );
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      includeMarker,
      `${includeMarker}\n${block}`,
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

function blendCalls(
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
