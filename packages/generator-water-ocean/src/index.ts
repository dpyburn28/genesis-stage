import * as THREE from "three";
import { defineGenerator, type Context } from "@gen-stage/contract";
import { generateWaterWaves, type WaterOceanParams, type WaterWaves } from "./generate";

export type { WaterOceanParams, WaterWaves } from "./generate";

const HEIGHT_GRID = 65;
const fallbackSun = new THREE.Vector3(0.45, 0.8, 0.35).normalize();

interface WindSample { x: number; y: number; z: number }
interface SunSample {
  direction: { x: number; y: number; z: number };
  color: { r: number; g: number; b: number };
  intensity: number;
}

/** A finite, seeded ocean surface with optional terrain, wind and sun input. */
export const waterOcean = defineGenerator<WaterOceanParams, WaterWaves>({
  id: "water-ocean",
  apiVersion: 1,
  title: "Water and ocean",
  version: "0.1.0",
  role: "generator",
  checkpointStateless: true,
  requires: [
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
    { capability: "field.sun", optional: true },
    { capability: "field.height", optional: true },
  ],
  schema: {
    seed: { type: "seed", default: 42, effect: "regenerate", automatable: false },
    size: { type: "number", default: 1000, min: 200, max: 3000, step: 10, effect: "uniform" },
    resolution: { type: "integer", default: 128, min: 32, max: 256, effect: "rebuild", automatable: false },
    waterLevel: { type: "number", default: 10, min: -100, max: 1000, step: 1, effect: "uniform" },
    waveHeight: { type: "number", default: 5, min: 0, max: 30, step: 0.5, effect: "uniform" },
    waveLength: { type: "number", default: 100, min: 20, max: 400, step: 5, effect: "uniform" },
    waveSpeed: { type: "number", default: 8, min: 0, max: 30, step: 0.5, effect: "uniform" },
    waveDirection: { type: "number", default: 45, min: 0, max: 360, step: 1, unit: "deg", effect: "uniform" },
    windInfluence: { type: "number", default: 0.5, min: 0, max: 1, step: 0.01, effect: "uniform" },
    waveChoppiness: { type: "number", default: 0.65, min: 0, max: 1.5, step: 0.05, effect: "uniform" },
    waveSpread: { type: "number", default: 0.55, min: 0, max: 1, step: 0.01, effect: "uniform" },
    windSpeedResponse: { type: "number", default: 0.55, min: 0, max: 1, step: 0.01, effect: "uniform" },
    rippleStrength: { type: "number", default: 0.4, min: 0, max: 1, step: 0.01, effect: "uniform" },
    foamStrength: { type: "number", default: 0.3, min: 0, max: 1, step: 0.01, effect: "uniform" },
    shoreFoam: { type: "number", default: 0.5, min: 0, max: 1, step: 0.01, effect: "uniform" },
    shoreWidth: { type: "number", default: 12, min: 1, max: 50, step: 1, effect: "uniform" },
    waterColor: { type: "color", default: "#125b71", effect: "uniform" },
    shallowColor: { type: "color", default: "#55b4ae", effect: "uniform" },
    foamColor: { type: "color", default: "#e5f4ed", effect: "uniform" },
    reflectionColor: { type: "color", default: "#a9cddd", effect: "uniform" },
    reflectionStrength: { type: "number", default: 0.5, min: 0, max: 1, step: 0.01, effect: "uniform" },
    windField: { type: "enum", label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" },
  },
  presets: [
    { id: "water-calm", title: "Calm sea", params: {
      waveHeight: 2, waveLength: 180, waveSpeed: 4, rippleStrength: 0.25, foamStrength: 0.08,
      waveChoppiness: 0.25, waveSpread: 0.35,
    } },
    { id: "water-coastal", title: "Coastal shallows", params: {
      waveHeight: 3, waveLength: 110, waveSpeed: 6, rippleStrength: 0.4, foamStrength: 0.22,
      shoreFoam: 0.55, shoreWidth: 3, waterColor: "#176c80", shallowColor: "#6ac9ba",
      waveChoppiness: 0.55, waveSpread: 0.45,
    } },
    { id: "water-stormy", title: "Stormy ocean", params: {
      waveHeight: 16, waveLength: 125, waveSpeed: 15, rippleStrength: 0.8, foamStrength: 0.8,
      waterColor: "#203f50", shallowColor: "#497a80", reflectionColor: "#8aa9b2",
      waveChoppiness: 1.05, waveSpread: 0.8, windSpeedResponse: 0.85,
    } },
  ],
  generate: generateWaterWaves,
  create(waves, ctx, initialParams) {
    let params = { ...initialParams };
    let currentContext = ctx;
    const geometry = new THREE.PlaneGeometry(1, 1, params.resolution, params.resolution);
    geometry.rotateX(-Math.PI / 2);
    const heightData = new Float32Array(HEIGHT_GRID * HEIGHT_GRID);
    const heightTexture = new THREE.DataTexture(heightData, HEIGHT_GRID, HEIGHT_GRID, THREE.RedFormat, THREE.FloatType);
    heightTexture.minFilter = THREE.NearestFilter;
    heightTexture.magFilter = THREE.NearestFilter;
    heightTexture.needsUpdate = true;
    const uniforms = {
      uTime: { value: ctx.time.t },
      uSize: { value: params.size },
      uWaveHeight: { value: params.waveHeight },
      uWaveLength: { value: Math.max(params.waveLength, 4 * params.size / params.resolution) },
      uWaveSpeed: { value: params.waveSpeed },
      uDirection: { value: new THREE.Vector2(1, 0) },
      uWindStrength: { value: 1 },
      uWindSpeedResponse: { value: params.windSpeedResponse },
      uWaveChoppiness: { value: params.waveChoppiness },
      uWaveSpread: { value: params.waveSpread },
      uPhases: { value: new THREE.Vector3(...waves.phases) },
      uAngles: { value: new THREE.Vector2(...waves.angles) },
      uRipple: { value: params.rippleStrength },
      uFoam: { value: params.foamStrength },
      uShoreFoam: { value: params.shoreFoam },
      uShoreWidth: { value: params.shoreWidth },
      uWaterColor: { value: new THREE.Color(params.waterColor) },
      uShallowColor: { value: new THREE.Color(params.shallowColor) },
      uFoamColor: { value: new THREE.Color(params.foamColor) },
      uReflectionColor: { value: new THREE.Color(params.reflectionColor) },
      uReflectionStrength: { value: params.reflectionStrength },
      uSunDirection: { value: fallbackSun.clone() },
      uSunColor: { value: new THREE.Color(0xffffff) },
      uSunIntensity: { value: 1 },
      uHasHeight: { value: 0 },
      uHeightMap: { value: heightTexture },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        uniform float uTime, uWaveHeight, uWaveLength, uWaveSpeed;
        uniform float uWindStrength, uWindSpeedResponse, uWaveChoppiness, uWaveSpread;
        uniform vec2 uDirection, uAngles;
        uniform vec3 uPhases;
        varying vec3 vWorldPosition, vWaterNormal;
        varying float vCrest;
        vec2 rotated(vec2 v, float angle) {
          float c = cos(angle), s = sin(angle);
          return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
        }
        void main() {
          vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
          vec2 d0 = uDirection;
          float spread = mix(0.45, 1.8, uWaveSpread);
          vec2 d1 = rotated(d0, uAngles.x * spread);
          vec2 d2 = rotated(d0, uAngles.y * spread);
          vec3 k = 6.28318530718 / (uWaveLength * vec3(1.0, 1.35, 1.9));
          float windRate = mix(1.0, clamp(uWindStrength, 0.25, 1.65), uWindSpeedResponse);
          vec3 phase = vec3(dot(world.xz, d0), dot(world.xz, d1), dot(world.xz, d2)) * k
            - uTime * uWaveSpeed * windRate * k * vec3(1.0, 0.92, 0.84) + uPhases;
          vec3 weights = vec3(0.55, 0.28, 0.17);
          vec3 s = sin(phase);
          vec3 c = cos(phase);
          vec2 horizontal = (
            c.x * weights.x * d0
            + c.y * weights.y * d1
            + c.z * weights.z * d2
          ) * uWaveHeight * uWaveChoppiness;
          float vertical = dot(s, weights) * uWaveHeight;
          vec3 slopes = c * weights * k * uWaveHeight;
          vec2 gradient = slopes.x * d0 + slopes.y * d1 + slopes.z * d2;
          world.xz -= horizontal;
          world.y += vertical;
          vWorldPosition = world;
          vWaterNormal = normalize(vec3(-gradient.x, 1.0, -gradient.y));
          vCrest = dot(s, weights);
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime, uSize, uWaveHeight, uWaveSpeed, uRipple, uFoam, uShoreFoam, uShoreWidth;
        uniform float uWindStrength, uWindSpeedResponse;
        uniform float uReflectionStrength, uSunIntensity, uHasHeight;
        uniform vec2 uDirection;
        uniform vec3 uWaterColor, uShallowColor, uFoamColor, uReflectionColor;
        uniform vec3 uSunDirection, uSunColor;
        uniform sampler2D uHeightMap;
        varying vec3 vWorldPosition, vWaterNormal;
        varying float vCrest;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 cell = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
            mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0)), f.x), f.y);
        }
        float heightAt(vec2 uv) {
          vec2 p = clamp(uv, 0.0, 1.0) * 64.0;
          vec2 cell = floor(p);
          vec2 f = fract(p);
          vec2 a = (cell + 0.5) / 65.0;
          vec2 b = (min(cell + 1.0, 64.0) + 0.5) / 65.0;
          return mix(mix(texture2D(uHeightMap, a).r, texture2D(uHeightMap, vec2(b.x, a.y)).r, f.x),
            mix(texture2D(uHeightMap, vec2(a.x, b.y)).r, texture2D(uHeightMap, b).r, f.x), f.y);
        }
        void main() {
          vec2 p = vWorldPosition.xz;
          float windRate = mix(1.0, clamp(uWindStrength, 0.25, 1.65), uWindSpeedResponse);
          float drift = uTime * uWaveSpeed * windRate * 0.065;
          float warp = noise(p * 0.045 + vec2(drift * 0.1, 0.0));
          vec2 rippleDir = normalize(uDirection + vec2(0.0001));
          vec2 rippleCross = vec2(-rippleDir.y, rippleDir.x);
          float r1 = sin(dot(p, rippleDir) * 0.14 + dot(p, rippleCross) * 0.025 - drift + warp * 3.0);
          float r2 = sin(dot(p, rippleCross) * 0.19 - drift * 0.8 - warp * 2.5);
          vec3 rippleNormal = vec3(
            rippleDir.x * r1 + rippleCross.x * r2 * 0.65,
            0.0,
            rippleDir.y * r1 + rippleCross.y * r2 * 0.65
          ) * 0.11 * uRipple;
          vec3 normal = normalize(vWaterNormal + rippleNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPosition);
          float depth = vWorldPosition.y - heightAt(p / uSize + 0.5);
          float shallow = uHasHeight * (1.0 - smoothstep(0.0, uShoreWidth * 3.0, max(depth, 0.0)));
          vec3 color = mix(uWaterColor, uShallowColor, shallow * 0.85);
          float facing = max(dot(normal, viewDir), 0.0);
          float fresnel = pow(1.0 - facing, 3.0);
          color = mix(color, uReflectionColor, uReflectionStrength * (0.12 + 0.55 * fresnel));
          float diffuse = 0.75 + 0.25 * max(dot(normal, uSunDirection), 0.0);
          color *= diffuse * (0.96 + vCrest * 0.08 + uRipple * 0.04 * r1 * r2);
          float specular = pow(max(dot(reflect(-uSunDirection, normal), viewDir), 0.0), 64.0);
          color += uSunColor * specular * uSunIntensity * uReflectionStrength;
          float crest = smoothstep(0.48, 0.78, vCrest) * uFoam * smoothstep(0.0, 2.0, uWaveHeight);
          float shore = uHasHeight * smoothstep(0.0, uShoreWidth * 0.15, depth)
            * (1.0 - smoothstep(uShoreWidth * 0.35, uShoreWidth, depth)) * uShoreFoam;
          float broken = 0.45 + 0.55 * noise(p * 0.12 - uDirection * drift);
          color = mix(color, uFoamColor, clamp(max(crest * broken, shore * broken), 0.0, 1.0));
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "Water and ocean";
    mesh.frustumCulled = false;
    const baseDirection = new THREE.Vector2();
    const windDirection = new THREE.Vector2();

    function update(context: Context): void {
      currentContext = context;
      uniforms.uTime.value = context.time.t;
      mesh.scale.set(params.size, 1, params.size);
      mesh.position.y = params.waterLevel;
      const radians = THREE.MathUtils.degToRad(params.waveDirection);
      baseDirection.set(Math.cos(radians), Math.sin(radians));
      const windField = context.fields.get<WindSample>(params.windField);
      const wind = windField?.sample(0, params.waterLevel, 0, context.time.t);
      if (wind && (!Number.isFinite(wind.x) || !Number.isFinite(wind.z))) {
        throw new Error("Water wind direction must be finite");
      }
      windDirection.set(wind?.x ?? 0, wind?.z ?? 0);
      uniforms.uDirection.value.copy(baseDirection);
      const fieldDirection = windField?.metadata?.directionDegrees;
      if (typeof fieldDirection === "number" && Number.isFinite(fieldDirection)) {
        const angle = THREE.MathUtils.degToRad(fieldDirection);
        windDirection.set(Math.cos(angle), Math.sin(angle));
      }
      if (windDirection.lengthSq() > 1e-10) {
        windDirection.normalize();
        uniforms.uDirection.value.lerp(windDirection, params.windInfluence);
        if (uniforms.uDirection.value.lengthSq() < 1e-10) uniforms.uDirection.value.copy(baseDirection);
        else uniforms.uDirection.value.normalize();
      }
      const windMagnitude = wind ? Math.hypot(wind.x, wind.z) : 0;
      uniforms.uWindStrength.value = windMagnitude > 1e-8
        ? THREE.MathUtils.clamp(0.55 + Math.sqrt(windMagnitude) * 0.12, 0.25, 1.65)
        : 1;
      const sun = context.fields.get<SunSample>("field.sun")?.sample(0, params.waterLevel, 0, context.time.t);
      if (sun) {
        if (![sun.direction.x, sun.direction.y, sun.direction.z, sun.color.r, sun.color.g, sun.color.b, sun.intensity]
          .every(Number.isFinite)) {
          throw new Error("Water sun values must be finite");
        }
        uniforms.uSunDirection.value.set(sun.direction.x, sun.direction.y, sun.direction.z);
        if (uniforms.uSunDirection.value.lengthSq() > 1e-10) uniforms.uSunDirection.value.normalize();
        else uniforms.uSunDirection.value.copy(fallbackSun);
        uniforms.uSunColor.value.setRGB(sun.color.r, sun.color.g, sun.color.b);
        uniforms.uSunIntensity.value = sun.intensity;
      } else {
        uniforms.uSunDirection.value.copy(fallbackSun);
        uniforms.uSunColor.value.setRGB(1, 1, 1);
        uniforms.uSunIntensity.value = 1;
      }
      const height = context.fields.get<number>("field.height");
      uniforms.uHasHeight.value = height ? 1 : 0;
      if (height) {
        for (let z = 0; z < HEIGHT_GRID; z += 1) {
          for (let x = 0; x < HEIGHT_GRID; x += 1) {
            const wx = (x / (HEIGHT_GRID - 1) - 0.5) * params.size;
            const wz = (z / (HEIGHT_GRID - 1) - 0.5) * params.size;
            const value = height.sample(wx, 0, wz, context.time.t);
            if (!Number.isFinite(value)) throw new Error("Water terrain height must be finite");
            heightData[z * HEIGHT_GRID + x] = value;
          }
        }
        heightTexture.needsUpdate = true;
      }
    }

    try {
      update(ctx);
    } catch (error) {
      geometry.dispose();
      material.dispose();
      heightTexture.dispose();
      throw error;
    }
    return {
      root: mesh,
      update(_dt, context) { update(context); },
      setParams(changed) {
        params = { ...params, ...changed };
        uniforms.uSize.value = params.size;
        uniforms.uWaveHeight.value = params.waveHeight;
        uniforms.uWaveLength.value = Math.max(params.waveLength, 4 * params.size / params.resolution);
        uniforms.uWaveSpeed.value = params.waveSpeed;
        uniforms.uWindSpeedResponse.value = params.windSpeedResponse;
        uniforms.uWaveChoppiness.value = params.waveChoppiness;
        uniforms.uWaveSpread.value = params.waveSpread;
        uniforms.uRipple.value = params.rippleStrength;
        uniforms.uFoam.value = params.foamStrength;
        uniforms.uShoreFoam.value = params.shoreFoam;
        uniforms.uShoreWidth.value = params.shoreWidth;
        uniforms.uWaterColor.value.set(params.waterColor);
        uniforms.uShallowColor.value.set(params.shallowColor);
        uniforms.uFoamColor.value.set(params.foamColor);
        uniforms.uReflectionColor.value.set(params.reflectionColor);
        uniforms.uReflectionStrength.value = params.reflectionStrength;
        if (changed.size !== undefined || changed.waterLevel !== undefined
          || changed.waveDirection !== undefined || changed.windInfluence !== undefined
          || changed.windSpeedResponse !== undefined) {
          update(currentContext);
        }
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        heightTexture.dispose();
      },
    };
  },
});
