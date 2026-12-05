import * as THREE from "three";
import {
  defineBundle,
  defineField,
  defineGenerator,
  type Context,
  type GeneratorInstance,
} from "@gen-stage/contract";
import {
  MAX_WAVES,
  buildWaterWaves,
  resolveWaterMotion,
  waterHeightAt,
  type WaterMotion,
  type WaterOceanParams,
  type WaterWave,
  type WaterWaves,
} from "./generate";

export type { WaterOceanParams, WaterWaves, WaterWave } from "./generate";
export { MAX_WAVES, buildWaterWaves, resolveWaterMotion, waterHeightAt } from "./generate";

const HEIGHT_GRID = 129;
const fallbackSun = new THREE.Vector3(0.45, 0.8, 0.35).normalize();

interface WindSample { x: number; y: number; z: number }
interface SunSample {
  direction: { x: number; y: number; z: number };
  color: { r: number; g: number; b: number };
  intensity: number;
}

const waveShapeParamNames = new Set([
  "seed",
  "seaState",
  "waveCount",
]);

const waterSchema = {
  seed: { type: "seed" as const, default: 42, effect: "regenerate" as const, automatable: false },
  size: { type: "number" as const, default: 1000, min: 200, max: 4000, step: 10, effect: "uniform" as const },
  resolution: { type: "integer" as const, default: 128, min: 32, max: 256, effect: "rebuild" as const, automatable: false },
  waterLevel: { type: "number" as const, default: 10, min: -100, max: 1000, step: 1, effect: "uniform" as const },
  seaState: {
    type: "enum" as const,
    label: "Sea state",
    default: "moderate",
    options: ["calm", "moderate", "storm"],
    effect: "regenerate" as const,
  },
  waveCount: { type: "integer" as const, label: "Wave count", default: 24, min: 4, max: MAX_WAVES, effect: "regenerate" as const, automatable: false },
  waveHeight: { type: "number" as const, label: "Wave height", default: 8, min: 0, max: 40, step: 0.5, effect: "uniform" as const },
  waveLength: { type: "number" as const, label: "Wave length", default: 110, min: 20, max: 500, step: 5, effect: "uniform" as const },
  waveSpeed: { type: "number" as const, label: "Wave speed", default: 8, min: 0, max: 30, step: 0.5, effect: "uniform" as const },
  waveDirection: { type: "number" as const, label: "Wave direction", default: 45, min: 0, max: 360, step: 1, unit: "deg", effect: "uniform" as const },
  windInfluence: { type: "number" as const, label: "Wind influence", default: 0.5, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  waveChoppiness: { type: "number" as const, label: "Steepness", default: 0.6, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  waveSpread: { type: "number" as const, label: "Direction spread", default: 0.55, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  windSpeedResponse: { type: "number" as const, label: "Wind speed response", default: 0.55, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  rippleStrength: { type: "number" as const, label: "Ripple strength", default: 0.4, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  foamStrength: { type: "number" as const, label: "Crest foam", default: 0.3, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  shoreFoam: { type: "number" as const, label: "Shore foam", default: 0.5, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  shoreWidth: { type: "number" as const, label: "Shore width", default: 12, min: 1, max: 50, step: 1, effect: "uniform" as const },
  translucency: { type: "number" as const, label: "Shallow translucency", default: 0.75, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  shallowFade: { type: "number" as const, label: "Shallow fade", default: 8, min: 1, max: 60, step: 1, effect: "uniform" as const },
  depthFade: { type: "number" as const, label: "Depth fade", default: 18, min: 1, max: 120, step: 1, effect: "uniform" as const },
  sunGlitter: { type: "number" as const, label: "Sun glitter", default: 0.5, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  waterColor: { type: "color" as const, label: "Deep color", default: "#125b71", effect: "uniform" as const },
  shallowColor: { type: "color" as const, label: "Shallow color", default: "#55b4ae", effect: "uniform" as const },
  foamColor: { type: "color" as const, default: "#e5f4ed", effect: "uniform" as const },
  reflectionColor: { type: "color" as const, label: "Reflection tint", default: "#a9cddd", effect: "uniform" as const },
  skyZenithColor: { type: "color" as const, label: "Sky zenith", default: "#3f7fb5", effect: "uniform" as const },
  skyHorizonColor: { type: "color" as const, label: "Sky horizon", default: "#c3d9e6", effect: "uniform" as const },
  reflectionStrength: { type: "number" as const, label: "Reflection strength", default: 0.5, min: 0, max: 1, step: 0.01, effect: "uniform" as const },
  specularPower: { type: "number" as const, label: "Glitter focus", default: 220, min: 20, max: 600, step: 10, effect: "uniform" as const },
  windField: { type: "enum" as const, label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" as const },
};

function wavesFromPacked(packed: Float32Array, count: number): WaterWaves {
  const waves: WaterWave[] = [];
  for (let index = 0; index < count; index += 1) {
    waves.push({
      angleOffset: packed[index * 4],
      wavelengthRatio: packed[index * 4 + 1],
      amplitude: packed[index * 4 + 2],
      phase: packed[index * 4 + 3],
    });
  }
  return { waves, count, packed };
}

const waterHeightField = defineField<WaterOceanParams, number>({
  id: "field.waterHeight",
  apiVersion: 1,
  title: "Water height",
  version: "0.2.0",
  role: "field",
  checkpointStateless: true,
  schema: waterSchema,
  provides: ["field.waterHeight"],
  create(ctx, initialParams) {
    let params = { ...initialParams };
    let waves = buildWaterWaves(params, ctx.random(params.seed));
    const metadata: { waves: Float32Array; waveCount: number } = {
      waves: waves.packed,
      waveCount: waves.count,
    };
    return {
      sample: (x, _y, z, t) => {
        const motion: WaterMotion = resolveWaterMotion(params, ctx.fields, t);
        return waterHeightAt(x, z, t, params, waves, motion);
      },
      metadata,
      setParams(changed) {
        params = { ...params, ...changed };
        if (Object.keys(changed).some((key) => waveShapeParamNames.has(key))) {
          waves = buildWaterWaves(params, ctx.random(params.seed));
          metadata.waves = waves.packed;
          metadata.waveCount = waves.count;
        }
      },
      update() {},
      dispose() {},
    };
  },
});

const waterOceanGenerator = defineGenerator<WaterOceanParams, WaterWaves>({
  id: "water-ocean",
  apiVersion: 1,
  title: "Water and ocean",
  version: "0.2.0",
  role: "generator",
  checkpointStateless: true,
  requires: [
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
    { capability: "field.sun", optional: true },
    { capability: "field.height", optional: true },
  ],
  schema: waterSchema,
  provides: ["water-ocean"],
  generate(params, seed, services) {
    const field = services.fields.get("field.waterHeight");
    const packed = field?.metadata?.waves;
    const count = field?.metadata?.waveCount;
    if (packed instanceof Float32Array && typeof count === "number" && count > 0) {
      return wavesFromPacked(packed, count);
    }
    return buildWaterWaves(params, services.random(seed));
  },
  create(data, ctx, initialParams): GeneratorInstance<WaterOceanParams> {
    let params = { ...initialParams };
    let currentContext = ctx;
    const geometry = new THREE.PlaneGeometry(1, 1, params.resolution, params.resolution);
    geometry.rotateX(-Math.PI / 2);
    const heightData = new Float32Array(HEIGHT_GRID * HEIGHT_GRID);
    const heightTexture = new THREE.DataTexture(
      heightData,
      HEIGHT_GRID,
      HEIGHT_GRID,
      THREE.RedFormat,
      THREE.FloatType,
    );
    heightTexture.minFilter = THREE.NearestFilter;
    heightTexture.magFilter = THREE.NearestFilter;
    heightTexture.needsUpdate = true;

    const waveData = new Float32Array(MAX_WAVES * 4);
    waveData.set(data.packed.subarray(0, Math.min(data.packed.length, waveData.length)));

    const uniforms = {
      uTime: { value: ctx.time.t },
      uSize: { value: params.size },
      uWaveCount: { value: data.count },
      uWaves: { value: waveData },
      uWaveHeight: { value: params.waveHeight },
      uWaveLength: { value: Math.max(params.waveLength, 4 * params.size / params.resolution) },
      uWaveSpeed: { value: params.waveSpeed },
      uWaveSpread: { value: params.waveSpread },
      uWaveChoppiness: { value: params.waveChoppiness },
      uWindRate: { value: 1 },
      uDirection: { value: new THREE.Vector2(1, 0) },
      uRipple: { value: params.rippleStrength },
      uFoam: { value: params.foamStrength },
      uShoreFoam: { value: params.shoreFoam },
      uShoreWidth: { value: params.shoreWidth },
      uTranslucency: { value: params.translucency },
      uShallowFade: { value: params.shallowFade },
      uDepthFade: { value: params.depthFade },
      uSunGlitter: { value: params.sunGlitter },
      uWaterColor: { value: new THREE.Color(params.waterColor) },
      uShallowColor: { value: new THREE.Color(params.shallowColor) },
      uFoamColor: { value: new THREE.Color(params.foamColor) },
      uReflectionColor: { value: new THREE.Color(params.reflectionColor) },
      uSkyZenithColor: { value: new THREE.Color(params.skyZenithColor) },
      uSkyHorizonColor: { value: new THREE.Color(params.skyHorizonColor) },
      uReflectionStrength: { value: params.reflectionStrength },
      uSpecularPower: { value: params.specularPower },
      uSunDirection: { value: fallbackSun.clone() },
      uSunColor: { value: new THREE.Color(0xffffff) },
      uSunIntensity: { value: 1 },
      uHasHeight: { value: 0 },
      uHeightMap: { value: heightTexture },
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        #define MAX_WAVES ${MAX_WAVES}
        uniform int uWaveCount;
        uniform vec4 uWaves[MAX_WAVES];
        uniform float uTime, uWaveHeight, uWaveLength, uWaveSpeed, uWaveSpread, uWaveChoppiness, uWindRate;
        uniform vec2 uDirection;
        varying vec3 vWorldPosition;
        varying vec3 vWaterNormal;
        varying float vCrest;
        void main() {
          vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
          float baseAngle = atan(uDirection.y, uDirection.x);
          float spread = mix(0.15, 1.2, uWaveSpread);
          float vertical = 0.0;
          vec2 horizontal = vec2(0.0);
          float dydx = 0.0;
          float dydz = 0.0;
          float count = max(float(uWaveCount), 1.0);
          for (int i = 0; i < MAX_WAVES; i++) {
            if (i >= uWaveCount) { break; }
            vec4 w = uWaves[i];
            float angle = baseAngle + w.x * spread;
            vec2 dir = vec2(cos(angle), sin(angle));
            float lambda = max(uWaveLength * w.y, 0.001);
            float k = 6.28318530718 / lambda;
            float omega = k * uWaveSpeed * uWindRate * sqrt(w.y);
            float theta = k * dot(world.xz, dir) - omega * uTime + w.w;
            float amplitude = uWaveHeight * w.z;
            float s = sin(theta);
            float c = cos(theta);
            vertical += amplitude * s;
            dydx += amplitude * k * dir.x * c;
            dydz += amplitude * k * dir.y * c;
            horizontal += dir * (uWaveChoppiness * s / (k * count));
          }
          world.xz += horizontal;
          world.y += vertical;
          vWorldPosition = world;
          vWaterNormal = normalize(vec3(-dydx, 1.0, -dydz));
          vCrest = vertical / max(uWaveHeight, 0.001);
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: `
        #define HEIGHT_GRID ${HEIGHT_GRID}
        uniform float uTime, uSize, uWaveHeight, uRipple, uFoam, uShoreFoam, uShoreWidth, uDepthFade;
        uniform float uTranslucency, uShallowFade;
        uniform float uWindRate, uSunGlitter, uSpecularPower, uReflectionStrength, uSunIntensity, uHasHeight;
        uniform vec2 uDirection;
        uniform vec3 uWaterColor, uShallowColor, uFoamColor, uReflectionColor, uSkyZenithColor, uSkyHorizonColor;
        uniform vec3 uSunDirection, uSunColor;
        uniform sampler2D uHeightMap;
        varying vec3 vWorldPosition;
        varying vec3 vWaterNormal;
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
          float g = float(HEIGHT_GRID - 1);
          vec2 p = clamp(uv, 0.0, 1.0) * g;
          vec2 cell = floor(p);
          vec2 f = fract(p);
          vec2 a = (cell + 0.5) / float(HEIGHT_GRID);
          vec2 b = (min(cell + 1.0, g) + 0.5) / float(HEIGHT_GRID);
          return mix(mix(texture2D(uHeightMap, a).r, texture2D(uHeightMap, vec2(b.x, a.y)).r, f.x),
            mix(texture2D(uHeightMap, vec2(a.x, b.y)).r, texture2D(uHeightMap, b).r, f.x), f.y);
        }

        void main() {
          vec3 normal = normalize(vWaterNormal);
          float drift = uTime * 0.05 * uWindRate;
          float warp = noise(vWorldPosition.xz * 0.045 + vec2(drift, 0.0));
          vec2 rippleDir = normalize(uDirection + vec2(0.0001));
          vec2 rippleCross = vec2(-rippleDir.y, rippleDir.x);
          float r1 = sin(dot(vWorldPosition.xz, rippleDir) * 0.14 + warp * 3.0 - drift * 2.0);
          float r2 = sin(dot(vWorldPosition.xz, rippleCross) * 0.19 - warp * 2.5 - drift * 1.5);
          vec3 rippleNormal = vec3(
            rippleDir.x * r1 + rippleCross.x * r2 * 0.65,
            0.0,
            rippleDir.y * r1 + rippleCross.y * r2 * 0.65
          ) * 0.09 * uRipple;
          normal = normalize(normal + rippleNormal);

          vec3 viewDir = normalize(cameraPosition - vWorldPosition);
          float terrainHeight = heightAt(vWorldPosition.xz / uSize + 0.5);
          float waterDepth = max(vWorldPosition.y - terrainHeight, 0.0);
          float hasHeight = step(0.5, uHasHeight);
          float deep = hasHeight > 0.5 ? clamp(waterDepth / max(uDepthFade, 0.001), 0.0, 1.0) : 1.0;
          vec3 body = mix(uShallowColor, uWaterColor, deep);
          body *= mix(1.0, 0.85, deep);

          float facing = max(dot(normal, viewDir), 0.0);
          float fresnel = pow(1.0 - facing, 4.0);
          vec3 reflected = reflect(-viewDir, normal);
          float skyT = clamp(reflected.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 sky = mix(uSkyHorizonColor, uSkyZenithColor, pow(skyT, 1.5));
          sky = mix(sky, uReflectionColor, 0.35);
          float sunGlow = pow(max(dot(reflected, uSunDirection), 0.0), uSpecularPower);
          sky += uSunColor * sunGlow * uSunIntensity * uSunGlitter;
          float reflection = clamp(fresnel * (0.35 + 0.65 * uReflectionStrength) + uReflectionStrength * 0.08, 0.0, 1.0);
          vec3 color = mix(body, sky, reflection);
          color *= 0.82 + 0.18 * max(dot(normal, uSunDirection), 0.0);

          float specular = pow(max(dot(reflect(-uSunDirection, normal), viewDir), 0.0), uSpecularPower);
          color += uSunColor * specular * uSunIntensity * (0.35 + uSunGlitter);

          float crestNoise = noise(vWorldPosition.xz * 0.09 - uDirection * uTime * 0.04);
          float crest = smoothstep(0.35, 0.85, vCrest) * uFoam * smoothstep(0.0, 2.0, uWaveHeight);
          crest *= 0.55 + 0.45 * crestNoise;
          float shore = hasHeight * (1.0 - smoothstep(0.0, max(uShoreWidth, 0.001) * 2.0, waterDepth)) * uShoreFoam;
          shore *= 0.5 + 0.5 * noise(vWorldPosition.xz * 0.15 + uTime * 0.12);
          float foamAmount = clamp(max(crest, shore), 0.0, 1.0);
          color = mix(color, uFoamColor, foamAmount);

          float translucencyBand = 1.0 - smoothstep(0.0, max(uShallowFade, 0.001), waterDepth);
          float alpha = 1.0 - uTranslucency * translucencyBand * hasHeight;
          alpha = max(alpha, foamAmount);
          gl_FragColor = vec4(color, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "Water and ocean";
    mesh.frustumCulled = false;

    function applyMotion(context: Context): void {
      const motion = resolveWaterMotion(params, context.fields, context.time.t);
      uniforms.uDirection.value.set(motion.direction[0], motion.direction[1]);
      uniforms.uWindRate.value = motion.windRate;
    }

    function update(context: Context): void {
      currentContext = context;
      uniforms.uTime.value = context.time.t;
      mesh.scale.set(params.size, 1, params.size);
      mesh.position.y = params.waterLevel;
      applyMotion(context);

      const windField = context.fields.get<WindSample>(params.windField);
      const wind = windField?.sample(0, params.waterLevel, 0, context.time.t);
      if (wind && (!Number.isFinite(wind.x) || !Number.isFinite(wind.z))) {
        throw new Error("Water wind direction must be finite");
      }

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
        uniforms.uWaveSpread.value = params.waveSpread;
        uniforms.uWaveChoppiness.value = params.waveChoppiness;
        uniforms.uRipple.value = params.rippleStrength;
        uniforms.uFoam.value = params.foamStrength;
        uniforms.uShoreFoam.value = params.shoreFoam;
        uniforms.uShoreWidth.value = params.shoreWidth;
        uniforms.uTranslucency.value = params.translucency;
        uniforms.uShallowFade.value = params.shallowFade;
        uniforms.uDepthFade.value = params.depthFade;
        uniforms.uSunGlitter.value = params.sunGlitter;
        uniforms.uWaterColor.value.set(params.waterColor);
        uniforms.uShallowColor.value.set(params.shallowColor);
        uniforms.uFoamColor.value.set(params.foamColor);
        uniforms.uReflectionColor.value.set(params.reflectionColor);
        uniforms.uSkyZenithColor.value.set(params.skyZenithColor);
        uniforms.uSkyHorizonColor.value.set(params.skyHorizonColor);
        uniforms.uReflectionStrength.value = params.reflectionStrength;
        uniforms.uSpecularPower.value = params.specularPower;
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

export { waterHeightField, waterOceanGenerator };

export const waterOcean = defineBundle<WaterOceanParams>({
  id: "water-ocean",
  apiVersion: 1,
  title: "Water and ocean",
  version: "0.2.0",
  schema: waterSchema,
  presets: [
    {
      id: "water-calm",
      title: "Calm sea",
      params: {
        seaState: "calm",
        waveCount: 20,
        waveHeight: 4,
        waveLength: 180,
        waveSpeed: 4,
        rippleStrength: 0.25,
        foamStrength: 0.08,
        waveChoppiness: 0.2,
        waveSpread: 0.35,
        sunGlitter: 0.35,
      },
    },
    {
      id: "water-coastal",
      title: "Coastal shallows",
      params: {
        seaState: "moderate",
        waveCount: 24,
        waveHeight: 6,
        waveLength: 110,
        waveSpeed: 6,
        rippleStrength: 0.4,
        foamStrength: 0.22,
        shoreFoam: 0.55,
        shoreWidth: 4,
        translucency: 0.85,
        shallowFade: 10,
        waterColor: "#176c80",
        shallowColor: "#6ac9ba",
        waveChoppiness: 0.5,
        waveSpread: 0.45,
        depthFade: 10,
      },
    },
    {
      id: "water-stormy",
      title: "Stormy ocean",
      params: {
        seaState: "storm",
        waveCount: 32,
        waveHeight: 22,
        waveLength: 130,
        waveSpeed: 15,
        rippleStrength: 0.8,
        foamStrength: 0.8,
        waterColor: "#203f50",
        shallowColor: "#497a80",
        reflectionColor: "#8aa9b2",
        waveChoppiness: 0.9,
        waveSpread: 0.8,
        windSpeedResponse: 0.85,
        sunGlitter: 0.7,
      },
    },
  ],
  members: [waterHeightField, waterOceanGenerator],
  provides: ["water-ocean", "field.waterHeight"],
  requires: [
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
    { capability: "field.sun", optional: true },
    { capability: "field.height", optional: true },
  ],
});
