import { defineField, type ShaderChunk } from "@gen-stage/contract";

export interface WindParams {
  direction: number;
  speed: number;
  strength: number;
  waveFreq: number;
  waveHarmonics: boolean;
  roughnessLength: number;
  referenceHeight: number;
  gustStrength: number;
  gustSpeed: number;
  gustScale: number;
  gustSharpness: number;
  gustTemporality: number;
  shear: boolean;
  shearAngle: number;
  shearHeight: number;
  turbulence: number;
  turbOctaves: number;
  turbLacunarity: number;
  turbGain: number;
  turbBaseFreq: number;
  turbTimeScale: number;
  turbWindCoupling: number;
  verticalStrength: number;
  boundaryLayer: boolean;
}

export interface WindVector {
  x: number;
  y: number;
  z: number;
}

function noise2(x: number, z: number, t = 0): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const it = Math.floor(t);
  const fx = x - ix;
  const fz = z - iz;
  const ft = t - it;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const ut = ft * ft * (3 - 2 * ft);
  const h = (ax: number, az: number, at: number): number => {
    const value = Math.sin(ax * 127.1 + az * 311.7 + at * 74.3) * 43758.5453;
    return value - Math.floor(value);
  };
  return (
    h(ix, iz, it) * (1 - ux) * (1 - uz) * (1 - ut)
    + h(ix + 1, iz, it) * ux * (1 - uz) * (1 - ut)
    + h(ix, iz + 1, it) * (1 - ux) * uz * (1 - ut)
    + h(ix + 1, iz + 1, it) * ux * uz * (1 - ut)
    + h(ix, iz, it + 1) * (1 - ux) * (1 - uz) * ut
    + h(ix + 1, iz, it + 1) * ux * (1 - uz) * ut
    + h(ix, iz + 1, it + 1) * (1 - ux) * uz * ut
    + h(ix + 1, iz + 1, it + 1) * ux * uz * ut
  );
}

export function evaluateWindCpu(
  params: WindParams,
  x: number,
  y: number,
  z: number,
  t: number,
): WindVector {
  const radians = Math.PI / 180;
  const directionAtHeight = (height: number): [number, number] => {
    const shearFraction = Math.max(0, Math.min(1, height / Math.max(params.shearHeight, 1)));
    const angle = (params.direction + (params.shear ? params.shearAngle * shearFraction : 0)) * radians;
    return [Math.cos(angle), Math.sin(angle)];
  };
  const boundaryLayerAt = (height: number): number => {
    if (!params.boundaryLayer) return 1;
    const roughness = Math.max(params.roughnessLength, 0.001);
    const sampleHeight = Math.max(height, roughness * 2);
    const referenceHeight = Math.max(params.referenceHeight, roughness * 2);
    return Math.max(0, Math.log(sampleHeight / roughness) / Math.log(referenceHeight / roughness));
  };
  const fbm = (px: number, pz: number): number => {
    let value = 0;
    let amplitude = 0.5;
    for (let octave = 0; octave < 5; octave += 1) {
      value += amplitude * noise2(px, pz);
      const nextX = (px * 0.991 - pz * 0.13 + 5.2) * 2.1;
      const nextZ = (px * 0.13 + pz * 0.991 + 1.3) * 2.1;
      px = nextX;
      pz = nextZ;
      amplitude *= 0.5;
    }
    return value * 2 - 0.5;
  };

  const [dx, dz] = directionAtHeight(y);
  const [baseDx, baseDz] = directionAtHeight(0);
  const crossX = -dz;
  const crossZ = dx;
  const boundary = boundaryLayerAt(y);
  const phase = t * params.speed + (x * dx + z * dz) * params.waveFreq;
  let sway = Math.sin(phase);
  if (params.waveHarmonics) sway += 0.35 * Math.sin(phase * 2.7 + 0.5);

  const advX = x - baseDx * t * params.gustSpeed;
  const advZ = z - baseDz * t * params.gustSpeed;
  const gustSpatial = Math.max(0, fbm(advX * params.gustScale, advZ * params.gustScale));
  const gustTemporal = params.gustTemporality > 0
    ? 0.5 + 0.5 * Math.sin(t * 0.3 + fbm(advX * 0.0005, advZ * 0.0005) * Math.PI * 2)
    : 1;
  const gust = Math.pow(gustSpatial, params.gustSharpness)
    * (1 - params.gustTemporality + params.gustTemporality * gustTemporal);

  let u = 0;
  let v = 0;
  let norm = 0;
  let frequency = params.turbBaseFreq;
  let amplitude = 1;
  for (let octave = 0; octave < params.turbOctaves; octave += 1) {
    const timeScale = frequency * params.turbTimeScale;
    u += noise2(x * frequency, z * frequency, t * timeScale) * amplitude;
    v += noise2(x * frequency + 47.3, z * frequency + 19.1, t * timeScale + 5.2) * amplitude;
    norm += amplitude;
    frequency *= params.turbLacunarity;
    amplitude *= params.turbGain;
  }
  u /= norm;
  v /= norm;

  const meanWind = Math.abs(sway * params.strength + gust * params.gustStrength) * boundary;
  const turbulenceScale = params.turbulence * (
    (1 - params.turbWindCoupling)
    + params.turbWindCoupling * Math.min(meanWind / Math.max(params.strength, 0.001), 2)
  );
  const baseWind = sway * params.strength + gust * params.gustStrength;
  const alongTurbulence = u * turbulenceScale * boundary;
  const crossTurbulence = v * turbulenceScale * boundary * 0.5;

  return {
    x: dx * baseWind * boundary + alongTurbulence + crossX * crossTurbulence,
    y: (u + v - 1) * 2 * params.verticalStrength * turbulenceScale * boundary,
    z: dz * baseWind * boundary + crossTurbulence + crossZ * alongTurbulence,
  };
}

