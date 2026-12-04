import * as THREE from "three";
import {
  defineGenerator,
  defineShadingLayer,
  type Context,
  type GeneratorInstance,
  type ShadingLayerInstance,
} from "@gen-stage/contract";

export interface GrassParams {
  seed: number;
  count: number;
  fieldSize: number;
  bladeHeight: number;
  bladeWidth: number;
  heightVariation: number;
  color: string;
}

export interface GrassBlade {
  x: number;
  z: number;
  heightScale: number;
  widthScale: number;
  rotation: number;
}

const grassSchema = {
  seed: { type: "seed" as const, default: 7, effect: "regenerate" as const },
  count: { type: "integer" as const, default: 10000, min: 1, max: 40000, effect: "regenerate" as const },
  fieldSize: { type: "number" as const, default: 600, min: 100, max: 2000, step: 25, effect: "regenerate" as const },
  bladeHeight: { type: "number" as const, default: 80, min: 5, max: 200, step: 1, effect: "rebuild" as const },
  bladeWidth: { type: "number" as const, default: 5, min: 0.5, max: 20, step: 0.1, effect: "rebuild" as const },
  heightVariation: { type: "number" as const, default: 0.35, min: 0, max: 1, step: 0.01, effect: "rebuild" as const },
  color: { type: "color" as const, default: "#1a6a20", effect: "uniform" as const },
};

