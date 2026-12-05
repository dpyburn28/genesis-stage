import * as THREE from "three";
import {
  defineBundle,
  defineField,
  defineGenerator,
  type Fields,
  type GeneratorInstance,
  type SampledField,
} from "@gen-stage/contract";
import { fbm2, ridged2, seedPermutation } from "./noise";

export type DuneMorphology = "transverse" | "barchan" | "linear" | "star";

export interface TerrainParams {
  seed: number;
  terrainSize: number;
  meshResolution: number;
  heightmapResolution: number;
  morphology: DuneMorphology;
  duneHeight: number;
  duneSpacing: number;
  stossLength: number;
  crestSharpness: number;
  crestMeander: number;
  crestLinearity: number;
  steepness: number;
  roughness: number;
  color: string;
  crestTint: string;
  slipFaceTint: string;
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

/**
 * Legacy parameters kept so older presets and compositions still load. They are
 * folded into the new controls by {@link normalizeTerrainParams}.
 */
export interface LegacyTerrainParams {
  crestWander?: number;
  crestWanderScale?: number;
  envelopeScale?: number;
  envelopeContrast?: number;
  compoundAmp?: number;
  compoundRatio?: number;
  interduneFrac?: number;
}

export interface TerrainData {
  meshHeights: Float32Array;
  params: TerrainParams;
  windDirection: number;
}

/** Minimal structural view of `field.sun`; definitions must not import each other. */
interface SunFieldValue {
  direction: { x: number; y: number; z: number };
}

const terrainSchema = {
  seed: { type: "seed" as const, default: 1, effect: "regenerate" as const },
  terrainSize: { type: "number" as const, default: 1200, min: 100, max: 3000, step: 50, effect: "rebuild" as const },
  meshResolution: { type: "integer" as const, default: 256, min: 64, max: 512, effect: "rebuild" as const },
  heightmapResolution: { type: "integer" as const, default: 512, min: 128, max: 1024, effect: "regenerate" as const },
  morphology: {
    type: "enum" as const,
    label: "Morphology",
    default: "transverse",
    options: ["transverse", "barchan", "linear", "star"],
    effect: "regenerate" as const,
  },
  duneHeight: { type: "number" as const, label: "Dune height", default: 50, min: 10, max: 250, step: 1, effect: "regenerate" as const },
  duneSpacing: { type: "number" as const, label: "Dune spacing", default: 260, min: 50, max: 600, step: 5, effect: "regenerate" as const },
  stossLength: { type: "number" as const, label: "Stoss length", default: 0.74, min: 0.4, max: 0.85, step: 0.01, effect: "regenerate" as const },
  crestSharpness: { type: "number" as const, label: "Crest sharpness", default: 1.8, min: 0.5, max: 4, step: 0.1, effect: "regenerate" as const },
  crestMeander: { type: "number" as const, label: "Crest meander", default: 0.45, min: 0, max: 1, step: 0.01, effect: "regenerate" as const },
  crestLinearity: { type: "number" as const, label: "Crest linearity", default: 0.6, min: 0, max: 1, step: 0.01, effect: "regenerate" as const },
  steepness: { type: "number" as const, label: "Slip-face angle", unit: "deg", default: 33, min: 20, max: 40, step: 0.5, effect: "regenerate" as const },
  roughness: { type: "number" as const, label: "Roughness", default: 0.25, min: 0, max: 1, step: 0.01, effect: "regenerate" as const },
  color: { type: "color" as const, default: "#c9a16b", effect: "uniform" as const },
  crestTint: { type: "color" as const, label: "Crest tint", default: "#e3c58e", effect: "uniform" as const },
  slipFaceTint: { type: "color" as const, label: "Slip-face tint", default: "#9c7442", effect: "uniform" as const },
  rippleFreq: { type: "number" as const, label: "Ripple frequency", default: 0.08, min: 0.01, max: 0.3, step: 0.001, effect: "uniform" as const },
  rippleStrength: { type: "number" as const, label: "Ripple strength", default: 0.25, min: 0, max: 0.8, step: 0.01, effect: "uniform" as const },
  rippleSpeed: { type: "number" as const, label: "Ripple speed", default: 16, min: 0, max: 60, step: 0.5, effect: "uniform" as const },
  grainScale: { type: "number" as const, label: "Grain scale", default: 0.8, min: 0.1, max: 4, step: 0.05, effect: "uniform" as const },
  grainStrength: { type: "number" as const, label: "Grain strength", default: 0.22, min: 0, max: 0.4, step: 0.005, effect: "uniform" as const },
  ambientStrength: { type: "number" as const, label: "Ambient", default: 0.32, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  specularPower: { type: "number" as const, label: "Specular power", default: 32, min: 1, max: 128, step: 1, effect: "uniform" as const },
  specularStrength: { type: "number" as const, label: "Specular strength", default: 0.35, min: 0, max: 2, step: 0.01, effect: "uniform" as const },
  windField: { type: "enum" as const, label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" as const },
};

interface MorphologyProfile {
  primaryAxis: "along" | "cross";
  anisotropy: number;
  meander: number;
  spacingVariation: number;
  crestGap: number;
  megaContrast: number;
  star: boolean;
}

function morphologyProfile(morphology: DuneMorphology): MorphologyProfile {
  switch (morphology) {
    case "barchan":
      return {
        primaryAxis: "along",
        anisotropy: 0.7,
        meander: 1.6,
        spacingVariation: 0.32,
        crestGap: 0.7,
        megaContrast: 0.6,
        star: false,
      };
    case "linear":
      return {
        primaryAxis: "cross",
        anisotropy: 0.45,
        meander: 0.7,
        spacingVariation: 0.2,
        crestGap: 0.35,
        megaContrast: 0.45,
        star: false,
      };
    case "star":
      return {
        primaryAxis: "along",
        anisotropy: 0.6,
        meander: 1.1,
        spacingVariation: 0.25,
        crestGap: 0.55,
        megaContrast: 0.55,
        star: true,
      };
    case "transverse":
    default:
      return {
        primaryAxis: "along",
        anisotropy: 0.9,
        meander: 0.9,
        spacingVariation: 0.16,
        crestGap: 0.35,
        megaContrast: 0.55,
        star: false,
      };
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Perlin fBm stretched across the full [0, 1] range. */
function fbm01(permutation: Uint8Array, x: number, y: number, octaves: number): number {
  return clamp01(fbm2(permutation, x, y, octaves) * 1.7 + 0.5);
}

/** Fold legacy parameter keys into the new control set. */
export function normalizeTerrainParams(
  raw: TerrainParams & LegacyTerrainParams,
): TerrainParams {
  const params: TerrainParams = { ...raw };
  if (typeof raw.crestWander === "number" && Number.isFinite(raw.crestWander)) {
    params.crestMeander = clamp01(raw.crestWander);
  }
  if (typeof raw.interduneFrac === "number" && Number.isFinite(raw.interduneFrac)) {
    params.steepness = clamp(params.steepness - raw.interduneFrac * 6, 20, 40);
  }
  return params;
}

/**
 * Asymmetric dune cross-section. The windward stoss side rises smoothly; the
 * lee side falls away with `sharpness`. `phase` is the fraction across one dune.
 */
export function terrainProfile(phase: number, stossLength: number, sharpness: number): number {
  if (phase < stossLength) {
    const t = phase / Math.max(stossLength, 0.0001);
    return t * t * (3 - 2 * t);
  }
  const t = (phase - stossLength) / Math.max(1 - stossLength, 0.0001);
  return Math.pow(Math.max(0, 1 - t), Math.max(0.2, sharpness));
}

/**
 * Effective crest height. When a requested dune is taller than its slip face
 * can support at the angle of repose, the height is capped so the lee stays
 * physically plausible instead of producing an overhanging wall.
 */
export function terrainAmplitude(params: TerrainParams): number {
  const reposeSlope = Math.tan(clamp(params.steepness, 10, 45) * Math.PI / 180);
  const stoss = clamp(params.stossLength, 0.2, 0.9);
  const wavelength = Math.max(1, params.duneSpacing);
  const cap = reposeSlope * (1 - stoss) * wavelength;
  return Math.min(Math.max(params.duneHeight, 0), cap);
}

/**
 * Asymmetric dune profile with a planar slip face at the angle of repose. The
 * stoss side rises smoothly; the lee drops at `maxPhaseSlope` until it reaches
 * the interdune floor, which yields a flat corridor between dunes. Building the
 * slope analytically avoids the stair-step artifacts of grid erosion.
 */
function reposeProfile(phase: number, stossLength: number, maxPhaseSlope: number): number {
  const t = phase - Math.floor(phase);
  if (t < stossLength) {
    const u = t / Math.max(stossLength, 0.0001);
    return u * u * (3 - 2 * u);
  }
  const lee = 1 - (t - stossLength) * maxPhaseSlope;
  return lee > 0 ? lee : 0;
}

/**
 * Build a unit-height dune field in [0, 1] from layered, domain-warped,
 * wind-anisotropic noise.
 */
export function generateDuneHeightmap(
  params: TerrainParams,
  windDirection = 45,
  seed = params.seed,
): Float32Array {
  const p = params;
  const resolution = Math.max(2, Math.floor(p.heightmapResolution));
  const size = Math.max(1, p.terrainSize);
  const data = new Float32Array(resolution * resolution);
  const permutation = seedPermutation(seed);
  const morph = morphologyProfile(p.morphology);

  const radians = windDirection * Math.PI / 180;
  const alongX = Math.cos(radians);
  const alongZ = Math.sin(radians);
  const crossX = -alongZ;
  const crossZ = alongX;

  const wavelength = Math.max(1, p.duneSpacing);
  const anisotropy = Math.max(0.25, 0.4 + morph.anisotropy * (0.6 + p.crestLinearity * 1.8));
  const meander = Math.max(0, p.crestMeander) * morph.meander;
  const stossLength = clamp(p.stossLength, 0.2, 0.9);
  const roughness = clamp01(p.roughness);
  const amplitude = terrainAmplitude(p);
  const reposeSlope = Math.tan(clamp(p.steepness, 10, 45) * Math.PI / 180);
  const maxPhaseSlope = amplitude > 0
    ? (reposeSlope * wavelength) / amplitude
    : 1 / Math.max(1 - stossLength, 0.0001);
  const reliefSharpness = clamp(1 + p.crestSharpness * 0.35, 1, 3);

  const primaryFrequency = 1 / wavelength;
  const warpFrequency = 1 / (wavelength * 0.85);
  const spacingFrequency = 1 / (wavelength * 1.6);
  const crossFrequency = 1 / (wavelength * anisotropy);
  const megaFrequency = 1 / (wavelength * 2.5);
  const detailFrequency = 1 / (wavelength * 0.3);

  const starAngle = 1.15;
  const starX = Math.cos(starAngle);
  const starZ = Math.sin(starAngle);

  for (let iz = 0; iz < resolution; iz += 1) {
    const worldZ = (iz / (resolution - 1) - 0.5) * size;
    for (let ix = 0; ix < resolution; ix += 1) {
      const worldX = (ix / (resolution - 1) - 0.5) * size;
      const along = worldX * alongX + worldZ * alongZ;
      const cross = worldX * crossX + worldZ * crossZ;

      // Domain warp: organic, merging crests instead of a rigid lattice.
      const warpAlong = fbm2(permutation, cross * warpFrequency, along * warpFrequency * 0.35, 2);
      const warpCross = fbm2(permutation, cross * warpFrequency + 13.7, along * warpFrequency * 0.35 + 4.1, 2);
      const warpAmplitude = meander * wavelength * 0.8;
      const warpedAlong = along + warpAlong * warpAmplitude;
      const warpedCross = cross + warpCross * warpAmplitude;

      // Vary the spacing so dunes do not repeat at a fixed interval.
      const spacingNoise = fbm2(permutation, warpedCross * spacingFrequency, warpedAlong * spacingFrequency * 0.2, 2);
      const spacingOffset = spacingNoise * morph.spacingVariation * 2;

      const phase = morph.primaryAxis === "cross"
        ? warpedCross * primaryFrequency + spacingOffset
        : warpedAlong * primaryFrequency + spacingOffset;
      const profile = reposeProfile(phase, stossLength, maxPhaseSlope);

      // Crests wax and wane along their length (barchanoid merging).
      const crestNoise = fbm01(permutation, warpedCross * crossFrequency, warpedAlong * crossFrequency * 0.15, 2);
      const crestModulation = 1 - morph.crestGap * (1 - crestNoise);
      let height = profile * crestModulation;

      // Star dunes superpose a second ridge system at an angle.
      if (morph.star) {
        const starAlong = worldX * starX + worldZ * starZ;
        const starCross = -worldX * starZ + worldZ * starX;
        const starWarp = fbm2(permutation, starCross * warpFrequency + 21.3, starAlong * warpFrequency * 0.35 + 9.7, 2);
        const starPhase = (starAlong + starWarp * warpAmplitude) * primaryFrequency + spacingOffset * 0.7;
        const starProfile = reposeProfile(starPhase, stossLength, maxPhaseSlope);
        const starCrest = fbm01(permutation, starCross * crossFrequency + 31.1, starAlong * crossFrequency * 0.15 + 12.9, 2);
        height = Math.max(height, starProfile * (1 - morph.crestGap * (1 - starCrest)) * 0.82);
      }

      // Large-scale undulation: dunes rise and fade across the desert floor.
      const mega = fbm01(permutation, along * megaFrequency, cross * megaFrequency, 3);
      height *= 1 - morph.megaContrast * (1 - mega);

      // Small-scale relief: strongest on the dunes, quiet in the corridors.
      const relief = ridged2(permutation, along * detailFrequency, cross * detailFrequency, 3, reliefSharpness);
      height += (relief - 0.5) * roughness * 0.16 * clamp01(height * 3);
      height = clamp01(height);

      data[iz * resolution + ix] = height;
    }
  }

  return data;
}

/** Bilinearly sample a generated unit heightmap and scale it to world units. */
export function sampleHeightmap(
  data: Float32Array,
  params: TerrainParams,
  x: number,
  z: number,
): number {
  const resolution = params.heightmapResolution;
  const size = params.terrainSize;
  const u = (x / size + 0.5) * (resolution - 1);
  const v = (z / size + 0.5) * (resolution - 1);
  if (u < 0 || v < 0 || u > resolution - 1 || v > resolution - 1) return 0;
  const ix = Math.floor(u);
  const iz = Math.floor(v);
  const fx = u - ix;
  const fz = v - iz;
  const ix1 = Math.min(ix + 1, resolution - 1);
  const iz1 = Math.min(iz + 1, resolution - 1);
  const h00 = data[iz * resolution + ix];
  const h10 = data[iz * resolution + ix1];
  const h01 = data[iz1 * resolution + ix];
  const h11 = data[iz1 * resolution + ix1];
  const height = (h00 * (1 - fx) + h10 * fx) * (1 - fz)
    + (h01 * (1 - fx) + h11 * fx) * fz;
  return height * terrainAmplitude(params);
}

export function windDirectionDegrees(fields: Fields, capability = "field.wind"): number {
  const direction = fields.get(capability)?.metadata?.directionDegrees;
  return typeof direction === "number" && Number.isFinite(direction) ? direction : 45;
}

export function generateTerrainMeshHeights(
  params: TerrainParams,
  heightField: SampledField<number> | undefined,
  direction: number,
  seed = params.seed,
): Float32Array {
  const meshResolution = params.meshResolution;
  const heights = new Float32Array(meshResolution * meshResolution);
  let heightData: Float32Array | undefined;
  if (!heightField) heightData = generateDuneHeightmap(params, direction, seed);

  for (let row = 0; row < meshResolution; row += 1) {
    const z = (row / (meshResolution - 1) - 0.5) * params.terrainSize;
    for (let column = 0; column < meshResolution; column += 1) {
      const x = (column / (meshResolution - 1) - 0.5) * params.terrainSize;
      heights[row * meshResolution + column] = heightField
        ? heightField.sample(x, 0, z, 0)
        : sampleHeightmap(heightData as Float32Array, params, x, z);
    }
  }
  return heights;
}

const heightmapParamNames = new Set([
  "seed",
  "terrainSize",
  "heightmapResolution",
  "morphology",
  "duneHeight",
  "duneSpacing",
  "stossLength",
  "crestSharpness",
  "crestMeander",
  "crestLinearity",
  "steepness",
  "roughness",
  "crestWander",
  "interduneFrac",
]);

const heightField = defineField<TerrainParams, number>({
  id: "field.height",
  apiVersion: 1,
  title: "Dune height",
  version: "0.2.0",
  role: "field",
  checkpointStateless: true,
  schema: terrainSchema,
  provides: ["field.height"],
  create(ctx, initialParams) {
    let params = normalizeTerrainParams(initialParams);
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
        params = normalizeTerrainParams({ ...params, ...changed });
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
  version: "0.2.0",
  role: "generator",
  checkpointStateless: true,
  schema: terrainSchema,
  provides: ["terrain"],
  requires: [
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
    { capability: "field.sun", optional: true },
  ],
  generate(params, seed, services) {
    const normalized = normalizeTerrainParams(params);
    const direction = windDirectionDegrees(services.fields, normalized.windField);
    const heightFieldValue = services.fields.get<number>("field.height");
    return {
      meshHeights: generateTerrainMeshHeights(normalized, heightFieldValue, direction, seed),
      params: normalized,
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
    const radians = data.windDirection * Math.PI / 180;
    const terrainUniforms = {
      uTerrainDuneHeight: { value: terrainAmplitude(data.params) },
      uTerrainWindDirection: { value: new THREE.Vector2(Math.cos(radians), Math.sin(radians)) },
      uTerrainSunDir: { value: new THREE.Vector3(0.42, 0.72, 0.55).normalize() },
      uTerrainTime: { value: ctx.time.t },
      uTerrainRippleFreq: { value: data.params.rippleFreq },
      uTerrainRippleStrength: { value: data.params.rippleStrength },
      uTerrainRippleSpeed: { value: data.params.rippleSpeed },
      uTerrainGrainScale: { value: data.params.grainScale },
      uTerrainGrainStrength: { value: data.params.grainStrength },
      uTerrainCrestTint: { value: new THREE.Color(data.params.crestTint) },
      uTerrainSlipFaceTint: { value: new THREE.Color(data.params.slipFaceTint) },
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
uniform vec3 uTerrainSunDir;
uniform float uTerrainTime;
uniform float uTerrainRippleFreq;
uniform float uTerrainRippleStrength;
uniform float uTerrainRippleSpeed;
uniform float uTerrainGrainScale;
uniform float uTerrainGrainStrength;
uniform vec3 uTerrainCrestTint;
uniform vec3 uTerrainSlipFaceTint;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
float terrainHeight01 = clamp(vTerrainPosition.y / max(uTerrainDuneHeight, 0.001), 0.0, 1.0);
vec3 terrainNormal = normalize(vTerrainNormal);
vec3 terrainSun = normalize(uTerrainSunDir);
float terrainSlope = 1.0 - clamp(terrainNormal.y, 0.0, 1.0);
float terrainSunFacing = dot(terrainNormal, terrainSun);
float terrainCrest = smoothstep(0.35, 0.95, terrainHeight01) * (1.0 - smoothstep(0.12, 0.42, terrainSlope));
float terrainSlip = smoothstep(0.2, 0.55, terrainSlope) * smoothstep(0.0, 0.5, -terrainSunFacing);
vec3 terrainBase = diffuseColor.rgb;
diffuseColor.rgb = mix(terrainBase, uTerrainCrestTint, terrainCrest * 0.55);
diffuseColor.rgb = mix(diffuseColor.rgb, uTerrainSlipFaceTint, terrainSlip * 0.65);
diffuseColor.rgb *= mix(0.84, 1.05, terrainHeight01);
vec2 terrainWind = normalize(uTerrainWindDirection);
vec2 terrainAcrossWind = vec2(-terrainWind.y, terrainWind.x);
float terrainRipplePhase = dot(vTerrainPosition.xz, terrainAcrossWind) * uTerrainRippleFreq
  - uTerrainTime * uTerrainRippleSpeed * 0.008;
float terrainRipple = sin(terrainRipplePhase)
  + 0.4 * sin(terrainRipplePhase * 2.3 + 1.1)
  + 0.15 * sin(terrainRipplePhase * 5.1 + 0.5);
terrainRipple /= 1.55;
float terrainGrain = fract(sin(dot(vTerrainPosition.xz * uTerrainGrainScale, vec2(127.1, 311.7))) * 43758.5453);
diffuseColor.rgb *= 1.0 + terrainRipple * uTerrainRippleStrength * (1.0 - terrainSlip);
diffuseColor.rgb *= 1.0 + (terrainGrain - 0.5) * 2.0 * uTerrainGrainStrength;`,
        );
    };
    material.customProgramCacheKey = () => "gen-stage-dune-surface-v2";
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "DuneTerrain";
    let lastWindDirection = data.windDirection;
    return {
      root: mesh,
      update(_dt, updateCtx) {
        terrainUniforms.uTerrainTime.value = updateCtx.time.t;
        const direction = windDirectionDegrees(updateCtx.fields, data.params.windField);
        const radians = direction * Math.PI / 180;
        terrainUniforms.uTerrainWindDirection.value.set(Math.cos(radians), Math.sin(radians));
        const sun = updateCtx.fields.get<SunFieldValue>("field.sun");
        if (sun) {
          const value = sun.sample(0, 0, 0, updateCtx.time.t);
          terrainUniforms.uTerrainSunDir.value.set(value.direction.x, value.direction.y, value.direction.z);
        }
        if (direction === lastWindDirection) return;
        lastWindDirection = direction;
        const meshHeights = generateTerrainMeshHeights(
          data.params,
          updateCtx.fields.get<number>("field.height"),
          direction,
          data.params.seed,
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
        if (typeof changed.crestTint === "string") {
          terrainUniforms.uTerrainCrestTint.value.set(changed.crestTint);
        }
        if (typeof changed.slipFaceTint === "string") {
          terrainUniforms.uTerrainSlipFaceTint.value.set(changed.slipFaceTint);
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
          terrainUniforms.uTerrainDuneHeight.value = terrainAmplitude({ ...data.params, duneHeight: changed.duneHeight });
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
  version: "0.2.0",
  schema: terrainSchema,
  presets: [
    {
      id: "rolling-dunes",
      title: "Rolling dunes",
      params: {
        morphology: "transverse",
        duneHeight: 50,
        duneSpacing: 260,
        stossLength: 0.74,
        crestSharpness: 1.9,
        crestMeander: 0.4,
        crestLinearity: 0.6,
        steepness: 33,
        roughness: 0.25,
      },
    },
    {
      id: "sharp-ridges",
      title: "Sharp ridges",
      params: {
        morphology: "transverse",
        duneHeight: 48,
        duneSpacing: 170,
        stossLength: 0.68,
        crestSharpness: 2.4,
        crestMeander: 0.35,
        crestLinearity: 0.68,
        steepness: 35,
        roughness: 0.2,
      },
    },
    {
      id: "gentle-dunes",
      title: "Gentle dunes",
      params: {
        morphology: "transverse",
        duneHeight: 30,
        duneSpacing: 280,
        stossLength: 0.78,
        crestSharpness: 1.4,
        crestMeander: 0.5,
        crestLinearity: 0.55,
        steepness: 28,
        roughness: 0.3,
      },
    },
    {
      id: "barchan",
      title: "Barchan field",
      params: {
        morphology: "barchan",
        duneHeight: 46,
        duneSpacing: 230,
        stossLength: 0.7,
        crestSharpness: 2,
        crestMeander: 0.7,
        crestLinearity: 0.35,
        steepness: 33,
        roughness: 0.28,
      },
    },
    {
      id: "linear-seif",
      title: "Linear seif",
      params: {
        morphology: "linear",
        duneHeight: 34,
        duneSpacing: 200,
        stossLength: 0.75,
        crestSharpness: 1.6,
        crestMeander: 0.25,
        crestLinearity: 0.8,
        steepness: 30,
        roughness: 0.22,
      },
    },
    {
      id: "star-dunes",
      title: "Star dunes",
      params: {
        morphology: "star",
        duneHeight: 44,
        duneSpacing: 230,
        stossLength: 0.72,
        crestSharpness: 1.9,
        crestMeander: 0.4,
        crestLinearity: 0.5,
        steepness: 33,
        roughness: 0.26,
      },
    },
  ],
  members: [heightField, terrainGenerator],
  provides: ["field.height", "terrain"],
  requires: [
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
    { capability: "field.sun", optional: true },
  ],
});
