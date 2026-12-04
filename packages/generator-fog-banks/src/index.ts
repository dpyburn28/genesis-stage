import * as THREE from "three";
import { defineGenerator, type Context } from "@gen-stage/contract";
import { generateFogBanks, type FogBank, type FogBanksParams } from "./generate";

export type { FogBank, FogBanksParams } from "./generate";

interface VectorSample {
  x: number;
  y: number;
  z: number;
}

function wrap(value: number, size: number): number {
  return ((value + size / 2) % size + size) % size - size / 2;
}

export const fogBanks = defineGenerator<FogBanksParams, FogBank[]>({
  id: "fog-banks",
  apiVersion: 1,
  title: "Fog banks",
  version: "0.1.0",
  role: "generator",
  requires: [
    { capability: "field.height", optional: true },
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
  ],
  schema: {
    seed: { type: "seed", default: 71, effect: "regenerate", automatable: false },
    bankCount: { type: "integer", default: 20, min: 1, max: 48, effect: "regenerate", automatable: false },
    area: { type: "number", default: 900, min: 50, max: 2500, step: 10, effect: "uniform" },
    bankSize: { type: "number", default: 180, min: 10, max: 600, step: 5, effect: "uniform" },
    bankHeight: { type: "number", default: 65, min: 2, max: 200, step: 1, effect: "uniform" },
    altitude: { type: "number", default: 35, min: -100, max: 1000, step: 1, effect: "uniform" },
    density: { type: "number", default: 0.45, min: 0, max: 1, step: 0.01, effect: "uniform" },
    softness: { type: "number", default: 0.75, min: 0, max: 1, step: 0.01, effect: "uniform" },
    driftSpeed: { type: "number", default: 5, min: 0, max: 100, step: 0.5, effect: "uniform" },
    driftDirection: { type: "number", default: 45, min: 0, max: 360, step: 1, unit: "deg", effect: "uniform" },
    windInfluence: { type: "number", default: 0.65, min: 0, max: 1, step: 0.01, effect: "uniform" },
    turbulence: { type: "number", default: 0.3, min: 0, max: 1, step: 0.01, effect: "uniform" },
    color: { type: "color", default: "#dbe4e8", effect: "uniform" },
    windField: { type: "enum", label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" },
  },
  presets: [
    {
      id: "fog-ground-mist",
      title: "Ground mist",
      params: { bankCount: 24, bankHeight: 35, altitude: 15, density: 0.34, softness: 0.9, driftSpeed: 2, turbulence: 0.16 },
    },
    {
      id: "fog-rolling",
      title: "Rolling fog",
      params: { bankCount: 20, bankSize: 220, bankHeight: 90, altitude: 50, density: 0.62, driftSpeed: 10, turbulence: 0.48 },
    },
    {
      id: "fog-desert-haze",
      title: "Desert haze",
      params: { bankCount: 12, bankSize: 260, bankHeight: 55, altitude: 25, density: 0.3, softness: 0.58, driftSpeed: 7, turbulence: 0.2, color: "#e8d2ad" },
    },
  ],
  generate: generateFogBanks,
  create(banks, ctx, initialParams) {
    let params = { ...initialParams };
    let currentContext = ctx;
    const geometry = new THREE.PlaneGeometry(1, 1, 1, 1);
    const phases = new Float32Array(banks.length);
    const noiseSeeds = new Float32Array(banks.length);
    for (let i = 0; i < banks.length; i += 1) {
      phases[i] = banks[i].phase;
      noiseSeeds[i] = banks[i].noiseSeed;
    }
    geometry.setAttribute("bankPhase", new THREE.InstancedBufferAttribute(phases, 1));
    geometry.setAttribute("noiseSeed", new THREE.InstancedBufferAttribute(noiseSeeds, 1));

    const uniforms = {
      uTime: { value: ctx.time.t },
      uDensity: { value: params.density },
      uSoftness: { value: params.softness },
      uTurbulence: { value: params.turbulence },
      uColor: { value: new THREE.Color(params.color) },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute float bankPhase;
        attribute float noiseSeed;
        varying vec2 vUv;
        varying float vPhase;
        varying float vNoiseSeed;
        void main() {
          vUv = uv;
          vPhase = bankPhase;
          vNoiseSeed = noiseSeed;
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uDensity;
        uniform float uSoftness;
        uniform float uTurbulence;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vPhase;
        varying float vNoiseSeed;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7)) + vNoiseSeed) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
        }

        float fbm(vec2 p) {
          float value = 0.0;
          float amplitude = 0.55;
          for (int i = 0; i < 3; i++) {
            value += noise(p) * amplitude;
            p = p * 2.03 + 17.17;
            amplitude *= 0.5;
          }
          return value;
        }

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          vec2 flow = vec2(uTime * (0.012 + uTurbulence * 0.04), uTime * 0.007);
          flow += vec2(sin(vPhase + uTime * 0.08), cos(vPhase + uTime * 0.06)) * uTurbulence * 0.8;
          float cloud = fbm(vUv * vec2(3.2, 2.5) + flow + vPhase);
          float detail = fbm(vUv * vec2(7.0, 4.5) - flow * 0.4 + vPhase * 1.7);
          float edgeRadius = length(p * vec2(0.94, 1.0));
          float irregularRadius = edgeRadius + (0.5 - cloud) * 0.48 + (0.5 - detail) * 0.12;
          float edgeWidth = mix(0.18, 0.48, uSoftness);
          float edge = 1.0 - smoothstep(1.0 - edgeWidth, 1.0, irregularRadius);
          float quadFade = smoothstep(0.0, 0.12, min(1.0 - abs(p.x), 1.0 - abs(p.y)));
          float breakup = smoothstep(0.22, 0.72, cloud * 0.7 + detail * 0.3);
          float lowerWeight = mix(0.7, 1.0, smoothstep(0.0, 0.5, vUv.y));
          float alpha = uDensity * edge * quadFade * mix(0.28, 1.0, breakup) * lowerWeight;
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(uColor, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const root = new THREE.InstancedMesh(geometry, material, banks.length);
    root.name = "Fog banks";
    root.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const rotation = new THREE.Quaternion();

    function updateBanks(context: Context): void {
      if (!(context.camera instanceof THREE.Camera)) {
        throw new Error("Fog banks require a Three.js camera");
      }
      uniforms.uTime.value = context.time.t;
      const wind = context.fields.get<VectorSample>(params.windField)?.sample(0, 0, 0, context.time.t);
      const height = context.fields.get<number>("field.height");
      const radians = THREE.MathUtils.degToRad(params.driftDirection);
      const baseX = Math.cos(radians) * params.driftSpeed;
      const baseZ = Math.sin(radians) * params.driftSpeed;
      const windX = (wind?.x ?? 0) * params.windInfluence;
      const windZ = (wind?.z ?? 0) * params.windInfluence;
      rotation.copy(context.camera.quaternion);
      for (let i = 0; i < banks.length; i += 1) {
        const bank = banks[i];
        const elapsed = context.time.t * bank.driftScale;
        const x = wrap(bank.x * params.area + (baseX + windX) * elapsed, params.area);
        const z = wrap(bank.z * params.area + (baseZ + windZ) * elapsed, params.area);
        const ground = height?.sample(x, 0, z, context.time.t) ?? 0;
        position.set(x, ground + params.altitude, z);
        scale.set(
          params.bankSize * bank.scale * bank.aspect,
          params.bankHeight * bank.scale,
          1,
        );
        matrix.compose(position, rotation, scale);
        root.setMatrixAt(i, matrix);
      }
      root.instanceMatrix.needsUpdate = true;
    }

    updateBanks(ctx);
    return {
      root,
      update(_dt, context) {
        currentContext = context;
        updateBanks(context);
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.density !== undefined) uniforms.uDensity.value = changed.density;
        if (changed.softness !== undefined) uniforms.uSoftness.value = changed.softness;
        if (changed.turbulence !== undefined) uniforms.uTurbulence.value = changed.turbulence;
        if (changed.color !== undefined) uniforms.uColor.value.set(changed.color);
        if (changed.area !== undefined || changed.bankSize !== undefined || changed.bankHeight !== undefined
          || changed.altitude !== undefined || changed.driftSpeed !== undefined
          || changed.driftDirection !== undefined || changed.windInfluence !== undefined) {
          updateBanks(currentContext);
        }
      },
      dispose() {
        root.dispose();
        geometry.dispose();
        material.dispose();
      },
    };
  },
});