function createBladeGeometry(segments = 5): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let segment = 0; segment <= segments; segment += 1) {
    const t = segment / segments;
    const taper = 1 - t * 0.68;
    positions.push(-0.5 * taper, t, 0, 0.5 * taper, t, 0);
    uvs.push(0, t, 1, t);
    const colorScale = 0.92 + 0.14 * Math.sin(t * 34);
    const tip = t * t;
    const red = (1 + tip * 4.8) * colorScale;
    const green = (1 + tip * 3.5) * colorScale;
    const blue = (1 + tip * 1.5) * colorScale;
    colors.push(red, green, blue, red, green, blue);
  }
  for (let segment = 0; segment < segments; segment += 1) {
    const left = segment * 2;
    const right = left + 1;
    const nextLeft = (segment + 1) * 2;
    const nextRight = nextLeft + 1;
    indices.push(left, right, nextLeft, right, nextRight, nextLeft);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function updateMatrices(
  mesh: THREE.InstancedMesh,
  blades: GrassBlade[],
  params: GrassParams,
  ctx: Context,
): void {
  const height = ctx.fields.get<number>("field.height");
  const dummy = new THREE.Object3D();
  for (let index = 0; index < blades.length; index += 1) {
    const blade = blades[index];
    const ground = height?.sample(blade.x, 0, blade.z, ctx.time.t) ?? 0;
    dummy.position.set(blade.x, ground, blade.z);
    dummy.rotation.set(0, blade.rotation, 0);
    dummy.scale.set(
      params.bladeWidth * blade.widthScale,
      params.bladeHeight * blade.heightScale,
      1,
    );
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export const grass = defineGenerator<GrassParams, GrassBlade[]>({
  id: "grass",
  apiVersion: 1,
  title: "Grass field",
  version: "0.1.0",
  role: "generator",
  schema: grassSchema,
  requires: [
    { capability: "field.height", optional: true },
    { capability: "field.wind", optional: true },
  ],
  presets: [
    { id: "meadow", title: "Meadow", params: { count: 10000, fieldSize: 600, bladeHeight: 80, bladeWidth: 5, heightVariation: 0.35, color: "#1a6a20" } },
    { id: "dense-turf", title: "Dense turf", params: { count: 18000, fieldSize: 500, bladeHeight: 48, bladeWidth: 3.5, heightVariation: 0.22, color: "#235f2b" } },
    { id: "windswept", title: "Windswept", params: { count: 8000, fieldSize: 800, bladeHeight: 125, bladeWidth: 6, heightVariation: 0.5, color: "#55732f" } },
  ],
  generate(params, seed, services) {
    const random = services.random(seed);
    const blades: GrassBlade[] = [];
    const columns = Math.ceil(Math.sqrt(params.count));
    const rows = Math.ceil(params.count / columns);
    const scatter = params.fieldSize / columns * 0.5;
    for (let index = 0; index < params.count; index += 1) {
      const column = Math.floor(index / rows);
      const row = index % rows;
      blades.push({
        x: (column / Math.max(columns - 1, 1) - 0.5) * params.fieldSize
          + (random.next() - 0.5) * 2 * scatter,
        z: (row / Math.max(rows - 1, 1) - 0.5) * params.fieldSize
          + (random.next() - 0.5) * 2 * scatter,
        heightScale: 1 - params.heightVariation * 0.5 + random.next() * params.heightVariation,
        widthScale: 0.8 + random.next() * 0.4,
        rotation: random.next() * Math.PI,
      });
    }
    return blades;
  },
  create(blades, ctx, params): GeneratorInstance<GrassParams> {
    const geometry = createBladeGeometry();
    const material = new THREE.MeshBasicMaterial({
      color: params.color,
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, blades.length);
    mesh.name = "Grass";
    mesh.frustumCulled = false;
    updateMatrices(mesh, blades, params, ctx);

    const group = new THREE.Group();
    group.name = "Grass field";
    group.add(mesh);

    return {
      root: group,
      update(_dt, updateCtx) {
        updateMatrices(mesh, blades, params, updateCtx);
      },
      setParams(changed) {
        if (typeof changed.color === "string") material.color.set(changed.color);
        if (typeof changed.bladeHeight === "number"
          || typeof changed.bladeWidth === "number"
          || typeof changed.heightVariation === "number") {
          updateMatrices(mesh, blades, params, ctx);
        }
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        mesh.dispose();
        group.clear();
      },
    };
  },
});

export interface WindSwayParams {
  sway: number;
  tipScale: number;
  windField: string;
}

export const windSway = defineShadingLayer<WindSwayParams>({
  id: "layer.wind-sway",
  apiVersion: 1,
  title: "Wind sway",
  version: "0.1.0",
  role: "shadingLayer",
  hook: "vertex",
  blend: "replace",
  schema: {
    sway: { type: "number", default: 1, min: 0, max: 3, step: 0.05, effect: "uniform" },
    tipScale: { type: "number", default: 1.75, min: 0.5, max: 4, step: 0.05, effect: "uniform" },
    windField: { type: "enum", label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" },
  },
  requires: [{ capability: "field.wind", optional: true }, { capability: "field.turbulence", optional: true }],
  presets: [
    { id: "gentle", title: "Gentle", params: { sway: 0.55, tipScale: 1.75 } },
    { id: "breezy", title: "Breezy", params: { sway: 1, tipScale: 1.75 } },
    { id: "gale", title: "Gale", params: { sway: 2.2, tipScale: 1.4 } },
  ],
  create(ctx, initialParams): ShadingLayerInstance<WindSwayParams> {
    let params = { ...initialParams };
    const wind = ctx.fields.get(params.windField);
    const windShader = wind?.shader;
    const windEntry = windShader?.entry ?? "gsWindEvaluate";
    const swayUniform = { value: params.sway };
    const tipUniform = { value: params.tipScale };
    return {
      shader: {
        entry: "gsWindSway",
        source: `
uniform float u_grassSway;
uniform float u_grassTipScale;
${windShader ? "" : `vec3 ${windEntry}(vec3 position) { return vec3(0.0); }\n`}
void gsWindSway(inout vec4 worldPosition, vec2 uv) {
  vec3 wind = ${windEntry}(worldPosition.xyz);
  float tip = pow(clamp(uv.y, 0.0, 1.0), u_grassTipScale);
  worldPosition.xz += wind.xz * tip * u_grassSway;
  worldPosition.y += wind.y * tip * u_grassSway;
}
`,
        includes: windShader ? [windShader] : undefined,
        uniforms: {
          ...windShader?.uniforms,
          u_grassSway: swayUniform,
          u_grassTipScale: tipUniform,
        },
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (typeof changed.sway === "number") swayUniform.value = changed.sway;
        if (typeof changed.tipScale === "number") tipUniform.value = changed.tipScale;
      },
      dispose() {},
    };
  },
});