function shaderNoise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const hash = (ax: number, ay: number, az: number): number => {
    const value = Math.sin(ax * 127.1 + ay * 311.7 + az * 74.3) * 43758.5453;
    return value - Math.floor(value);
  };
  const n00 = hash(ix, iy, iz) * (1 - ux) + hash(ix + 1, iy, iz) * ux;
  const n10 = hash(ix, iy + 1, iz) * (1 - ux) + hash(ix + 1, iy + 1, iz) * ux;
  const n01 = hash(ix, iy, iz + 1) * (1 - ux) + hash(ix + 1, iy, iz + 1) * ux;
  const n11 = hash(ix, iy + 1, iz + 1) * (1 - ux) + hash(ix + 1, iy + 1, iz + 1) * ux;
  return (n00 * (1 - uy) + n10 * uy) * (1 - uz)
    + (n01 * (1 - uy) + n11 * uy) * uz;
}

function shaderFbm2(x: number, z: number): number {
  let value = 0;
  let amplitude = 0.5;
  let px = x;
  let pz = z;
  for (let octave = 0; octave < 5; octave += 1) {
    value += amplitude * shaderNoise3(px, pz, 0);
    const nextX = (px * 0.991 - pz * 0.13 + 5.2) * 2.1;
    const nextZ = (px * 0.13 + pz * 0.991 + 1.3) * 2.1;
    px = nextX;
    pz = nextZ;
    amplitude *= 0.5;
  }
  return value * 2 - 0.5;
}

