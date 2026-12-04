import { defineField } from "@gen-stage/contract";

export type DensityShape = "radial" | "noise" | "bands";

export interface DensityParams {
  shape: DensityShape;
  radius: number;
  falloff: number;
  scale: number;
  seed: number;
}

function fract(value: number): number {
  return value - Math.floor(value);
}

function hash3(ix: number, iy: number, iz: number): number {
  return fract(Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.3) * 43758.5453);
}

function valueNoise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);
  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const ny0 = nx00 + (nx10 - nx00) * uy;
  const ny1 = nx01 + (nx11 - nx01) * uy;
  return ny0 + (ny1 - ny0) * uz;
}

function fbm3(x: number, y: number, z: number, octaves: number): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += amplitude * valueNoise3(x * frequency, y * frequency, z * frequency);
    norm += amplitude;
    frequency *= 2;
    amplitude *= 0.5;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function seedHash(seed: number, salt: number): number {
  let value = (seed >>> 0) ^ 0x9e3779b9 ^ Math.imul(salt, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0x5bd1e995);
  value ^= value >>> 15;
  return (value >>> 0) / 0x100000000;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

const NOISE_OCTAVES = 4;

/**
 * Deterministic scalar density field in [0, 1] used by scatterers and particle
 * placement. `shape` selects the spatial pattern: a soft radial falloff, a
 * fractal noise field, or concentric/horizontal bands bounded by a falloff.
 */
export function evaluateDensity(params: DensityParams, x: number, y: number, z: number): number {
  const radius = Math.max(params.radius, 1e-6);
  switch (params.shape) {
    case "radial": {
      const distance = Math.sqrt(x * x + y * y + z * z);
      const normalized = Math.min(1, distance / radius);
      return Math.pow(Math.max(0, 1 - normalized), params.falloff);
    }
    case "noise": {
      const offsets = [
        seedHash(params.seed, 0) * 100,
        seedHash(params.seed, 1) * 100,
        seedHash(params.seed, 2) * 100,
      ];
      return clamp01(fbm3(
        x * params.scale + offsets[0],
        y * params.scale + offsets[1],
        z * params.scale + offsets[2],
        NOISE_OCTAVES,
      ));
    }
    case "bands": {
      const distance = Math.sqrt(x * x + y * y + z * z);
      const normalized = Math.min(1, distance / radius);
      const mask = Math.pow(Math.max(0, 1 - normalized), params.falloff);
      const phase = seedHash(params.seed, 9) * Math.PI * 2;
      const band = 0.5 + 0.5 * Math.sin(y * params.scale + phase);
      return clamp01(band * mask);
    }
  }
}

export const fieldDensity = defineField<DensityParams, number>({
  id: "field.density",
  apiVersion: 1,
  title: "Density",
  version: "0.1.0",
  role: "field",
  checkpointStateless: true,
  schema: {
    shape: {
      type: "enum",
      label: "Shape",
      description: "Radial falloff, fractal noise, or layered bands.",
      default: "radial",
      options: ["radial", "noise", "bands"],
      effect: "uniform",
    },
    radius: {
      type: "number",
      label: "Radius",
      description: "Extent of the radial falloff / band mask.",
      default: 150,
      min: 1,
      max: 1000,
      step: 1,
      effect: "uniform",
    },
    falloff: {
      type: "number",
      label: "Falloff",
      description: "Edge sharpness exponent; higher values fall off faster.",
      default: 2,
      min: 0.1,
      max: 10,
      step: 0.1,
      effect: "uniform",
    },
    scale: {
      type: "number",
      label: "Feature scale",
      description: "Noise frequency, or band spatial frequency for the bands shape.",
      default: 0.02,
      min: 0.001,
      max: 0.2,
      step: 0.001,
      effect: "uniform",
    },
    seed: { type: "seed", default: 1, effect: "uniform" },
  },
  presets: [
    {
      id: "density-core",
      title: "Dense core",
      params: { shape: "radial", radius: 120, falloff: 3 },
    },
    {
      id: "density-clouds",
      title: "Cloudy field",
      params: { shape: "noise", scale: 0.03, seed: 5 },
    },
    {
      id: "density-strata",
      title: "Strata bands",
      params: { shape: "bands", radius: 220, scale: 0.08, falloff: 1.5 },
    },
  ],
  provides: ["field.density"],
  create(_ctx, initialParams) {
    let params = { ...initialParams };
    if (
      !Number.isFinite(params.radius) || params.radius <= 0
      || !Number.isFinite(params.falloff) || params.falloff <= 0
      || !Number.isFinite(params.scale) || params.scale <= 0
      || !["radial", "noise", "bands"].includes(params.shape)
    ) {
      throw new Error(
        "Density field requires a valid shape and positive radius, falloff, and scale",
      );
    }
    return {
      sample: (x, y, z) => evaluateDensity(params, x, y, z),
      setParams(changed) {
        params = { ...params, ...changed };
      },
      dispose() {},
    };
  },
});
