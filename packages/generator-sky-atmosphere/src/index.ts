import * as THREE from "three";
import {
  defineGenerator,
  schemaDefaults,
  type Context,
  type GeneratorInstance,
  type Preset,
} from "@gen-stage/contract";
import { generateSkyAtmosphereData, type SkyAtmosphereData } from "./generate";
import { skyAtmosphereFragmentShader, skyAtmosphereVertexShader } from "./shaders";

export type { SkyAtmosphereData } from "./generate";
export { generateSkyAtmosphereData } from "./generate";

export interface SkyAtmosphereParams extends Record<string, unknown> {
  seed: number;
  timeScale: number;
  nightMode: "manual" | "sun";
  nightBlend: number;
  twilightUpper: number;
  twilightLower: number;
  zenithDayColor: string;
  horizonDayColor: string;
  groundDayColor: string;
  zenithNightColor: string;
  horizonNightColor: string;
  gradientPower: number;
  horizonOffset: number;
  hazeColor: string;
  hazeStrength: number;
  hazeHeight: number;
  twilightColor: string;
  twilightStrength: number;
  sunSource: "internal" | "field";
  sunAzimuth: number;
  sunElevation: number;
  sunColor: string;
  sunIntensity: number;
  sunSize: number;
  sunBloom: number;
  sunHorizonTint: string;
  moonVisible: boolean;
  moonDirection: "opposite-sun" | "manual";
  moonAzimuth: number;
  moonElevation: number;
  moonColor: string;
  moonBrightness: number;
  moonSize: number;
  moonPhase: number;
  starDensity: number;
  starBrightness: number;
  starSize: number;
  starColor: string;
  starTwinkle: number;
  starTwinkleSpeed: number;
  starHorizonFade: number;
  cloud1Strength: number;
  cloud1Scale: number;
  cloud1Coverage: number;
  cloud1Softness: number;
  cloud1Height: number;
  cloud1Speed: number;
  cloud1Direction: number;
  cloud1Color: string;
  cloud1ShadowColor: string;
  cloud2Strength: number;
  cloud2Scale: number;
  cloud2Coverage: number;
  cloud2Softness: number;
  cloud2Height: number;
  cloud2Speed: number;
  cloud2Direction: number;
  cloud2Color: string;
  cloud2ShadowColor: string;
  windInfluence: number;
  windField: string;
}

const number = (
  defaultValue: number,
  min: number,
  max: number,
  step: number,
  label: string,
  effect: "uniform" | "regenerate" = "uniform",
) => ({ type: "number" as const, default: defaultValue, min, max, step, label, effect });
const color = (defaultValue: string, label: string) =>
  ({ type: "color" as const, default: defaultValue, label, effect: "uniform" as const });