export function evaluateWindGpuMirror(
  params: WindParams,
  x: number,
  y: number,
  z: number,
  t: number,
): WindVector {
  const radians = Math.PI / 180;
  const directionAtHeight = (height: number): [number, number] => {
    const fraction = Math.max(0, Math.min(1, height / Math.max(params.shearHeight, 1)));
    const angle = (params.direction + (params.shear ? params.shearAngle * fraction : 0)) * radians;
    return [Math.cos(angle), Math.sin(angle)];
  };
  const [dx, dz] = directionAtHeight(y);
  const [baseDx, baseDz] = directionAtHeight(0);
  const crossX = -dz;
  const crossZ = dx;
  const roughness = Math.max(params.roughnessLength, 0.001);
  const boundary = params.boundaryLayer
    ? Math.max(
      0,
      Math.log(Math.max(y, roughness * 2) / roughness)
        / Math.log(Math.max(params.referenceHeight, roughness * 2) / roughness),
    )
    : 1;
  const phase = t * params.speed + (x * dx + z * dz) * params.waveFreq;
  const sway = Math.sin(phase)
    + (params.waveHarmonics ? 0.35 * Math.sin(phase * 2.7 + 0.5) : 0);
  const advectedX = x - baseDx * t * params.gustSpeed;
  const advectedZ = z - baseDz * t * params.gustSpeed;
  const gustSpatial = Math.max(0, shaderFbm2(
    advectedX * params.gustScale,
    advectedZ * params.gustScale,
  ));
  const temporalPulse = params.gustTemporality > 0
    ? 0.5 + 0.5 * Math.sin(
      t * 0.3 + shaderFbm2(advectedX * 0.0005, advectedZ * 0.0005) * Math.PI * 2,
    )
    : 1;
  const gust = gustSpatial ** params.gustSharpness
    * (1 - params.gustTemporality + params.gustTemporality * temporalPulse);

  let frequency = params.turbBaseFreq;
  let amplitude = 1;
  let norm = 0;
  let along = 0;
  let across = 0;
  for (let octave = 0; octave < params.turbOctaves; octave += 1) {
    const time = frequency * params.turbTimeScale * t;
    along += shaderNoise3(x * frequency, z * frequency, time) * amplitude;
    across += shaderNoise3(
      x * frequency + 47.3,
      z * frequency + 19.1,
      time + 5.2,
    ) * amplitude;
    norm += amplitude;
    frequency *= params.turbLacunarity;
    amplitude *= params.turbGain;
  }
  along /= norm;
  across /= norm;

  const baseWind = sway * params.strength + gust * params.gustStrength;
  const meanWind = Math.abs(baseWind) * boundary;
  const turbulenceScale = params.turbulence
    * (1 - params.turbWindCoupling + params.turbWindCoupling
      * Math.min(meanWind / Math.max(params.strength, 0.001), 2));
  const alongTurbulence = along * turbulenceScale * boundary;
  const acrossTurbulence = across * turbulenceScale * boundary * 0.5;
  return {
    x: dx * baseWind * boundary + alongTurbulence + crossX * acrossTurbulence,
    y: (along + across - 1) * 2 * params.verticalStrength * turbulenceScale * boundary,
    z: dz * baseWind * boundary + acrossTurbulence + crossZ * alongTurbulence,
  };
}

