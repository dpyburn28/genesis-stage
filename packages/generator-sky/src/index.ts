import * as THREE from "three";
import {
  defineGenerator,
  type Context,
  type GeneratorInstance,
  type SampledField,
} from "@gen-stage/contract";

export interface TemperateSkyParams {
  topColor: string;
  bottomColor: string;
  cloudSpeed: number;
  cloudScale: number;
  cloudDensity: number;
  cloudSoftness: number;
  cloudBrightness: number;
  horizonFade: number;
  horizonOffset: number;
  cloudHeight: number;
}

export interface DesertSkyParams {
  zenithColor: string;
  horizonColor: string;
  groundColor: string;
  horizonSharpness: number;
  horizonOffset: number;
  hazeColor: string;
  hazeStrength: number;
  cloudSpeed: number;
  cloudScale: number;
  cloudDensity: number;
  cloudSoftness: number;
  cloudBrightness: number;
  cloudHeight: number;
  cloudColor: string;
  cloudShadowColor: string;
  starDensity: number;
  starBrightness: number;
  starSize: number;
  nightBlend: number;
  autoNight: boolean;
}

interface SunFieldData {
  direction: { x: number; y: number; z: number };
  color: THREE.Color;
  intensity: number;
  params: { sunSize: number; sunBloom: number };
}

