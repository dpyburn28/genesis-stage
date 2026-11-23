import * as THREE from "three";
import { defineGenerator } from "@gen-stage/contract";
import { generateFireflies, type FireflyData, type FireflyParams } from "./generate";

export type { FireflyData, FireflyParams } from "./generate";

export const fireflies = defineGenerator<FireflyParams, FireflyData>({
  id: "fireflies",
  apiVersion: 1,
  title: "Fireflies",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 31, effect: "regenerate", automatable: false },
    count: { type: "integer", default: 400, min: 1, max: 5000, effect: "regenerate", automatable: false },
    area: { type: "number", default: 600, min: 10, max: 2000, step: 10, effect: "uniform" },
    altitude: { type: "number", default: 90, min: -100, max: 1000, step: 5, effect: "uniform" },
    height: { type: "number", default: 160, min: 0, max: 1000, step: 5, effect: "uniform" },
    drift: { type: "number", default: 20, min: 0, max: 100, step: 1, effect: "uniform" },
    driftRate: { type: "number", default: 0.18, min: 0, max: 2, step: 0.01, effect: "uniform" },
    pulseRate: { type: "number", default: 0.35, min: 0, max: 3, step: 0.01, effect: "uniform" },
    synchronization: { type: "number", default: 0, min: 0, max: 1, step: 0.01, effect: "uniform" },
    glowSize: { type: "number", default: 18, min: 2, max: 64, step: 1, effect: "uniform" },
    brightness: { type: "number", default: 0.9, min: 0, max: 1, step: 0.01, effect: "uniform" },
    color: { type: "color", default: "#e9f88a", effect: "uniform" },
  },
  presets: [
    { id: "fireflies-scattered", title: "Scattered sparks", params: {} },
    { id: "fireflies-synchronized", title: "Synchronized glow", params: { synchronization: 1, pulseRate: 0.25, color: "#baff99" } },
    { id: "fireflies-quiet", title: "Quiet dusk", params: { count: 160, drift: 12, pulseRate: 0.16, brightness: 0.65, color: "#ffdf89" } },
  ],
  generate: generateFireflies,
  create(data, ctx, params) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute("pulsePhase", new THREE.BufferAttribute(data.phases, 1));
    geometry.setAttribute("driftPhase", new THREE.BufferAttribute(data.driftPhases, 1));
    const uniforms = {
      uTime: { value: ctx.time.t },
      uArea: { value: params.area },
      uAltitude: { value: params.altitude },
      uHeight: { value: params.height },
      uDrift: { value: params.drift },
      uDriftRate: { value: params.driftRate },
      uPulseRate: { value: params.pulseRate },
      uSynchronization: { value: params.synchronization },
      uGlowSize: { value: params.glowSize },
      uBrightness: { value: params.brightness },
      uColor: { value: new THREE.Color(params.color) },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute float pulsePhase;
        attribute float driftPhase;
        uniform float uTime;
        uniform float uArea;
        uniform float uAltitude;
        uniform float uHeight;
        uniform float uDrift;
        uniform float uDriftRate;
        uniform float uPulseRate;
        uniform float uSynchronization;
        uniform float uGlowSize;
        varying float vPulse;
        void main() {
          float driftTime = uTime * uDriftRate * 6.28318530718;
          vec3 center = vec3(position.x * uArea, uAltitude + position.y * uHeight, position.z * uArea);
          center += uDrift * vec3(
            sin(driftTime * 0.73 + driftPhase),
            0.35 * sin(driftTime * 1.13 + driftPhase * 1.7),
            cos(driftTime * 0.89 + driftPhase * 1.3)
          );
          float phase = uTime * uPulseRate * 6.28318530718 + pulsePhase * (1.0 - uSynchronization);
          vPulse = 0.08 + 0.92 * pow(0.5 + 0.5 * sin(phase), 3.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(center, 1.0);
          gl_PointSize = uGlowSize;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uBrightness;
        varying float vPulse;
        void main() {
          float radius = length(gl_PointCoord * 2.0 - 1.0);
          float halo = pow(max(1.0 - radius, 0.0), 2.0);
          float core = 1.0 - smoothstep(0.04, 0.18, radius);
          float alpha = uBrightness * vPulse * max(halo * 0.65, core);
          if (alpha < 0.001) discard;
          gl_FragColor = vec4(uColor, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const root = new THREE.Points(geometry, material);
    root.name = "Fireflies";
    root.frustumCulled = false;
    return {
      root,
      update(_dt, context) { uniforms.uTime.value = context.time.t; },
      setParams(changed) {
        if (changed.area !== undefined) uniforms.uArea.value = changed.area;
        if (changed.altitude !== undefined) uniforms.uAltitude.value = changed.altitude;
        if (changed.height !== undefined) uniforms.uHeight.value = changed.height;
        if (changed.drift !== undefined) uniforms.uDrift.value = changed.drift;
        if (changed.driftRate !== undefined) uniforms.uDriftRate.value = changed.driftRate;
        if (changed.pulseRate !== undefined) uniforms.uPulseRate.value = changed.pulseRate;
        if (changed.synchronization !== undefined) uniforms.uSynchronization.value = changed.synchronization;
        if (changed.glowSize !== undefined) uniforms.uGlowSize.value = changed.glowSize;
        if (changed.brightness !== undefined) uniforms.uBrightness.value = changed.brightness;
        if (changed.color !== undefined) uniforms.uColor.value.set(changed.color);
      },
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  },
});