export const windShaderChunk: ShaderChunk = {
  name: "wind-default",
  entry: "gsWindEvaluate",
  source: `
uniform float u_windDirection;
uniform float u_windSpeed;
uniform float u_windStrength;
uniform float u_windWaveFreq;
uniform float u_windWaveHarmonics;
uniform float u_roughnessLength;
uniform float u_referenceHeight;
uniform float u_gustStrength;
uniform float u_gustSpeed;
uniform float u_gustScale;
uniform float u_gustSharpness;
uniform float u_gustTemporality;
uniform float u_shear;
uniform float u_shearAngle;
uniform float u_shearHeight;
uniform float u_turbulence;
uniform float u_turbOctaves;
uniform float u_turbLacunarity;
uniform float u_turbGain;
uniform float u_turbBaseFreq;
uniform float u_turbTimeScale;
uniform float u_turbWindCoupling;
uniform float u_verticalStrength;
uniform float u_boundaryLayer;
uniform float u_windTime;
float gsWindNoise3(vec3 point) {
  vec3 cell = floor(point);
  vec3 fraction = fract(point);
  vec3 blend = fraction * fraction * (3.0 - 2.0 * fraction);
  float n000 = fract(sin(dot(cell, vec3(127.1, 311.7, 74.3))) * 43758.5453);
  float n100 = fract(sin(dot(cell + vec3(1.0, 0.0, 0.0), vec3(127.1, 311.7, 74.3))) * 43758.5453);
  float n010 = fract(sin(dot(cell + vec3(0.0, 1.0, 0.0), vec3(127.1, 311.7, 74.3))) * 43758.5453);
  float n110 = fract(sin(dot(cell + vec3(1.0, 1.0, 0.0), vec3(127.1, 311.7, 74.3))) * 43758.5453);
  float n001 = fract(sin(dot(cell + vec3(0.0, 0.0, 1.0), vec3(127.1, 311.7, 74.3))) * 43758.5453);
  float n101 = fract(sin(dot(cell + vec3(1.0, 0.0, 1.0), vec3(127.1, 311.7, 74.3))) * 43758.5453);
  float n011 = fract(sin(dot(cell + vec3(0.0, 1.0, 1.0), vec3(127.1, 311.7, 74.3))) * 43758.5453);
  float n111 = fract(sin(dot(cell + vec3(1.0, 1.0, 1.0), vec3(127.1, 311.7, 74.3))) * 43758.5453);
  float n00 = mix(n000, n100, blend.x);
  float n10 = mix(n010, n110, blend.x);
  float n01 = mix(n001, n101, blend.x);
  float n11 = mix(n011, n111, blend.x);
  return mix(mix(n00, n10, blend.y), mix(n01, n11, blend.y), blend.z);
}
float gsWindFbm2(vec2 point) {
  float value = 0.0;
  float amplitude = 0.5;
  vec2 p = point;
  for (int octave = 0; octave < 5; octave++) {
    value += amplitude * gsWindNoise3(vec3(p, 0.0));
    p = (mat2(0.991, 0.13, -0.13, 0.991) * p + vec2(5.2, 1.3)) * 2.1;
    amplitude *= 0.5;
  }
  return value * 2.0 - 0.5;
}
vec2 gsWindDirectionAtHeight(float y) {
  float angle = radians(u_windDirection);
  if (u_shear > 0.5) {
    float shearFraction = clamp(y / max(u_shearHeight, 1.0), 0.0, 1.0);
    angle += radians(u_shearAngle) * shearFraction;
  }
  return vec2(cos(angle), sin(angle));
}
float gsWindBoundaryLayer(float y) {
  if (u_boundaryLayer < 0.5) return 1.0;
  float roughness = max(u_roughnessLength, 0.001);
  float sampleHeight = max(y, roughness * 2.0);
  float referenceHeight = max(u_referenceHeight, roughness * 2.0);
  return max(0.0, log(sampleHeight / roughness) / log(referenceHeight / roughness));
}
vec2 gsWindTurbulence(vec2 worldXZ, float time) {
  float along = 0.0;
  float across = 0.0;
  float norm = 0.0;
  float frequency = u_turbBaseFreq;
  float amplitude = 1.0;
  for (int octave = 0; octave < 8; octave++) {
    if (float(octave) >= u_turbOctaves) break;
    float timeScale = frequency * u_turbTimeScale;
    along += gsWindNoise3(vec3(worldXZ * frequency, time * timeScale)) * amplitude;
    across += gsWindNoise3(vec3(worldXZ * frequency + vec2(47.3, 19.1), time * timeScale + 5.2)) * amplitude;
    norm += amplitude;
    frequency *= u_turbLacunarity;
    amplitude *= u_turbGain;
  }
  return vec2(along, across) / max(norm, 0.0001);
}
vec3 gsWindEvaluate(vec3 position) {
  vec2 direction = gsWindDirectionAtHeight(position.y);
  vec2 baseDirection = gsWindDirectionAtHeight(0.0);
  vec2 crossDirection = vec2(-direction.y, direction.x);
  float boundary = gsWindBoundaryLayer(position.y);
  float phase = u_windTime * u_windSpeed + dot(position.xz, direction) * u_windWaveFreq;
  float sway = sin(phase);
  if (u_windWaveHarmonics > 0.5) sway += 0.35 * sin(phase * 2.7 + 0.5);
  vec2 advected = position.xz - baseDirection * u_windTime * u_gustSpeed;
  float gustSpatial = max(0.0, gsWindFbm2(advected * u_gustScale));
  float gustTemporal = u_gustTemporality > 0.0
    ? 0.5 + 0.5 * sin(u_windTime * 0.3 + gsWindFbm2(advected * 0.0005) * 6.28318530718)
    : 1.0;
  float gust = pow(gustSpatial, u_gustSharpness)
    * (1.0 - u_gustTemporality + u_gustTemporality * gustTemporal);
  vec2 turbulence = gsWindTurbulence(position.xz, u_windTime);
  float meanWind = abs(sway * u_windStrength + gust * u_gustStrength) * boundary;
  float turbulenceScale = u_turbulence * (
    (1.0 - u_turbWindCoupling)
    + u_turbWindCoupling * min(meanWind / max(u_windStrength, 0.001), 2.0)
  );
  float baseWind = sway * u_windStrength + gust * u_gustStrength;
  float alongTurbulence = turbulence.x * turbulenceScale * boundary;
  float crossTurbulence = turbulence.y * turbulenceScale * boundary * 0.5;
  return vec3(
    direction.x * baseWind * boundary + alongTurbulence + crossDirection.x * crossTurbulence,
    (turbulence.x + turbulence.y - 1.0) * 2.0 * u_verticalStrength * turbulenceScale * boundary,
    direction.y * baseWind * boundary + crossTurbulence + crossDirection.y * alongTurbulence
  );
}
`,
  uniforms: {},
};