const temperateSchema = {
  topColor: { type: "color" as const, default: "#1a66e6", effect: "uniform" as const },
  bottomColor: { type: "color" as const, default: "#e6b380", effect: "uniform" as const },
  cloudSpeed: { type: "number" as const, default: 0.05, min: 0, max: 0.5, step: 0.001, effect: "uniform" as const },
  cloudScale: { type: "number" as const, default: 2, min: 0.1, max: 8, step: 0.1, effect: "uniform" as const },
  cloudDensity: { type: "number" as const, default: 0.4, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  cloudSoftness: { type: "number" as const, default: 0.5, min: 0.01, max: 1, step: 0.01, effect: "uniform" as const },
  cloudBrightness: { type: "number" as const, default: 1, min: 0.5, max: 1, step: 0.01, effect: "uniform" as const },
  horizonFade: { type: "number" as const, default: 0.15, min: 0.01, max: 0.5, step: 0.01, effect: "uniform" as const },
  horizonOffset: { type: "number" as const, default: 0, min: -1, max: 1, step: 0.01, effect: "uniform" as const },
  cloudHeight: { type: "number" as const, default: 0, min: -1, max: 1, step: 0.01, effect: "uniform" as const },
};

const desertSchema = {
  zenithColor: { type: "color" as const, default: "#1c55c8", effect: "uniform" as const },
  horizonColor: { type: "color" as const, default: "#c89b5a", effect: "uniform" as const },
  groundColor: { type: "color" as const, default: "#b48246", effect: "uniform" as const },
  horizonSharpness: { type: "number" as const, default: 1.8, min: 0.5, max: 4, step: 0.05, effect: "uniform" as const },
  horizonOffset: { type: "number" as const, default: 0.05, min: -0.5, max: 0.5, step: 0.01, effect: "uniform" as const },
  hazeColor: { type: "color" as const, default: "#e6b978", effect: "uniform" as const },
  hazeStrength: { type: "number" as const, default: 0.6, min: 0, max: 2, step: 0.01, effect: "uniform" as const },
  cloudSpeed: { type: "number" as const, default: 0.03, min: 0, max: 0.3, step: 0.001, effect: "uniform" as const },
  cloudScale: { type: "number" as const, default: 1.5, min: 0.1, max: 8, step: 0.1, effect: "uniform" as const },
  cloudDensity: { type: "number" as const, default: 0.65, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  cloudSoftness: { type: "number" as const, default: 0.35, min: 0.01, max: 1, step: 0.01, effect: "uniform" as const },
  cloudBrightness: { type: "number" as const, default: 1, min: 0.3, max: 1.5, step: 0.01, effect: "uniform" as const },
  cloudHeight: { type: "number" as const, default: 0.1, min: -1, max: 0.8, step: 0.01, effect: "uniform" as const },
  cloudColor: { type: "color" as const, default: "#fff8e6", effect: "uniform" as const },
  cloudShadowColor: { type: "color" as const, default: "#a08c6e", effect: "uniform" as const },
  starDensity: { type: "number" as const, default: 50, min: 20, max: 80, step: 1, effect: "uniform" as const },
  starBrightness: { type: "number" as const, default: 1, min: 0, max: 3, step: 0.05, effect: "uniform" as const },
  starSize: { type: "number" as const, default: 1, min: 0.1, max: 3, step: 0.1, effect: "uniform" as const },
  nightBlend: { type: "number" as const, default: 0, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  autoNight: { type: "boolean" as const, default: true, effect: "uniform" as const },
};

const sphericalCloudNoiseShader = `
float cloudHash3(vec3 point) {
  return fract(sin(dot(point, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

float cloudNoise3(vec3 point) {
  vec3 cell = floor(point);
  vec3 local = fract(point);
  local = local * local * (3.0 - 2.0 * local);
  float c000 = cloudHash3(cell);
  float c100 = cloudHash3(cell + vec3(1.0, 0.0, 0.0));
  float c010 = cloudHash3(cell + vec3(0.0, 1.0, 0.0));
  float c110 = cloudHash3(cell + vec3(1.0, 1.0, 0.0));
  float c001 = cloudHash3(cell + vec3(0.0, 0.0, 1.0));
  float c101 = cloudHash3(cell + vec3(1.0, 0.0, 1.0));
  float c011 = cloudHash3(cell + vec3(0.0, 1.0, 1.0));
  float c111 = cloudHash3(cell + vec3(1.0, 1.0, 1.0));
  float z0 = mix(mix(c000, c100, local.x), mix(c010, c110, local.x), local.y);
  float z1 = mix(mix(c001, c101, local.x), mix(c011, c111, local.x), local.y);
  return mix(z0, z1, local.z);
}

float cloudFbm3(vec3 point) {
  float value = 0.0;
  float amplitude = 0.5;
  float normalization = 0.0;
  for (int octave = 0; octave < 5; octave++) {
    value += cloudNoise3(point) * amplitude;
    normalization += amplitude;
    point = vec3(
      point.x * 0.8 - point.y * 0.6,
      point.x * 0.6 + point.y * 0.8,
      point.z
    ) * 2.03 + vec3(5.2, 1.3, 2.4);
    amplitude *= 0.5;
  }
  return value / normalization;
}

float sphericalCloudField(
  vec3 direction,
  float scale,
  float density,
  float softness,
  float height,
  float time,
  float speed
) {
  vec3 point = direction * (scale * 4.0);
  vec3 drift = vec3(time * speed, -time * speed * 0.37, time * speed * 0.21);
  float broad = cloudFbm3(point + drift);
  float detail = cloudFbm3(point * 2.0 + vec3(7.7, 3.2, 9.1) + drift * 1.6);
  float field = clamp(0.5 + (mix(broad, detail, 0.32) - 0.5) * 2.8, 0.0, 1.0);
  float coverage = smoothstep(density, density + max(softness, 0.001), field);
  return coverage * smoothstep(height - 0.25, height + 0.25, direction.y);
}
`;

export interface SphericalCloudParams {
  cloudScale: number;
  cloudDensity: number;
  cloudSoftness: number;
  cloudHeight: number;
  cloudSpeed: number;
}

function hashCloudPoint(x: number, y: number, z: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function noiseCloudPoint(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const mix = (a: number, b: number, t: number) => a * (1 - t) + b * t;
  const c000 = hashCloudPoint(ix, iy, iz);
  const c100 = hashCloudPoint(ix + 1, iy, iz);
  const c010 = hashCloudPoint(ix, iy + 1, iz);
  const c110 = hashCloudPoint(ix + 1, iy + 1, iz);
  const c001 = hashCloudPoint(ix, iy, iz + 1);
  const c101 = hashCloudPoint(ix + 1, iy, iz + 1);
  const c011 = hashCloudPoint(ix, iy + 1, iz + 1);
  const c111 = hashCloudPoint(ix + 1, iy + 1, iz + 1);
  const z0 = mix(mix(c000, c100, ux), mix(c010, c110, ux), uy);
  const z1 = mix(mix(c001, c101, ux), mix(c011, c111, ux), uy);
  return mix(z0, z1, uz);
}

function fbmCloudPoint(x: number, y: number, z: number): number {
  let value = 0;
  let amplitude = 0.5;
  let normalization = 0;
  let pointX = x;
  let pointY = y;
  let pointZ = z;
  for (let octave = 0; octave < 5; octave += 1) {
    value += noiseCloudPoint(pointX, pointY, pointZ) * amplitude;
    normalization += amplitude;
    const nextX = (pointX * 0.8 - pointY * 0.6) * 2.03 + 5.2;
    const nextY = (pointX * 0.6 + pointY * 0.8) * 2.03 + 1.3;
    pointZ = pointZ * 2.03 + 2.4;
    pointX = nextX;
    pointY = nextY;
    amplitude *= 0.5;
  }
  return value / normalization;
}

function smoothStep(edge0: number, edge1: number, value: number): number {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function sampleSphericalCloudField(
  direction: Readonly<{ x: number; y: number; z: number }>,
  params: SphericalCloudParams,
  time: number,
): number {
  const magnitude = Math.hypot(direction.x, direction.y, direction.z);
  const x = direction.x / magnitude;
  const y = direction.y / magnitude;
  const z = direction.z / magnitude;
  const pointX = x * params.cloudScale * 4 + time * params.cloudSpeed;
  const pointY = y * params.cloudScale * 4 - time * params.cloudSpeed * 0.37;
  const pointZ = z * params.cloudScale * 4 + time * params.cloudSpeed * 0.21;
  const broad = fbmCloudPoint(pointX, pointY, pointZ);
  const detail = fbmCloudPoint(
    pointX * 2 + 7.7 + time * params.cloudSpeed * 1.6,
    pointY * 2 + 3.2 - time * params.cloudSpeed * 1.6 * 0.37,
    pointZ * 2 + 9.1 + time * params.cloudSpeed * 1.6 * 0.21,
  );
  const field = THREE.MathUtils.clamp(0.5 + (THREE.MathUtils.lerp(broad, detail, 0.32) - 0.5) * 2.8, 0, 1);
  const coverage = smoothStep(
    params.cloudDensity,
    params.cloudDensity + Math.max(params.cloudSoftness, 0.001),
    field,
  );
  return coverage * smoothStep(params.cloudHeight - 0.25, params.cloudHeight + 0.25, y);
}

const temperateVertexShader = `
varying vec3 vSkyDirection;
void main() {
  vSkyDirection = normalize(position);
  vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = clipPosition.xyww;
}
`;

const temperateFragmentShader = `
uniform float u_time;
uniform vec3 u_topColor;
uniform vec3 u_bottomColor;
uniform float u_cloudSpeed;
uniform float u_cloudScale;
uniform float u_cloudDensity;
uniform float u_cloudSoftness;
uniform float u_cloudBrightness;
uniform float u_horizonFade;
uniform float u_horizonOffset;
uniform float u_cloudHeight;
varying vec3 vSkyDirection;
${sphericalCloudNoiseShader}

void main() {
  vec3 direction = normalize(vSkyDirection);
  float gradient = clamp(direction.y + u_horizonOffset, 0.0, 1.0);
  vec3 sky = mix(u_bottomColor, u_topColor, gradient);
  float horizonGlow = exp(-abs(direction.y + u_horizonOffset) / max(u_horizonFade, 0.001));
  sky = mix(sky, u_bottomColor, horizonGlow * 0.08);

  float clouds = sphericalCloudField(
    direction,
    u_cloudScale,
    u_cloudDensity,
    u_cloudSoftness,
    u_cloudHeight,
    u_time,
    u_cloudSpeed
  );

  vec3 cloudColor = vec3(u_cloudBrightness);
  vec3 outputColor = mix(sky, cloudColor, clouds * 0.8);
  gl_FragColor = vec4(outputColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const desertVertexShader = `
varying vec3 vSkyDirection;
void main() {
  vSkyDirection = normalize(position);
  vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = clipPosition.xyww;
}
`;

const desertFragmentShader = `
uniform float u_time;
uniform vec3 u_sunDir;
uniform vec3 u_sunColor;
uniform float u_sunIntensity;
uniform float u_sunSize;
uniform float u_sunBloom;
uniform vec3 u_zenithColor;
uniform vec3 u_horizonColor;
uniform vec3 u_groundColor;
uniform float u_horizonSharpness;
uniform float u_horizonOffset;
uniform vec3 u_hazeColor;
uniform float u_hazeStrength;
uniform float u_cloudSpeed;
uniform float u_cloudScale;
uniform float u_cloudDensity;
uniform float u_cloudSoftness;
uniform float u_cloudBrightness;
uniform float u_cloudHeight;
uniform vec3 u_cloudColor;
uniform vec3 u_cloudShadowColor;
uniform float u_starDensity;
uniform float u_starBrightness;
uniform float u_starSize;
uniform float u_nightBlend;
varying vec3 vSkyDirection;

float skyHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float skyHash3(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

${sphericalCloudNoiseShader}

float skyStars(vec3 direction) {
  vec2 uv = vec2(atan(direction.z, direction.x), asin(clamp(direction.y, -1.0, 1.0)));
  uv *= u_starDensity;
  vec2 cell = floor(uv);
  vec2 local = fract(uv);
  float result = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 neighbor = vec2(float(x), float(y));
      vec2 point = cell + neighbor;
      vec2 center = vec2(skyHash(point), skyHash(point + vec2(13.7, 57.3)));
      float distanceToStar = length(local - neighbor - center);
      float brightness = pow(skyHash(point + vec2(99.1, 7.3)), 3.0);
      float radius = u_starSize * (0.5 + brightness * 0.5) * 0.03;
      result += brightness * (1.0 - smoothstep(radius * 0.3, radius, distanceToStar));
    }
  }
  return result * (0.8 + 0.2 * sin(u_time * 1.5 + skyHash3(direction * 10.0) * 40.0))
    * u_starBrightness;
}

vec3 skySunDisc(vec3 direction) {
  float angle = acos(clamp(dot(direction, normalize(u_sunDir)), -1.0, 1.0));
  float disc = 1.0 - smoothstep(u_sunSize * 0.7, u_sunSize, angle);
  float bloom1 = exp(-angle * 8.0 / max(u_sunBloom, 0.001)) * 0.6;
  float bloom2 = exp(-angle * 20.0 / max(u_sunBloom, 0.001)) * 0.3;
  float bloom3 = exp(-angle * 2.0 / max(u_sunBloom * 3.0, 0.001)) * 0.15;
  float total = clamp(disc + bloom1 + bloom2 + bloom3, 0.0, 1.0);
  vec3 color = mix(u_sunColor * 1.2, vec3(1.0), disc);
  return color * total * u_sunIntensity;
}

void main() {
  vec3 direction = normalize(vSkyDirection);
  float height = direction.y;
  float up = clamp(height + u_horizonOffset, 0.0, 1.0);
  float down = clamp(-height + u_horizonOffset, 0.0, 1.0);
  vec3 daySky = mix(u_horizonColor, u_zenithColor, pow(up, u_horizonSharpness));
  daySky = mix(daySky, u_groundColor, pow(down * 1.5, 0.7));

  float sunAlignment = max(0.0, dot(direction, normalize(u_sunDir)));
  float haze = u_hazeStrength * pow(sunAlignment, 6.0)
    * exp(-abs(height) * 4.0) * sunAlignment * 0.7;
  daySky = mix(daySky, u_hazeColor, haze);

  float clouds = sphericalCloudField(
    direction,
    u_cloudScale,
    u_cloudDensity,
    u_cloudSoftness,
    u_cloudHeight,
    u_time,
    u_cloudSpeed
  );
  float cloudLight = 0.6 + 0.4 * dot(direction, normalize(u_sunDir));
  vec3 cloudColor = mix(u_cloudShadowColor, u_cloudColor * u_cloudBrightness, cloudLight);
  cloudColor = mix(cloudColor, cloudColor * 0.35, u_nightBlend);
  daySky = mix(daySky, cloudColor, clouds * 0.85);

  vec3 nightSky = mix(vec3(0.012, 0.02, 0.06), vec3(0.035, 0.045, 0.09), down);
  vec3 outputColor = mix(daySky, nightSky, u_nightBlend);
  float starVisibility = smoothstep(-0.05, 0.1, height) * u_nightBlend;
  starVisibility *= 1.0 - clouds * 0.95;
  outputColor += vec3(0.9, 0.92, 1.0) * skyStars(direction) * starVisibility;

  float sunVisibility = smoothstep(-0.1, 0.05, u_sunDir.y);
  outputColor += skySunDisc(direction) * sunVisibility;
  gl_FragColor = vec4(outputColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function createDome(material: THREE.ShaderMaterial, name: string, radius: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), material);
  mesh.name = name;
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  mesh.userData.stageBackground = true;
  return mesh;
}

function setUniformColors<P extends object>(
  uniforms: Record<string, { value: unknown }>,
  params: P,
  colorKeys: Array<keyof P>,
): void {
  for (const key of colorKeys) {
    const value = params[key];
    if (typeof value !== "string") continue;
    const uniform = uniforms[`u_${String(key)}`];
    if (uniform?.value instanceof THREE.Color) uniform.value.set(value);
  }
}

function setUniformNumbers<P extends object>(
  uniforms: Record<string, { value: unknown }>,
  params: P,
  numberKeys: Array<keyof P>,
): void {
  for (const key of numberKeys) {
    const value = params[key];
    if (typeof value !== "number") continue;
    const uniform = uniforms[`u_${String(key)}`];
    if (uniform) uniform.value = value;
  }
}

function createTemperateUniforms(params: TemperateSkyParams): Record<string, { value: unknown }> {
  return {
    u_time: { value: 0 },
    u_topColor: { value: new THREE.Color(params.topColor) },
    u_bottomColor: { value: new THREE.Color(params.bottomColor) },
    u_cloudSpeed: { value: params.cloudSpeed },
    u_cloudScale: { value: params.cloudScale },
    u_cloudDensity: { value: params.cloudDensity },
    u_cloudSoftness: { value: params.cloudSoftness },
    u_cloudBrightness: { value: params.cloudBrightness },
    u_horizonFade: { value: params.horizonFade },
    u_horizonOffset: { value: params.horizonOffset },
    u_cloudHeight: { value: params.cloudHeight },
  };
}

function applyTemperateParams(
  uniforms: Record<string, { value: unknown }>,
  params: Partial<TemperateSkyParams>,
): void {
  setUniformColors(uniforms, params, ["topColor", "bottomColor"]);
  setUniformNumbers(uniforms, params, [
    "cloudSpeed",
    "cloudScale",
    "cloudDensity",
    "cloudSoftness",
    "cloudBrightness",
    "horizonFade",
    "horizonOffset",
    "cloudHeight",
  ]);
}

export const skyTemperate = defineGenerator<TemperateSkyParams, TemperateSkyParams>({
  id: "sky-temperate",
  apiVersion: 1,
  title: "Temperate sky",
  version: "0.1.0",
  role: "generator",
  schema: temperateSchema,
  presets: [
    {
      id: "overcast",
      title: "Overcast",
      params: {
        topColor: "#5a5f64",
        bottomColor: "#a0a2a5",
        cloudSpeed: 0.04,
        cloudScale: 3.5,
        cloudDensity: 0.1,
        cloudSoftness: 0.8,
        cloudBrightness: 0.85,
        horizonFade: 0.2,
        cloudHeight: -1,
      },
    },
    {
      id: "sunset",
      title: "Sunset",
      params: {
        topColor: "#0f0a3c",
        bottomColor: "#ff5a1e",
        cloudSpeed: 0.03,
        cloudScale: 1.8,
        cloudDensity: 0.3,
        cloudSoftness: 0.3,
        cloudBrightness: 0.95,
        horizonFade: 0.12,
        cloudHeight: -0.1,
      },
    },
  ],
  generate(params) {
    return { ...params };
  },
  create(data, _ctx, initialParams): GeneratorInstance<TemperateSkyParams> {
    const uniforms = createTemperateUniforms(initialParams);
    const material = new THREE.ShaderMaterial({
      vertexShader: temperateVertexShader,
      fragmentShader: temperateFragmentShader,
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: true,
    });
    const mesh = createDome(material, "Sky", 12000);
    applyTemperateParams(uniforms, data);
    return {
      root: mesh,
      update(_dt, ctx) {
        uniforms.u_time.value = ctx.time.t;
      },
      setParams(changed) {
        applyTemperateParams(uniforms, changed);
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
      },
    };
  },
});

export function nightBlendFromSunDirectionY(sunY: number): number {
  const t = THREE.MathUtils.clamp((sunY + 0.1) / 0.6, 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

function createDesertUniforms(params: DesertSkyParams): Record<string, { value: unknown }> {
  return {
    u_time: { value: 0 },
    u_sunDir: { value: new THREE.Vector3(1, 0, 0) },
    u_sunColor: { value: new THREE.Color("#fff2bf") },
    u_sunIntensity: { value: 1 },
    u_sunSize: { value: 0.03 },
    u_sunBloom: { value: 0.4 },
    u_zenithColor: { value: new THREE.Color(params.zenithColor) },
    u_horizonColor: { value: new THREE.Color(params.horizonColor) },
    u_groundColor: { value: new THREE.Color(params.groundColor) },
    u_horizonSharpness: { value: params.horizonSharpness },
    u_horizonOffset: { value: params.horizonOffset },
    u_hazeColor: { value: new THREE.Color(params.hazeColor) },
    u_hazeStrength: { value: params.hazeStrength },
    u_cloudSpeed: { value: params.cloudSpeed },
    u_cloudScale: { value: params.cloudScale },
    u_cloudDensity: { value: params.cloudDensity },
    u_cloudSoftness: { value: params.cloudSoftness },
    u_cloudBrightness: { value: params.cloudBrightness },
    u_cloudHeight: { value: params.cloudHeight },
    u_cloudColor: { value: new THREE.Color(params.cloudColor) },
    u_cloudShadowColor: { value: new THREE.Color(params.cloudShadowColor) },
    u_starDensity: { value: params.starDensity },
    u_starBrightness: { value: params.starBrightness },
    u_starSize: { value: params.starSize },
    u_nightBlend: { value: params.nightBlend },
  };
}

function applyDesertParams(
  uniforms: Record<string, { value: unknown }>,
  params: Partial<DesertSkyParams>,
): void {
  setUniformColors(uniforms, params, [
    "zenithColor",
    "horizonColor",
    "groundColor",
    "hazeColor",
    "cloudColor",
    "cloudShadowColor",
  ]);
  setUniformNumbers(uniforms, params, [
    "horizonSharpness",
    "horizonOffset",
    "hazeStrength",
    "cloudSpeed",
    "cloudScale",
    "cloudDensity",
    "cloudSoftness",
    "cloudBrightness",
    "cloudHeight",
    "starDensity",
    "starBrightness",
    "starSize",
    "nightBlend",
  ]);
}

function syncSunUniforms(
  uniforms: Record<string, { value: unknown }>,
  params: DesertSkyParams,
  sunField: SampledField<SunFieldData>,
  time: number,
): void {
  const sun = sunField.sample(0, 0, 0, time);
  const direction = uniforms.u_sunDir.value as THREE.Vector3;
  const color = uniforms.u_sunColor.value as THREE.Color;
  direction.set(sun.direction.x, sun.direction.y, sun.direction.z).normalize();
  color.copy(sun.color);
  uniforms.u_sunIntensity.value = sun.intensity;
  uniforms.u_sunSize.value = sun.params.sunSize;
  uniforms.u_sunBloom.value = sun.params.sunBloom;
  uniforms.u_nightBlend.value = params.autoNight
    ? nightBlendFromSunDirectionY(direction.y)
    : params.nightBlend;
}

export const skyDesert = defineGenerator<DesertSkyParams, DesertSkyParams>({
  id: "sky-desert",
  apiVersion: 1,
  title: "Desert sky",
  version: "0.1.0",
  role: "generator",
  checkpointStateless: true,
  schema: desertSchema,
  requires: [{ capability: "field.sun" }],
  generate(params) {
    return { ...params };
  },
  create(data, ctx: Context, initialParams): GeneratorInstance<DesertSkyParams> {
    const sunField = ctx.fields.get<SunFieldData>("field.sun");
    if (!sunField) throw new Error('Desert sky requires the "field.sun" capability');
    const uniforms = createDesertUniforms(initialParams);
    const material = new THREE.ShaderMaterial({
      vertexShader: desertVertexShader,
      fragmentShader: desertFragmentShader,
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: true,
    });
    const mesh = createDome(material, "DesertSky", 9000);
    let params = { ...initialParams };
    applyDesertParams(uniforms, data);
    syncSunUniforms(uniforms, params, sunField, ctx.time.t);
    return {
      root: mesh,
      update(_dt, updateCtx) {
        uniforms.u_time.value = updateCtx.time.t;
        syncSunUniforms(uniforms, params, sunField, updateCtx.time.t);
      },
      setParams(changed) {
        params = { ...params, ...changed };
        applyDesertParams(uniforms, changed);
        uniforms.u_nightBlend.value = params.autoNight
          ? nightBlendFromSunDirectionY((uniforms.u_sunDir.value as THREE.Vector3).y)
          : params.nightBlend;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
      },
    };
  },
});

export const skyDefinitions = [skyTemperate, skyDesert] as const;
