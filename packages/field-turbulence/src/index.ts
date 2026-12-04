import { defineField, type ShaderChunk } from "@gen-stage/contract";

export interface TurbulenceParams {
  scale: number;
  strength: number;
  speed: number;
  octaves: number;
  seed: number;
}

export interface TurbulenceVector {
  x: number;
  y: number;
  z: number;
}

export interface TurbulenceSeedOffsets {
  o1: [number, number, number];
  o2: [number, number, number];
  o3: [number, number, number];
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

export function computeTurbulenceSeedOffsets(seed: number): TurbulenceSeedOffsets {
  const range = 100;
  return {
    o1: [seedHash(seed, 0) * range, seedHash(seed, 1) * range, seedHash(seed, 2) * range],
    o2: [seedHash(seed, 3) * range, seedHash(seed, 4) * range, seedHash(seed, 5) * range],
    o3: [seedHash(seed, 6) * range, seedHash(seed, 7) * range, seedHash(seed, 8) * range],
  };
}

const CURL_STEP = 0.5;
const CURL_INV = 1 / (2 * CURL_STEP);

/**
 * Deterministic divergence-free vector turbulence via the curl of three
 * independently-offset fBm value-noise fields. The resulting field is sampled
 * in noise space (`position * scale + time drift`), so `scale` controls feature
 * size and `speed` controls temporal evolution.
 */
export function evaluateTurbulence(
  params: TurbulenceParams,
  x: number,
  y: number,
  z: number,
  t: number,
): TurbulenceVector {
  const offsets = computeTurbulenceSeedOffsets(params.seed);
  const driftX = t * params.speed;
  const driftY = t * params.speed * 0.7;
  const driftZ = t * params.speed * 0.5;
  const qx = x * params.scale + driftX;
  const qy = y * params.scale + driftY;
  const qz = z * params.scale + driftZ;
  const octaves = params.octaves;

  const f1 = (ax: number, ay: number, az: number): number =>
    fbm3(ax + offsets.o1[0], ay + offsets.o1[1], az + offsets.o1[2], octaves);
  const f2 = (ax: number, ay: number, az: number): number =>
    fbm3(ax + offsets.o2[0], ay + offsets.o2[1], az + offsets.o2[2], octaves);
  const f3 = (ax: number, ay: number, az: number): number =>
    fbm3(ax + offsets.o3[0], ay + offsets.o3[1], az + offsets.o3[2], octaves);

  const f1x = (f1(qx + CURL_STEP, qy, qz) - f1(qx - CURL_STEP, qy, qz)) * CURL_INV;
  const f1y = (f1(qx, qy + CURL_STEP, qz) - f1(qx, qy - CURL_STEP, qz)) * CURL_INV;
  const f1z = (f1(qx, qy, qz + CURL_STEP) - f1(qx, qy, qz - CURL_STEP)) * CURL_INV;

  const f2x = (f2(qx + CURL_STEP, qy, qz) - f2(qx - CURL_STEP, qy, qz)) * CURL_INV;
  const f2y = (f2(qx, qy + CURL_STEP, qz) - f2(qx, qy - CURL_STEP, qz)) * CURL_INV;
  const f2z = (f2(qx, qy, qz + CURL_STEP) - f2(qx, qy, qz - CURL_STEP)) * CURL_INV;

  const f3x = (f3(qx + CURL_STEP, qy, qz) - f3(qx - CURL_STEP, qy, qz)) * CURL_INV;
  const f3y = (f3(qx, qy + CURL_STEP, qz) - f3(qx, qy - CURL_STEP, qz)) * CURL_INV;
  const f3z = (f3(qx, qy, qz + CURL_STEP) - f3(qx, qy, qz - CURL_STEP)) * CURL_INV;

  return {
    x: (f3y - f2z) * params.strength,
    y: (f1z - f3x) * params.strength,
    z: (f2x - f1y) * params.strength,
  };
}

export const turbulenceShaderChunk: ShaderChunk = {
  name: "turbulence-default",
  entry: "gsTurbulenceEvaluate",
  source: `
uniform float u_turbScale;
uniform float u_turbStrength;
uniform float u_turbSpeed;
uniform float u_turbOctaves;
uniform float u_turbTime;
uniform float u_turbOffset1X;
uniform float u_turbOffset1Y;
uniform float u_turbOffset1Z;
uniform float u_turbOffset2X;
uniform float u_turbOffset2Y;
uniform float u_turbOffset2Z;
uniform float u_turbOffset3X;
uniform float u_turbOffset3Y;
uniform float u_turbOffset3Z;
float gsTurbHash(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.3))) * 43758.5453);
}
float gsTurbNoise3(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = gsTurbHash(cell);
  float n100 = gsTurbHash(cell + vec3(1.0, 0.0, 0.0));
  float n010 = gsTurbHash(cell + vec3(0.0, 1.0, 0.0));
  float n110 = gsTurbHash(cell + vec3(1.0, 1.0, 0.0));
  float n001 = gsTurbHash(cell + vec3(0.0, 0.0, 1.0));
  float n101 = gsTurbHash(cell + vec3(1.0, 0.0, 1.0));
  float n011 = gsTurbHash(cell + vec3(0.0, 1.0, 1.0));
  float n111 = gsTurbHash(cell + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float ny0 = mix(nx00, nx10, u.y);
  float ny1 = mix(nx01, nx11, u.y);
  return mix(ny0, ny1, u.z);
}
float gsTurbFbm3(vec3 p, float octaves) {
  float sum = 0.0;
  float amplitude = 0.5;
  float frequency = 1.0;
  float norm = 0.0;
  for (int octave = 0; octave < 8; octave++) {
    if (float(octave) >= octaves) break;
    sum += amplitude * gsTurbNoise3(p * frequency);
    norm += amplitude;
    frequency *= 2.0;
    amplitude *= 0.5;
  }
  return norm > 0.0 ? sum / norm : 0.5;
}
float gsTurbField1(vec3 q) {
  return gsTurbFbm3(q + vec3(u_turbOffset1X, u_turbOffset1Y, u_turbOffset1Z), u_turbOctaves);
}
float gsTurbField2(vec3 q) {
  return gsTurbFbm3(q + vec3(u_turbOffset2X, u_turbOffset2Y, u_turbOffset2Z), u_turbOctaves);
}
float gsTurbField3(vec3 q) {
  return gsTurbFbm3(q + vec3(u_turbOffset3X, u_turbOffset3Y, u_turbOffset3Z), u_turbOctaves);
}
vec3 gsTurbulenceEvaluate(vec3 position) {
  vec3 drift = u_turbTime * u_turbSpeed * vec3(1.0, 0.7, 0.5);
  vec3 q = position * u_turbScale + drift;
  float h = 0.5;
  float inv = 1.0 / (2.0 * h);
  float f1x = (gsTurbField1(q + vec3(h, 0.0, 0.0)) - gsTurbField1(q - vec3(h, 0.0, 0.0))) * inv;
  float f1y = (gsTurbField1(q + vec3(0.0, h, 0.0)) - gsTurbField1(q - vec3(0.0, h, 0.0))) * inv;
  float f1z = (gsTurbField1(q + vec3(0.0, 0.0, h)) - gsTurbField1(q - vec3(0.0, 0.0, h))) * inv;
  float f2x = (gsTurbField2(q + vec3(h, 0.0, 0.0)) - gsTurbField2(q - vec3(h, 0.0, 0.0))) * inv;
  float f2y = (gsTurbField2(q + vec3(0.0, h, 0.0)) - gsTurbField2(q - vec3(0.0, h, 0.0))) * inv;
  float f2z = (gsTurbField2(q + vec3(0.0, 0.0, h)) - gsTurbField2(q - vec3(0.0, 0.0, h))) * inv;
  float f3x = (gsTurbField3(q + vec3(h, 0.0, 0.0)) - gsTurbField3(q - vec3(h, 0.0, 0.0))) * inv;
  float f3y = (gsTurbField3(q + vec3(0.0, h, 0.0)) - gsTurbField3(q - vec3(0.0, h, 0.0))) * inv;
  float f3z = (gsTurbField3(q + vec3(0.0, 0.0, h)) - gsTurbField3(q - vec3(0.0, 0.0, h))) * inv;
  return u_turbStrength * vec3(f3y - f2z, f1z - f3x, f2x - f1y);
}
`,
  uniforms: {},
};

export const fieldTurbulence = defineField<TurbulenceParams, TurbulenceVector>({
  id: "field.turbulence",
  apiVersion: 1,
  title: "Turbulence",
  version: "0.1.0",
  role: "field",
  checkpointStateless: true,
  schema: {
    scale: {
      type: "number",
      label: "Feature scale",
      description: "Spatial frequency of the turbulence; smaller values produce larger eddies.",
      default: 0.02,
      min: 0.001,
      max: 0.1,
      step: 0.001,
      effect: "uniform",
    },
    strength: { type: "number", default: 12, min: 0, max: 50, step: 0.1, effect: "uniform" },
    speed: { type: "number", label: "Evolution speed", default: 1, min: 0, max: 10, step: 0.01, effect: "uniform" },
    octaves: { type: "integer", default: 3, min: 1, max: 8, effect: "uniform" },
    seed: { type: "seed", default: 1, effect: "uniform" },
  },
  presets: [
    {
      id: "turbulence-calm",
      title: "Gentle drift",
      params: { scale: 0.01, strength: 4, speed: 0.4, octaves: 2 },
    },
    {
      id: "turbulence-breeze",
      title: "Breezy turbulence",
      params: { scale: 0.02, strength: 12, speed: 1, octaves: 3 },
    },
    {
      id: "turbulence-storm",
      title: "Storm turbulence",
      params: { scale: 0.05, strength: 40, speed: 4, octaves: 6, seed: 7 },
    },
  ],
  provides: ["field.turbulence"],
  create(ctx, initialParams) {
    let params = { ...initialParams };
    if (
      !Number.isFinite(params.scale) || params.scale <= 0
      || !Number.isFinite(params.strength) || params.strength < 0
      || !Number.isFinite(params.speed) || params.speed < 0
      || !Number.isInteger(params.octaves) || params.octaves < 1
    ) {
      throw new Error(
        "Turbulence field requires positive scale, non-negative strength and speed, and a positive integer octave count",
      );
    }

    const applyOffsets = (target: Record<string, { value: number }>): void => {
      const offsets = computeTurbulenceSeedOffsets(params.seed);
      target.u_turbOffset1X.value = offsets.o1[0];
      target.u_turbOffset1Y.value = offsets.o1[1];
      target.u_turbOffset1Z.value = offsets.o1[2];
      target.u_turbOffset2X.value = offsets.o2[0];
      target.u_turbOffset2Y.value = offsets.o2[1];
      target.u_turbOffset2Z.value = offsets.o2[2];
      target.u_turbOffset3X.value = offsets.o3[0];
      target.u_turbOffset3Y.value = offsets.o3[1];
      target.u_turbOffset3Z.value = offsets.o3[2];
    };

    const uniforms: Record<string, { value: number }> = {
      u_turbScale: { value: params.scale },
      u_turbStrength: { value: params.strength },
      u_turbSpeed: { value: params.speed },
      u_turbOctaves: { value: params.octaves },
      u_turbTime: { value: ctx.time.t },
      u_turbOffset1X: { value: 0 },
      u_turbOffset1Y: { value: 0 },
      u_turbOffset1Z: { value: 0 },
      u_turbOffset2X: { value: 0 },
      u_turbOffset2Y: { value: 0 },
      u_turbOffset2Z: { value: 0 },
      u_turbOffset3X: { value: 0 },
      u_turbOffset3Y: { value: 0 },
      u_turbOffset3Z: { value: 0 },
    };
    applyOffsets(uniforms);

    return {
      sample: (x, y, z, time) => evaluateTurbulence(params, x, y, z, time),
      shader: { ...turbulenceShaderChunk, uniforms },
      update(_dt, updateCtx) {
        uniforms.u_turbTime.value = updateCtx.time.t;
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.scale !== undefined) uniforms.u_turbScale.value = params.scale;
        if (changed.strength !== undefined) uniforms.u_turbStrength.value = params.strength;
        if (changed.speed !== undefined) uniforms.u_turbSpeed.value = params.speed;
        if (changed.octaves !== undefined) uniforms.u_turbOctaves.value = params.octaves;
        if (changed.seed !== undefined) applyOffsets(uniforms);
      },
      dispose() {},
    };
  },
});
