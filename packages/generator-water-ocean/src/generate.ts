import type { Fields, Random } from "@gen-stage/contract";

/** Upper bound on the number of Gerstner waves uploaded to the shader. */
export const MAX_WAVES = 32;

export interface WaterOceanParams {
  seed: number;
  size: number;
  resolution: number;
  waterLevel: number;
  seaState: WaterSeaState;
  waveCount: number;
  waveHeight: number;
  waveLength: number;
  waveSpeed: number;
  waveDirection: number;
  windInfluence: number;
  waveChoppiness: number;
  waveSpread: number;
  windSpeedResponse: number;
  rippleStrength: number;
  foamStrength: number;
  shoreFoam: number;
  shoreWidth: number;
  translucency: number;
  shallowFade: number;
  depthFade: number;
  sunGlitter: number;
  waterColor: string;
  shallowColor: string;
  foamColor: string;
  reflectionColor: string;
  skyZenithColor: string;
  skyHorizonColor: string;
  reflectionStrength: number;
  specularPower: number;
  windField: string;
}

export type WaterSeaState = "calm" | "moderate" | "storm";

export interface WaterWave {
  /** Seeded angular offset in [-1, 1]; scaled by `waveSpread` in the shader. */
  angleOffset: number;
  /** Wavelength relative to `waveLength`. */
  wavelengthRatio: number;
  /** Normalized amplitude weight; the set sums to one. */
  amplitude: number;
  /** Seeded phase offset in radians. */
  phase: number;
}

export interface WaterWaves {
  waves: WaterWave[];
  count: number;
  /** Flat vec4-per-wave data: angleOffset, wavelengthRatio, amplitude, phase. */
  packed: Float32Array;
}

interface SeaStateProfile {
  ratioMin: number;
  ratioMax: number;
  falloff: number;
}

function seaStateProfile(state: WaterSeaState): SeaStateProfile {
  switch (state) {
    case "calm":
      return { ratioMin: 0.8, ratioMax: 2.4, falloff: 2.4 };
    case "storm":
      return { ratioMin: 0.35, ratioMax: 3.2, falloff: 1.4 };
    case "moderate":
    default:
      return { ratioMin: 0.55, ratioMax: 2.8, falloff: 1.9 };
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Build a seeded, log-spaced directional wave spectrum. Pure: the only source
 * of randomness is the supplied `Random`, so the same seed reproduces the set.
 */
export function buildWaterWaves(params: WaterOceanParams, random: Random): WaterWaves {
  const profile = seaStateProfile(params.seaState);
  const count = clamp(Math.floor(params.waveCount), 1, MAX_WAVES);
  const ratioSpan = Math.log(profile.ratioMax / profile.ratioMin);
  const waves: WaterWave[] = [];
  let total = 0;
  for (let index = 0; index < count; index += 1) {
    const t = count === 1 ? 0.5 : index / (count - 1);
    const ratio = profile.ratioMin * Math.exp(ratioSpan * t);
    const weight = Math.pow(ratio, profile.falloff);
    const wave: WaterWave = {
      angleOffset: random.next() * 2 - 1,
      wavelengthRatio: ratio,
      amplitude: weight,
      phase: random.next() * Math.PI * 2,
    };
    waves.push(wave);
    total += weight;
  }
  const packed = new Float32Array(MAX_WAVES * 4);
  for (let index = 0; index < waves.length; index += 1) {
    const wave = waves[index];
    wave.amplitude = total > 0 ? wave.amplitude / total : 1 / count;
    packed[index * 4] = wave.angleOffset;
    packed[index * 4 + 1] = wave.wavelengthRatio;
    packed[index * 4 + 2] = wave.amplitude;
    packed[index * 4 + 3] = wave.phase;
  }
  return { waves, count, packed };
}

interface WindSample { x: number; y: number; z: number }

export interface WaterMotion {
  direction: [number, number];
  windRate: number;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * Resolve the wind-influenced wave direction and speed multiplier. Shared by the
 * shader update and the CPU height sampler so both agree on the motion.
 */
export function resolveWaterMotion(
  params: WaterOceanParams,
  fields: Fields,
  time: number,
): WaterMotion {
  const radians = params.waveDirection * Math.PI / 180;
  let dirX = Math.cos(radians);
  let dirZ = Math.sin(radians);

  const windField = fields.get<WindSample>(params.windField);
  const wind = windField?.sample(0, params.waterLevel, 0, time);
  let windX = wind && Number.isFinite(wind.x) ? wind.x : 0;
  let windZ = wind && Number.isFinite(wind.z) ? wind.z : 0;
  const heading = windField?.metadata?.directionDegrees;
  if (typeof heading === "number" && Number.isFinite(heading)) {
    const angle = heading * Math.PI / 180;
    windX = Math.cos(angle);
    windZ = Math.sin(angle);
  }

  const windLength = Math.hypot(windX, windZ);
  if (windLength > 1e-5) {
    const blend = clamp01(params.windInfluence);
    dirX = dirX * (1 - blend) + (windX / windLength) * blend;
    dirZ = dirZ * (1 - blend) + (windZ / windLength) * blend;
    const length = Math.hypot(dirX, dirZ);
    if (length > 1e-5) {
      dirX /= length;
      dirZ /= length;
    } else {
      const fallback = params.waveDirection * Math.PI / 180;
      dirX = Math.cos(fallback);
      dirZ = Math.sin(fallback);
    }
  }

  const windMagnitude = Math.hypot(windX, windZ);
  const rawRate = windMagnitude > 1e-8
    ? clamp(0.55 + Math.sqrt(windMagnitude) * 0.12, 0.25, 1.65)
    : 1;
  const windRate = 1 + (rawRate - 1) * clamp01(params.windSpeedResponse);
  return { direction: [dirX, dirZ], windRate };
}

function waveDirection(
  baseAngle: number,
  wave: WaterWave,
  spread: number,
): [number, number] {
  const angle = baseAngle + wave.angleOffset * spread;
  return [Math.cos(angle), Math.sin(angle)];
}

/**
 * CPU water surface height at a world position and absolute time. Mirrors the
 * vertical Gerstner sum in the shader (horizontal displacement is omitted; the
 * sampler returns the undisplaced height at the queried coordinate).
 */
export function waterHeightAt(
  x: number,
  z: number,
  time: number,
  params: WaterOceanParams,
  waves: WaterWaves,
  motion: WaterMotion,
): number {
  const baseAngle = Math.atan2(motion.direction[1], motion.direction[0]);
  const spread = 0.15 + 1.05 * clamp01(params.waveSpread);
  let height = params.waterLevel;
  for (let index = 0; index < waves.count; index += 1) {
    const wave = waves.waves[index];
    const [dirX, dirZ] = waveDirection(baseAngle, wave, spread);
    const lambda = Math.max(params.waveLength * wave.wavelengthRatio, 0.001);
    const k = (Math.PI * 2) / lambda;
    const omega = k * params.waveSpeed * motion.windRate * Math.sqrt(wave.wavelengthRatio);
    const theta = k * (dirX * x + dirZ * z) - omega * time + wave.phase;
    height += params.waveHeight * wave.amplitude * Math.sin(theta);
  }
  return height;
}