export const skyAtmosphereSchema = {
  seed: { type: "seed" as const, default: 1, label: "Seed", effect: "regenerate" as const },
  timeScale: number(1, 0, 4, 0.01, "Time scale"),
  nightMode: { type: "enum" as const, default: "sun", options: ["manual", "sun"], label: "Night mode", effect: "uniform" as const },
  nightBlend: number(0, 0, 1, 0.01, "Manual night blend"),
  twilightUpper: number(10, -10, 45, 1, "Twilight upper elevation"),
  twilightLower: number(-12, -30, 10, 1, "Twilight lower elevation"),
  zenithDayColor: color("#1669c9", "Day zenith"),
  horizonDayColor: color("#b9dcf2", "Day horizon"),
  groundDayColor: color("#777c79", "Ground"),
  zenithNightColor: color("#020817", "Night zenith"),
  horizonNightColor: color("#102044", "Night horizon"),
  gradientPower: number(1.35, 0.25, 5, 0.05, "Gradient power"),
  horizonOffset: number(0, -0.5, 0.5, 0.01, "Horizon offset"),
  hazeColor: color("#f2d4a6", "Haze color"),
  hazeStrength: number(0.55, 0, 2, 0.01, "Haze strength"),
  hazeHeight: number(0.16, 0.02, 1, 0.01, "Haze height"),
  twilightColor: color("#e97861", "Twilight color"),
  twilightStrength: number(0.75, 0, 2, 0.01, "Twilight strength"),
  sunSource: { type: "enum" as const, default: "field", options: ["internal", "field"], label: "Sun source", effect: "uniform" as const },
  sunAzimuth: number(35, -180, 180, 1, "Internal sun azimuth"),
  sunElevation: number(35, -90, 90, 1, "Internal sun elevation"),
  sunColor: color("#fff0c2", "Sun color multiplier"),
  sunIntensity: number(1, 0, 5, 0.01, "Sun intensity multiplier"),
  sunSize: number(0.03, 0.002, 0.1, 0.001, "Sun size"),
  sunBloom: number(0.5, 0, 2, 0.01, "Sun bloom"),
  sunHorizonTint: color("#f5a66b", "Sun horizon tint"),
  moonVisible: { type: "boolean" as const, default: true, label: "Moon visible", effect: "uniform" as const },
  moonDirection: { type: "enum" as const, default: "opposite-sun", options: ["opposite-sun", "manual"], label: "Moon direction", effect: "uniform" as const },
  moonAzimuth: number(-135, -180, 180, 1, "Moon azimuth"),
  moonElevation: number(38, -90, 90, 1, "Moon elevation"),
  moonColor: color("#dbe9ff", "Moon color"),
  moonBrightness: number(1.2, 0, 3, 0.01, "Moon brightness"),
  moonSize: number(0.035, 0.002, 0.12, 0.001, "Moon size"),
  moonPhase: number(0.75, 0, 1, 0.01, "Moon phase"),
  starDensity: number(48, 10, 100, 1, "Star density"),
  starBrightness: number(1.1, 0, 4, 0.05, "Star brightness"),
  starSize: number(1.2, 0.05, 3, 0.05, "Star size"),
  starColor: color("#dce9ff", "Star color"),
  starTwinkle: number(0.45, 0, 1, 0.01, "Star twinkle"),
  starTwinkleSpeed: number(1, 0, 5, 0.05, "Twinkle speed"),
  starHorizonFade: number(0.08, 0, 0.5, 0.01, "Star horizon fade"),
  cloud1Strength: number(0.3, 0, 1, 0.01, "Cloud 1 strength"),
  cloud1Scale: number(1.7, 0.1, 8, 0.1, "Cloud 1 scale"),
  cloud1Coverage: number(0.48, 0, 1, 0.01, "Cloud 1 coverage"),
  cloud1Softness: number(0.18, 0.01, 1, 0.01, "Cloud 1 softness"),
  cloud1Height: number(-0.1, -1, 1, 0.01, "Cloud 1 height"),
  cloud1Speed: number(0.035, 0, 1, 0.001, "Cloud 1 speed"),
  cloud1Direction: number(30, 0, 360, 1, "Cloud 1 direction"),
  cloud1Color: color("#ffffff", "Cloud 1 light color"),
  cloud1ShadowColor: color("#657b98", "Cloud 1 shadow color"),
  cloud2Strength: number(0.18, 0, 1, 0.01, "Cloud 2 strength"),
  cloud2Scale: number(4.2, 0.1, 8, 0.1, "Cloud 2 scale"),
  cloud2Coverage: number(0.62, 0, 1, 0.01, "Cloud 2 coverage"),
  cloud2Softness: number(0.28, 0.01, 1, 0.01, "Cloud 2 softness"),
  cloud2Height: number(0.12, -1, 1, 0.01, "Cloud 2 height"),
  cloud2Speed: number(0.055, 0, 1, 0.001, "Cloud 2 speed"),
  cloud2Direction: number(55, 0, 360, 1, "Cloud 2 direction"),
  cloud2Color: color("#eef5ff", "Cloud 2 light color"),
  cloud2ShadowColor: color("#455973", "Cloud 2 shadow color"),
  windInfluence: number(0.45, 0, 1, 0.01, "Wind influence"),
  windField: { type: "enum" as const, label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" as const },
};

const defaults = schemaDefaults<SkyAtmosphereParams>(skyAtmosphereSchema);

const clearDay = {
  ...defaults,
  timeScale: 1,
  nightMode: "sun" as const,
  sunSource: "internal" as const,
  sunElevation: 48,
  cloud1Strength: 0.24,
  cloud1Coverage: 0.55,
  cloud2Strength: 0.1,
  hazeStrength: 0.35,
};
const dramaticSunset = {
  ...defaults,
  zenithDayColor: "#312f76",
  horizonDayColor: "#f49b66",
  horizonNightColor: "#241838",
  hazeColor: "#ffb16c",
  hazeStrength: 1.25,
  twilightColor: "#ef5d64",
  twilightStrength: 1.35,
  sunElevation: 5,
  sunColor: "#ffd18a",
  sunIntensity: 1.55,
  sunBloom: 1.15,
  cloud1Strength: 0.45,
  cloud1Coverage: 0.42,
  cloud1Color: "#f8c29a",
  cloud1ShadowColor: "#65465f",
  cloud2Strength: 0.24,
  cloud2Color: "#da8190",
};
const clearNight = {
  ...defaults,
  nightMode: "manual" as const,
  nightBlend: 1,
  sunSource: "internal" as const,
  sunElevation: -38,
  sunIntensity: 0,
  hazeStrength: 0.08,
  starDensity: 78,
  starBrightness: 2.1,
  starSize: 1.45,
  starTwinkle: 0.6,
  moonVisible: true,
  moonDirection: "manual" as const,
  moonElevation: 42,
  moonBrightness: 1.8,
  cloud1Strength: 0.04,
  cloud2Strength: 0,
};
const overcastWeather = {
  ...defaults,
  zenithDayColor: "#5f7287",
  horizonDayColor: "#99a3a8",
  groundDayColor: "#62696c",
  hazeColor: "#bdc5c7",
  hazeStrength: 0.22,
  sunElevation: 32,
  sunIntensity: 0.25,
  sunBloom: 0.2,
  cloud1Strength: 0.9,
  cloud1Scale: 2.8,
  cloud1Coverage: 0.12,
  cloud1Softness: 0.72,
  cloud1Height: -0.8,
  cloud1Color: "#d7dcde",
  cloud1ShadowColor: "#68727b",
  cloud2Strength: 0.68,
  cloud2Coverage: 0.2,
  cloud2Softness: 0.6,
  cloud2Height: -0.4,
  cloud2Color: "#b8c2c8",
};

export const skyAtmospherePresets = [
  { id: "clear-day", title: "Clear day", params: clearDay },
  { id: "dramatic-sunset", title: "Dramatic sunset", params: dramaticSunset },
  { id: "clear-night", title: "Clear night", params: clearNight },
  { id: "overcast-weather", title: "Overcast weather", params: overcastWeather },
] satisfies Preset<SkyAtmosphereParams>[];

interface SunSample {
  direction: { x: number; y: number; z: number };
  color: THREE.Color | string | number;
  intensity: number;
  params?: { sunSize?: number; sunBloom?: number };
}

interface WindSample {
  x: number;
  y: number;
  z: number;
}

type Uniforms = Record<string, { value: unknown }>;

export function internalSunDirection(azimuthDegrees: number, elevationDegrees: number): THREE.Vector3 {
  const azimuth = finite(azimuthDegrees, 35) * Math.PI / 180;
  const elevation = THREE.MathUtils.clamp(finite(elevationDegrees, 35), -90, 90) * Math.PI / 180;
  return new THREE.Vector3(
    Math.cos(elevation) * Math.cos(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.sin(azimuth),
  ).normalize();
}

export function nightBlendFromSunElevation(elevation: number, upper: number, lower: number): number {
  const values = [finite(lower, -12), finite(upper, 10)].sort((a, b) => a - b);
  if (values[1] - values[0] < 0.000001) return elevation >= values[1] ? 0 : 1;
  const t = THREE.MathUtils.clamp((finite(elevation, 0) - values[0]) / (values[1] - values[0]), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

function finite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function safeVector(
  value: { x?: unknown; y?: unknown; z?: unknown } | undefined,
  fallback: THREE.Vector3,
  target: THREE.Vector3,
): boolean {
  if (!value || ![value.x, value.y, value.z].every((component) =>
    typeof component === "number" && Number.isFinite(component))) {
    target.copy(fallback);
    return false;
  }
  target.set(value.x as number, value.y as number, value.z as number);
  if (target.lengthSq() < 1e-12) {
    target.copy(fallback);
    return false;
  }
  target.normalize();
  return true;
}

function windDirection(value: WindSample | undefined, fallbackAngle: number, target: THREE.Vector3): void {
  const fallback = new THREE.Vector3(Math.cos(fallbackAngle), 0, Math.sin(fallbackAngle)).normalize();
  if (!value) {
    target.copy(fallback);
    return;
  }
  const horizontal = { x: value.x, y: 0, z: value.z };
  safeVector(horizontal, fallback, target);
}

function createUniforms(params: SkyAtmosphereParams, data: SkyAtmosphereData): Uniforms {
  const uniforms: Uniforms = { u_time: { value: 0 } };
  const colorKeys = Object.entries(params)
    .filter(([key, value]) => key !== "seed" && typeof value === "string" && skyAtmosphereSchema[key as keyof typeof skyAtmosphereSchema]?.type === "color")
    .map(([key]) => key);
  for (const key of colorKeys) uniforms[`u_${key}`] = { value: new THREE.Color(params[key as keyof SkyAtmosphereParams] as string) };
  for (const key of [
    "hazeStrength", "hazeHeight", "twilightStrength", "gradientPower", "horizonOffset",
    "sunIntensity", "sunSize", "sunBloom", "moonBrightness", "moonSize", "moonPhase",
    "starDensity", "starBrightness", "starSize", "starTwinkle", "starTwinkleSpeed",
    "starHorizonFade", "cloud1Strength", "cloud1Scale", "cloud1Coverage", "cloud1Softness",
    "cloud1Height", "cloud1Speed", "cloud2Strength", "cloud2Scale", "cloud2Coverage",
    "cloud2Softness", "cloud2Height", "cloud2Speed",
  ] as const) {
    uniforms[`u_${key}`] = { value: params[key] };
  }
  uniforms.u_nightBlend = { value: params.nightBlend };
  uniforms.u_moonVisible = { value: params.moonVisible ? 1 : 0 };
  uniforms.u_sunDir = { value: internalSunDirection(params.sunAzimuth, params.sunElevation) };
  uniforms.u_sunColor = { value: new THREE.Color(params.sunColor) };
  uniforms.u_moonDir = { value: new THREE.Vector3(0, 1, 0) };
  uniforms.u_cloud1Direction = { value: new THREE.Vector3() };
  uniforms.u_cloud2Direction = { value: new THREE.Vector3() };
  uniforms.u_cloud1Offset = { value: new THREE.Vector3(...data.cloud1Offset) };
  uniforms.u_cloud2Offset = { value: new THREE.Vector3(...data.cloud2Offset) };
  uniforms.u_starSeed = { value: data.starSeed };
  uniforms.uSunFromField = { value: false };
  uniforms.uWindFromField = { value: false };
  return uniforms;
}

function applyParams(uniforms: Uniforms, changed: Partial<SkyAtmosphereParams>): void {
  for (const [key, value] of Object.entries(changed)) {
    if (key === "seed" || key === "sunAzimuth" || key === "sunElevation" || key === "sunSource"
      || key === "nightMode" || key === "twilightUpper" || key === "twilightLower"
      || key === "moonDirection" || key === "moonAzimuth" || key === "moonElevation"
      || key === "cloud1Direction" || key === "cloud2Direction" || key === "windInfluence"
      || key === "timeScale") continue;
    const uniform = uniforms[`u_${key}`];
    if (!uniform) continue;
    if (typeof value === "string" && uniform.value instanceof THREE.Color) uniform.value.set(value);
    else if (typeof value === "number" && Number.isFinite(value)) uniform.value = value;
    else if (typeof value === "boolean") uniform.value = value ? 1 : 0;
  }
}

function sampleFields(
  uniforms: Uniforms,
  params: SkyAtmosphereParams,
  ctx: Context,
  data: SkyAtmosphereData,
): void {
  const internalSun = internalSunDirection(params.sunAzimuth, params.sunElevation);
  const sunDirection = uniforms.u_sunDir.value as THREE.Vector3;
  const sunColor = uniforms.u_sunColor.value as THREE.Color;
  let fromField = false;
  if (params.sunSource === "field") {
    const field = ctx.fields.get<SunSample>("field.sun");
    if (field) {
      const sample = field.sample(0, 0, 0, finite(ctx.time.t, 0));
      fromField = safeVector(sample?.direction, internalSun, sunDirection);
      if (fromField) {
        const fieldColor = new THREE.Color(sample.color as THREE.ColorRepresentation);
        sunColor.set(params.sunColor).multiply(fieldColor);
        uniforms.u_sunIntensity.value = THREE.MathUtils.clamp(
          finite(params.sunIntensity, 1) * finite(sample.intensity, 1),
          0, 5,
        );
        uniforms.u_sunSize.value = THREE.MathUtils.clamp(
          finite(params.sunSize, 0.03) * finite(sample.params?.sunSize, 0.03) / 0.03,
          0.002, 0.12,
        );
        uniforms.u_sunBloom.value = THREE.MathUtils.clamp(
          finite(params.sunBloom, 0.5) * finite(sample.params?.sunBloom, 0.4) / 0.4,
          0, 2,
        );
      }
    }
  }
  if (!fromField) {
    sunDirection.copy(internalSun);
    sunColor.set(params.sunColor);
    uniforms.u_sunIntensity.value = THREE.MathUtils.clamp(finite(params.sunIntensity, 1), 0, 5);
    uniforms.u_sunSize.value = THREE.MathUtils.clamp(finite(params.sunSize, 0.03), 0.002, 0.12);
    uniforms.u_sunBloom.value = THREE.MathUtils.clamp(finite(params.sunBloom, 0.5), 0, 2);
  }
  uniforms.uSunFromField.value = fromField;

  const moonDirection = uniforms.u_moonDir.value as THREE.Vector3;
  if (params.moonDirection === "opposite-sun") moonDirection.copy(sunDirection).multiplyScalar(-1);
  else moonDirection.copy(internalSunDirection(params.moonAzimuth, params.moonElevation));

  const elevation = Math.asin(THREE.MathUtils.clamp(sunDirection.y, -1, 1)) * 180 / Math.PI;
  uniforms.u_nightBlend.value = params.nightMode === "manual"
    ? THREE.MathUtils.clamp(finite(params.nightBlend, 0), 0, 1)
    : nightBlendFromSunElevation(elevation, params.twilightUpper, params.twilightLower);

  const windField = ctx.fields.get<WindSample>(params.windField);
  const wind = windField?.sample(0, 0, 0, finite(ctx.time.t, 0));
  const influence = THREE.MathUtils.clamp(finite(params.windInfluence, 0), 0, 1);
  const cloud1 = uniforms.u_cloud1Direction.value as THREE.Vector3;
  const cloud2 = uniforms.u_cloud2Direction.value as THREE.Vector3;
  const base1 = new THREE.Vector3(
    Math.cos(finite(params.cloud1Direction, 0) * Math.PI / 180),
    0,
    Math.sin(finite(params.cloud1Direction, 0) * Math.PI / 180),
  );
  const base2 = new THREE.Vector3(
    Math.cos(finite(params.cloud2Direction, 0) * Math.PI / 180),
    0,
    Math.sin(finite(params.cloud2Direction, 0) * Math.PI / 180),
  );
  const sampledWind = new THREE.Vector3();
  windDirection(wind, params.cloud1Direction * Math.PI / 180, sampledWind);
  const hasWind = !!wind && sampledWind.lengthSq() > 1e-12;
  uniforms.uWindFromField.value = hasWind;
  cloud1.copy(base1).lerp(sampledWind, hasWind ? influence : 0).normalize();
  cloud2.copy(base2).lerp(sampledWind, hasWind ? influence : 0).normalize();
  uniforms.u_time.value = finite(ctx.time.t, 0) * THREE.MathUtils.clamp(finite(params.timeScale, 1), 0, 4);
  uniforms.u_starSeed.value = finite(data.starSeed, 1);
}

export const skyAtmosphere = defineGenerator<SkyAtmosphereParams, SkyAtmosphereData>({
  id: "sky-atmosphere",
  apiVersion: 1,
  title: "Versatile sky and atmosphere",
  version: "0.1.0",
  role: "generator",
  checkpointStateless: true,
  schema: skyAtmosphereSchema,
  presets: skyAtmospherePresets,
  requires: [
    { capability: "field.sun", optional: true },
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
  ],
  generate(_params, resolvedSeed, services) {
    return generateSkyAtmosphereData(resolvedSeed, services);
  },
  create(data, ctx, initialParams) {
    const uniforms = createUniforms(initialParams, data);
    const material = new THREE.ShaderMaterial({
      vertexShader: skyAtmosphereVertexShader,
      fragmentShader: skyAtmosphereFragmentShader,
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      toneMapped: true,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(12000, 40, 24), material);
    mesh.name = "AtmosphereSky";
    mesh.renderOrder = -1000;
    mesh.frustumCulled = false;
    mesh.userData.stageBackground = true;
    let params = { ...initialParams };
    let disposed = false;
    sampleFields(uniforms, params, ctx, data);
    return {
      root: mesh,
      update(_dt, updateCtx) {
        sampleFields(uniforms, params, updateCtx, data);
      },
      setParams(changed) {
        params = { ...params, ...changed };
        applyParams(uniforms, changed);
        sampleFields(uniforms, params, ctx, data);
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        mesh.geometry.dispose();
        material.dispose();
      },
    } satisfies GeneratorInstance<SkyAtmosphereParams>;
  },
});
