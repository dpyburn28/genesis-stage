import * as THREE from "three";
import {
  defineBundle,
  defineField,
  defineGenerator,
  type Context,
  type Fields,
  type GeneratorInstance,
  type SampledField,
} from "@gen-stage/contract";

export interface TerrainParams {
  seed: number;
  terrainSize: number;
  meshResolution: number;
  heightmapResolution: number;
  duneHeight: number;
  duneSpacing: number;
  stossLength: number;
  interduneFrac: number;
  crestSharpness: number;
  crestWander: number;
  crestWanderScale: number;
  envelopeScale: number;
  envelopeContrast: number;
  compoundAmp: number;
  compoundRatio: number;
  color: string;
  rippleFreq: number;
  rippleStrength: number;
  rippleSpeed: number;
  grainScale: number;
  grainStrength: number;
  ambientStrength: number;
  specularPower: number;
  specularStrength: number;
  windField: string;
}

export interface TerrainData {
  meshHeights: Float32Array;
  params: TerrainParams;
  windDirection: number;
}

const terrainSchema = {
  seed: { type: "seed" as const, default: 1, effect: "regenerate" as const },
  terrainSize: { type: "number" as const, default: 1200, min: 100, max: 3000, step: 50, effect: "rebuild" as const },
  meshResolution: { type: "integer" as const, default: 256, min: 64, max: 512, effect: "rebuild" as const },
  heightmapResolution: { type: "integer" as const, default: 512, min: 128, max: 1024, effect: "regenerate" as const },
  duneHeight: { type: "number" as const, default: 80, min: 10, max: 250, step: 1, effect: "regenerate" as const },
  duneSpacing: { type: "number" as const, default: 180, min: 50, max: 500, step: 5, effect: "regenerate" as const },
  stossLength: { type: "number" as const, default: 0.68, min: 0.4, max: 0.85, step: 0.01, effect: "regenerate" as const },
  interduneFrac: { type: "number" as const, default: 0.25, min: 0, max: 0.5, step: 0.01, effect: "regenerate" as const },
  crestSharpness: { type: "number" as const, default: 2.5, min: 0.5, max: 6, step: 0.1, effect: "regenerate" as const },
  crestWander: { type: "number" as const, default: 0.35, min: 0, max: 1, step: 0.01, effect: "regenerate" as const },
  crestWanderScale: { type: "number" as const, default: 0.004, min: 0.001, max: 0.015, step: 0.0005, effect: "regenerate" as const },
  envelopeScale: { type: "number" as const, default: 0.002, min: 0.001, max: 0.01, step: 0.0001, effect: "regenerate" as const },
  envelopeContrast: { type: "number" as const, default: 0.7, min: 0, max: 1, step: 0.01, effect: "regenerate" as const },
  compoundAmp: { type: "number" as const, default: 0.18, min: 0, max: 0.4, step: 0.01, effect: "regenerate" as const },
  compoundRatio: { type: "number" as const, default: 0.28, min: 0.1, max: 0.5, step: 0.01, effect: "regenerate" as const },
  color: { type: "color" as const, default: "#c5a36a", effect: "uniform" as const },
  rippleFreq: { type: "number" as const, default: 0.08, min: 0.01, max: 0.3, step: 0.001, effect: "uniform" as const },
  rippleStrength: { type: "number" as const, default: 0.25, min: 0, max: 0.8, step: 0.01, effect: "uniform" as const },
  rippleSpeed: { type: "number" as const, default: 16, min: 0, max: 60, step: 0.5, effect: "uniform" as const },
  grainScale: { type: "number" as const, default: 0.8, min: 0.1, max: 4, step: 0.05, effect: "uniform" as const },
  grainStrength: { type: "number" as const, default: 0.22, min: 0, max: 0.4, step: 0.005, effect: "uniform" as const },
  ambientStrength: { type: "number" as const, default: 0.3, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  specularPower: { type: "number" as const, default: 32, min: 1, max: 128, step: 1, effect: "uniform" as const },
  specularStrength: { type: "number" as const, default: 0.4, min: 0, max: 2, step: 0.01, effect: "uniform" as const },
  windField: { type: "enum" as const, label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" as const },
};

export function terrainProfile(phase: number, stossLength: number, sharpness: number): number {
  if (phase < stossLength) {
    const t = phase / stossLength;
    return t * t * (3 - 2 * t);
  }
  const t = (phase - stossLength) / (1 - stossLength);
  return Math.pow(Math.max(0, 1 - t), sharpness);
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const h = (ax: number, az: number) => {
    const n = Math.sin(ax * 127.1 + az * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  return (
    h(ix, iz) * (1 - ux) * (1 - uz)
    + h(ix + 1, iz) * ux * (1 - uz)
    + h(ix, iz + 1) * (1 - ux) * uz
    + h(ix + 1, iz + 1) * ux * uz
  );
}

function fbm2(x: number, z: number, seed: number): number {
  const seedOffset = seed === 1 ? 0 : (seed - 1) * 12.9898;
  let value = 0;
  let amplitude = 0.5;
  let px = x + seedOffset;
  let pz = z + seedOffset * 0.781;
  for (let octave = 0; octave < 5; octave += 1) {
    value += amplitude * noise2(px, pz);
    const nextX = (px * 0.991 - pz * 0.13 + 5.2) * 2.1;
    const nextZ = (px * 0.13 + pz * 0.991 + 1.3) * 2.1;
    px = nextX;
    pz = nextZ;
    amplitude *= 0.5;
  }
  return value;
}

const heightmapParamNames = new Set([
  "seed",
  "terrainSize",
  "heightmapResolution",
  "duneHeight",
  "duneSpacing",
  "stossLength",
  "interduneFrac",
  "crestSharpness",
  "crestWander",
  "crestWanderScale",
  "envelopeScale",
  "envelopeContrast",
  "compoundAmp",
  "compoundRatio",
]);

export function generateDuneHeightmap(params: TerrainParams, windDirection = 45): Float32Array {
  const res = params.heightmapResolution;
  const size = params.terrainSize;
  const data = new Float32Array(res * res);
  const rad = windDirection * Math.PI / 180;
  const dx = Math.cos(rad);
  const dz = Math.sin(rad);
  const px = -dz;
  const pz = dx;
  const frequency = 1 / params.duneSpacing;
  const compoundFrequency = frequency / params.compoundRatio;

  for (let iz = 0; iz < res; iz += 1) {
    for (let ix = 0; ix < res; ix += 1) {
      const wx = (ix / (res - 1) - 0.5) * size;
      const wz = (iz / (res - 1) - 0.5) * size;
      const along = wx * dx + wz * dz;
      const cross = wx * px + wz * pz;

      const wander = fbm2(
        cross * params.crestWanderScale,
        along * params.crestWanderScale * 0.3,
        params.seed,
      ) * params.crestWander * params.duneSpacing;
      let rawPhase = ((along + wander) * frequency) % 1;
      if (rawPhase < 0) rawPhase += 1;
      const main = terrainProfile(rawPhase, params.stossLength, params.crestSharpness);
      const compoundPhase = (((along + wander * 0.5) * compoundFrequency) % 1 + 1) % 1;
      const compound = terrainProfile(compoundPhase, params.stossLength, params.crestSharpness * 0.8);
      const onStoss = rawPhase < params.stossLength
        ? 1
        : Math.max(0, 1 - (rawPhase - params.stossLength) / (1 - params.stossLength) * 3);
      const combined = main + compound * params.compoundAmp * onStoss;
      const envelope = fbm2(
        cross * params.envelopeScale,
        along * params.envelopeScale * 0.4,
        params.seed,
      );
      const envelopeContrast = Math.max(params.envelopeContrast, 0.0001);
      const mappedEnvelope = params.envelopeContrast === 0
        ? 1
        : Math.max(0, (envelope - (0.5 - params.envelopeContrast * 0.5)) / envelopeContrast);
      let height = combined * mappedEnvelope;
      height = Math.max(0, height - params.interduneFrac) / Math.max(1 - params.interduneFrac, 0.0001);
      data[iz * res + ix] = Math.min(1, Math.max(0, height));
    }
  }
  return data;
}

export function sampleHeightmap(
  data: Float32Array,
  params: TerrainParams,
  x: number,
  z: number,
): number {
  const res = params.heightmapResolution;
  const size = params.terrainSize;
  const u = (x / size + 0.5) * (res - 1);
  const v = (z / size + 0.5) * (res - 1);
  if (u < 0 || v < 0 || u > res - 1 || v > res - 1) return 0;
  const ix = Math.floor(u);
  const iz = Math.floor(v);
  const fx = u - ix;
  const fz = v - iz;
  const ix1 = Math.min(ix + 1, res - 1);
  const iz1 = Math.min(iz + 1, res - 1);
  const h00 = data[iz * res + ix];
  const h10 = data[iz * res + ix1];
  const h01 = data[iz1 * res + ix];
  const h11 = data[iz1 * res + ix1];
  const height = (h00 * (1 - fx) + h10 * fx) * (1 - fz)
    + (h01 * (1 - fx) + h11 * fx) * fz;
  return height * params.duneHeight;
}

export function windDirectionDegrees(fields: Fields, capability = "field.wind"): number {
  const direction = fields.get(capability)?.metadata?.directionDegrees;
  return typeof direction === "number" && Number.isFinite(direction) ? direction : 45;
}

export function generateTerrainMeshHeights(
  params: TerrainParams,
  heightField: SampledField<number> | undefined,
  direction: number,
): Float32Array {
  const meshResolution = params.meshResolution;
  const heights = new Float32Array(meshResolution * meshResolution);

  if (heightField) {
    for (let row = 0; row < meshResolution; row += 1) {
      const z = (row / (meshResolution - 1) - 0.5) * params.terrainSize;
      for (let column = 0; column < meshResolution; column += 1) {
        const x = (column / (meshResolution - 1) - 0.5) * params.terrainSize;
        heights[row * meshResolution + column] = heightField.sample(x, 0, z, 0);
      }
    }
    return heights;
  }

  const heightData = generateDuneHeightmap(params, direction);
  for (let row = 0; row < meshResolution; row += 1) {
    const z = (row / (meshResolution - 1) - 0.5) * params.terrainSize;
    for (let column = 0; column < meshResolution; column += 1) {
      const x = (column / (meshResolution - 1) - 0.5) * params.terrainSize;
      heights[row * meshResolution + column] = sampleHeightmap(heightData, params, x, z);
    }
  }
  return heights;
}

const heightField = defineField<TerrainParams, number>({
  id: "field.height",
  apiVersion: 1,
  title: "Dune height",
  version: "0.1.0",
  role: "field",
  checkpointStateless: true,
  schema: terrainSchema,
  provides: ["field.height"],
  create(ctx, initialParams) {
    let params = { ...initialParams };
    let direction = windDirectionDegrees(ctx.fields, params.windField);
    let heightData = generateDuneHeightmap(params, direction);
    return {
      sample: (x, _y, z) => sampleHeightmap(heightData, params, x, z),
      shader: {
        name: "dune-height",
        source: "uniform sampler2D u_heightmap;\n",
      },
      update(_dt, updateCtx) {
        const nextDirection = windDirectionDegrees(updateCtx.fields, params.windField);
        if (nextDirection !== direction) {
          direction = nextDirection;
          heightData = generateDuneHeightmap(params, direction);
        }
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (Object.keys(changed).some((key) => heightmapParamNames.has(key))) {
          direction = windDirectionDegrees(ctx.fields, params.windField);
          heightData = generateDuneHeightmap(params, direction);
        }
      },
      dispose() {},
    };
  },
});

const terrainGenerator = defineGenerator<TerrainParams, TerrainData>({
  id: "terrain",
  apiVersion: 1,
  title: "Dune terrain",
  version: "0.1.0",
  role: "generator",
  checkpointStateless: true,
  schema: terrainSchema,
  provides: ["terrain"],
  requires: [{ capability: "field.wind", optional: true }, { capability: "field.turbulence", optional: true }],
  generate(params, _seed, services) {
    const direction = windDirectionDegrees(services.fields, params.windField);
    const heightField = services.fields.get<number>("field.height");
    return {
      meshHeights: generateTerrainMeshHeights(params, heightField, direction),
      params,
      windDirection: direction,
    };
  },
  create(data, ctx): GeneratorInstance<TerrainParams> {
    const geometry = new THREE.PlaneGeometry(
      data.params.terrainSize,
      data.params.terrainSize,
      data.params.meshResolution - 1,
      data.params.meshResolution - 1,
    );
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.attributes.position;
    for (let index = 0; index < position.count; index += 1) {
      position.setY(index, data.meshHeights[index]);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();

    const material = new THREE.MeshPhongMaterial({
      color: data.params.color,
      emissive: data.params.color,
      emissiveIntensity: data.params.ambientStrength,
      specular: new THREE.Color().setScalar(data.params.specularStrength),
      shininess: data.params.specularPower,
    });
    const terrainUniforms = {
      uTerrainDuneHeight: { value: data.params.duneHeight },
      uTerrainWindDirection: {
        value: new THREE.Vector2(
          Math.cos(data.windDirection * Math.PI / 180),
          Math.sin(data.windDirection * Math.PI / 180),
        ),
      },
      uTerrainTime: { value: ctx.time.t },
      uTerrainRippleFreq: { value: data.params.rippleFreq },
      uTerrainRippleStrength: { value: data.params.rippleStrength },
      uTerrainRippleSpeed: { value: data.params.rippleSpeed },
      uTerrainGrainScale: { value: data.params.grainScale },
      uTerrainGrainStrength: { value: data.params.grainStrength },
    };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, terrainUniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec3 vTerrainPosition;\nvarying vec3 vTerrainNormal;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvTerrainPosition = position;\nvTerrainNormal = normalize(mat3(modelMatrix) * normal);",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vTerrainPosition;
varying vec3 vTerrainNormal;
uniform float uTerrainDuneHeight;
uniform vec2 uTerrainWindDirection;
uniform float uTerrainTime;
uniform float uTerrainRippleFreq;
uniform float uTerrainRippleStrength;
uniform float uTerrainRippleSpeed;
uniform float uTerrainGrainScale;
uniform float uTerrainGrainStrength;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
float terrainHeight01 = clamp(vTerrainPosition.y / max(uTerrainDuneHeight, 0.001), 0.0, 1.0);
vec2 terrainWind = normalize(uTerrainWindDirection);
vec3 terrainNormal = normalize(vTerrainNormal);
float terrainSlope = dot(terrainNormal.xz, terrainWind) / max(terrainNormal.y, 0.05);
float terrainSlipFace = smoothstep(0.1, 0.7, terrainSlope);
vec2 terrainAcrossWind = vec2(-terrainWind.y, terrainWind.x);
float terrainRipplePhase = dot(vTerrainPosition.xz, terrainAcrossWind) * uTerrainRippleFreq
  - uTerrainTime * uTerrainRippleSpeed * 0.008;
float terrainRipple = sin(terrainRipplePhase)
  + 0.4 * sin(terrainRipplePhase * 2.3 + 1.1)
  + 0.15 * sin(terrainRipplePhase * 5.1 + 0.5);
terrainRipple /= 1.55;
float terrainGrain = fract(sin(dot(vTerrainPosition.xz * uTerrainGrainScale, vec2(127.1, 311.7))) * 43758.5453);
float terrainHeightShade = mix(0.72, 1.08, smoothstep(0.0, 0.8, terrainHeight01));
diffuseColor.rgb *= terrainHeightShade * (1.0 - terrainSlipFace * 0.38);
diffuseColor.rgb *= 1.0 + terrainRipple * uTerrainRippleStrength * (1.0 - terrainSlipFace);
diffuseColor.rgb *= 1.0 + (terrainGrain - 0.5) * 2.0 * uTerrainGrainStrength;`,
        );
    };
    material.customProgramCacheKey = () => "gen-stage-dune-surface-v1";
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "DuneTerrain";
    let lastWindDirection = data.windDirection;
    return {
      root: mesh,
      update(_dt, updateCtx) {
        terrainUniforms.uTerrainTime.value = updateCtx.time.t;
        const direction = windDirectionDegrees(updateCtx.fields, data.params.windField);
        terrainUniforms.uTerrainWindDirection.value.set(
          Math.cos(direction * Math.PI / 180),
          Math.sin(direction * Math.PI / 180),
        );
        if (direction === lastWindDirection) return;
        lastWindDirection = direction;
        const meshHeights = generateTerrainMeshHeights(
          data.params,
          updateCtx.fields.get<number>("field.height"),
          direction,
        );
        for (let index = 0; index < position.count; index += 1) {
          position.setY(index, meshHeights[index]);
        }
        position.needsUpdate = true;
        geometry.computeVertexNormals();
      },
      setParams(changed) {
        if (typeof changed.color === "string") {
          material.color.set(changed.color);
          material.emissive.set(changed.color);
        }
        if (typeof changed.ambientStrength === "number") {
          material.emissiveIntensity = changed.ambientStrength;
        }
        if (typeof changed.specularStrength === "number") {
          material.specular.setScalar(changed.specularStrength);
        }
        if (typeof changed.specularPower === "number") {
          material.shininess = changed.specularPower;
        }
        if (typeof changed.duneHeight === "number") {
          terrainUniforms.uTerrainDuneHeight.value = changed.duneHeight;
        }
        if (typeof changed.rippleFreq === "number") {
          terrainUniforms.uTerrainRippleFreq.value = changed.rippleFreq;
        }
        if (typeof changed.rippleStrength === "number") {
          terrainUniforms.uTerrainRippleStrength.value = changed.rippleStrength;
        }
        if (typeof changed.rippleSpeed === "number") {
          terrainUniforms.uTerrainRippleSpeed.value = changed.rippleSpeed;
        }
        if (typeof changed.grainScale === "number") {
          terrainUniforms.uTerrainGrainScale.value = changed.grainScale;
        }
        if (typeof changed.grainStrength === "number") {
          terrainUniforms.uTerrainGrainStrength.value = changed.grainStrength;
        }
      },
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  },
});

export const terrain = defineBundle<TerrainParams>({
  id: "terrain",
  apiVersion: 1,
  title: "Dune terrain",
  version: "0.1.0",
  schema: terrainSchema,
  presets: [
    { id: "rolling-dunes", title: "Rolling dunes", params: {
      duneHeight: 80,
      duneSpacing: 180,
      stossLength: 0.68,
      crestSharpness: 2.5,
    } },
    { id: "sharp-ridges", title: "Sharp ridges", params: {
      duneHeight: 70,
      duneSpacing: 90,
      stossLength: 0.58,
      crestSharpness: 4,
    } },
    { id: "gentle-dunes", title: "Gentle dunes", params: {
      duneHeight: 28,
      duneSpacing: 150,
      stossLength: 0.75,
      crestSharpness: 1.8,
    } },
  ],
  members: [heightField, terrainGenerator],
  provides: ["field.height", "terrain"],
  requires: [{ capability: "field.wind", optional: true }, { capability: "field.turbulence", optional: true }],
});