export const fieldWind = defineField<WindParams, WindVector>({
  id: "field.wind",
  apiVersion: 1,
  title: "Wind",
  version: "0.1.0",
  role: "field",
  checkpointStateless: true,
  schema: {
    direction: { type: "number", default: 45, min: 0, max: 360, step: 1, unit: "deg", effect: "uniform" },
    speed: { type: "number", default: 1.8, min: 0, max: 10, step: 0.01, effect: "uniform" },
    strength: { type: "number", default: 12, min: 0, max: 40, step: 0.1, effect: "uniform" },
    waveFreq: { type: "number", default: 0.019, min: 0.001, max: 0.1, step: 0.001, effect: "uniform" },
    waveHarmonics: { type: "boolean", default: true, effect: "uniform" },
    roughnessLength: { type: "number", default: 0.05, min: 0.001, max: 1, step: 0.001, effect: "uniform" },
    referenceHeight: { type: "number", default: 200, min: 10, max: 500, step: 1, effect: "uniform" },
    gustStrength: { type: "number", default: 18, min: 0, max: 60, step: 0.1, effect: "uniform" },
    gustSpeed: { type: "number", default: 3, min: 0, max: 10, step: 0.01, effect: "uniform" },
    gustScale: { type: "number", default: 0.003, min: 0.001, max: 0.02, step: 0.0001, effect: "uniform" },
    gustSharpness: { type: "number", default: 2, min: 0.5, max: 6, step: 0.1, effect: "uniform" },
    gustTemporality: { type: "number", default: 0.3, min: 0, max: 1, step: 0.01, effect: "uniform" },
    shear: { type: "boolean", default: true, effect: "uniform" },
    shearAngle: { type: "number", default: 25, min: -90, max: 90, step: 0.5, unit: "deg", effect: "uniform" },
    shearHeight: { type: "number", default: 150, min: 10, max: 500, step: 1, effect: "uniform" },
    turbulence: { type: "number", default: 3, min: 0, max: 20, step: 0.1, effect: "uniform" },
    turbOctaves: { type: "integer", default: 5, min: 1, max: 8, effect: "uniform" },
    turbLacunarity: { type: "number", default: 2.1, min: 1.5, max: 4, step: 0.05, effect: "uniform" },
    turbGain: { type: "number", default: 0.55, min: 0.3, max: 0.8, step: 0.01, effect: "uniform" },
    turbBaseFreq: { type: "number", default: 0.005, min: 0.001, max: 0.05, step: 0.001, effect: "uniform" },
    turbTimeScale: { type: "number", default: 1, min: 0, max: 5, step: 0.01, effect: "uniform" },
    turbWindCoupling: { type: "number", default: 0.7, min: 0, max: 1, step: 0.01, effect: "uniform" },
    verticalStrength: { type: "number", default: 0.15, min: 0, max: 1, step: 0.01, effect: "uniform" },
    boundaryLayer: { type: "boolean", default: true, effect: "uniform" },
  },
  presets: [
    {
      id: "wind-calm",
      title: "Calm air",
      params: {
        speed: 0.55, strength: 3, gustStrength: 4, turbulence: 0.7,
        turbOctaves: 3, gustTemporality: 0.15, verticalStrength: 0.06,
      },
    },
    {
      id: "wind-breeze",
      title: "Meadow breeze",
      params: {
        direction: 45, speed: 1.8, strength: 12, gustStrength: 18,
        gustTemporality: 0.3, turbulence: 3, turbWindCoupling: 0.7,
      },
    },
    {
      id: "wind-gusty",
      title: "Gusty ridge wind",
      params: {
        direction: 125, speed: 2.7, strength: 24, gustStrength: 48,
        gustSpeed: 5.5, gustScale: 0.006, gustSharpness: 3.2,
        gustTemporality: 0.75, turbulence: 8, shearAngle: 38,
        turbWindCoupling: 0.85, verticalStrength: 0.35,
      },
    },
    {
      id: "wind-storm",
      title: "Storm front",
      params: {
        direction: 280, speed: 4.2, strength: 38, waveFreq: 0.035,
        gustStrength: 58, gustSpeed: 7.5, gustScale: 0.01,
        gustSharpness: 4.5, gustTemporality: 0.9, turbulence: 14,
        turbOctaves: 7, turbWindCoupling: 1, verticalStrength: 0.7,
      },
    },
  ],
  provides: ["field.wind"],
  create(ctx, initialParams) {
    let params = { ...initialParams };
    const metadata = { directionDegrees: params.direction };
    const uniforms: Record<string, { value: number }> = {
      u_windDirection: { value: params.direction },
      u_windSpeed: { value: params.speed },
      u_windStrength: { value: params.strength },
      u_windWaveFreq: { value: params.waveFreq },
      u_windWaveHarmonics: { value: params.waveHarmonics ? 1 : 0 },
      u_roughnessLength: { value: params.roughnessLength },
      u_referenceHeight: { value: params.referenceHeight },
      u_gustStrength: { value: params.gustStrength },
      u_gustSpeed: { value: params.gustSpeed },
      u_gustScale: { value: params.gustScale },
      u_gustSharpness: { value: params.gustSharpness },
      u_gustTemporality: { value: params.gustTemporality },
      u_shear: { value: params.shear ? 1 : 0 },
      u_shearAngle: { value: params.shearAngle },
      u_shearHeight: { value: params.shearHeight },
      u_turbulence: { value: params.turbulence },
      u_turbOctaves: { value: params.turbOctaves },
      u_turbLacunarity: { value: params.turbLacunarity },
      u_turbGain: { value: params.turbGain },
      u_turbBaseFreq: { value: params.turbBaseFreq },
      u_turbTimeScale: { value: params.turbTimeScale },
      u_turbWindCoupling: { value: params.turbWindCoupling },
      u_verticalStrength: { value: params.verticalStrength },
      u_boundaryLayer: { value: params.boundaryLayer ? 1 : 0 },
      u_windTime: { value: ctx.time.t },
    };
    return {
      sample: (x, y, z, time) => evaluateWindCpu(params, x, y, z, time),
      shader: { ...windShaderChunk, uniforms },
      metadata,
      update(_dt, updateCtx) {
        uniforms.u_windTime.value = updateCtx.time.t;
      },
      setParams(changed) {
        params = { ...params, ...changed };
        metadata.directionDegrees = params.direction;
        const uniformValues: Record<string, number> = {
          direction: params.direction,
          speed: params.speed,
          strength: params.strength,
          waveFreq: params.waveFreq,
          waveHarmonics: params.waveHarmonics ? 1 : 0,
          roughnessLength: params.roughnessLength,
          referenceHeight: params.referenceHeight,
          gustStrength: params.gustStrength,
          gustSpeed: params.gustSpeed,
          gustScale: params.gustScale,
          gustSharpness: params.gustSharpness,
          gustTemporality: params.gustTemporality,
          shear: params.shear ? 1 : 0,
          shearAngle: params.shearAngle,
          shearHeight: params.shearHeight,
          turbulence: params.turbulence,
          turbOctaves: params.turbOctaves,
          turbLacunarity: params.turbLacunarity,
          turbGain: params.turbGain,
          turbBaseFreq: params.turbBaseFreq,
          turbTimeScale: params.turbTimeScale,
          turbWindCoupling: params.turbWindCoupling,
          verticalStrength: params.verticalStrength,
          boundaryLayer: params.boundaryLayer ? 1 : 0,
        };
        const uniformNames: Record<string, string> = {
          direction: "u_windDirection",
          speed: "u_windSpeed",
          strength: "u_windStrength",
          waveFreq: "u_windWaveFreq",
          waveHarmonics: "u_windWaveHarmonics",
          roughnessLength: "u_roughnessLength",
          referenceHeight: "u_referenceHeight",
          gustStrength: "u_gustStrength",
          gustSpeed: "u_gustSpeed",
          gustScale: "u_gustScale",
          gustSharpness: "u_gustSharpness",
          gustTemporality: "u_gustTemporality",
          shear: "u_shear",
          shearAngle: "u_shearAngle",
          shearHeight: "u_shearHeight",
          turbulence: "u_turbulence",
          turbOctaves: "u_turbOctaves",
          turbLacunarity: "u_turbLacunarity",
          turbGain: "u_turbGain",
          turbBaseFreq: "u_turbBaseFreq",
          turbTimeScale: "u_turbTimeScale",
          turbWindCoupling: "u_turbWindCoupling",
          verticalStrength: "u_verticalStrength",
          boundaryLayer: "u_boundaryLayer",
        };
        for (const [key, value] of Object.entries(changed)) {
          const uniformName = uniformNames[key];
          if (uniformName) uniforms[uniformName].value = uniformValues[key];
        }
      },
      dispose() {},
    };
  },
});
