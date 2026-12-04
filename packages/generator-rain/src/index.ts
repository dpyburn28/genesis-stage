import * as THREE from "three";
import { defineGenerator, type Context } from "@gen-stage/contract";
import { generateRain, type RainDrop, type RainParams } from "./generate";

export type { RainDrop, RainParams } from "./generate";

interface WindVector { x: number; y: number; z: number }

function wrap(value: number, size: number): number {
  return ((value + size / 2) % size + size) % size - size / 2;
}

export const rain = defineGenerator<RainParams, RainDrop[]>({
  id: "rain",
  apiVersion: 1,
  title: "Rain",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 42, effect: "regenerate", automatable: false },
    capacity: { type: "integer", default: 12000, min: 100, max: 30000, effect: "regenerate", automatable: false },
    density: { type: "number", default: 0.55, min: 0, max: 1, step: 0.01, effect: "uniform" },
    fieldSize: { type: "number", default: 900, min: 50, max: 2500, step: 10, effect: "uniform" },
    volumeHeight: { type: "number", default: 650, min: 50, max: 2000, step: 10, effect: "uniform" },
    baseHeight: { type: "number", default: 0, min: -500, max: 1000, step: 5, effect: "uniform" },
    fallSpeed: { type: "number", default: 320, min: 20, max: 1000, step: 5, effect: "uniform" },
    streakLength: { type: "number", default: 28, min: 1, max: 100, step: 1, effect: "uniform" },
    windInfluence: { type: "number", default: 2, min: 0, max: 10, step: 0.1, effect: "uniform" },
    opacity: { type: "number", default: 0.55, min: 0, max: 1, step: 0.01, effect: "uniform" },
    color: { type: "color", default: "#c5d9ec", effect: "uniform" },
    windField: { type: "enum", label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" },
  },
  requires: [{ capability: "field.wind", optional: true }, { capability: "field.turbulence", optional: true }],
  presets: [
    { id: "rain-drizzle", title: "Drizzle", params: { density: 0.15, fallSpeed: 220, streakLength: 14, opacity: 0.4 } },
    { id: "rain-steady", title: "Steady rain", params: {} },
    { id: "rain-wind-driven", title: "Wind-driven rain", params: { density: 0.85, fallSpeed: 420, streakLength: 42, windInfluence: 5, opacity: 0.7 } },
  ],
  generate: generateRain,
  create(drops, ctx, initialParams) {
    let params = { ...initialParams };
    let currentContext = ctx;
    const positions = new Float32Array(drops.length * 6);
    const attribute = new THREE.BufferAttribute(positions, 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", attribute);
    const material = new THREE.LineBasicMaterial({
      color: params.color, transparent: true, opacity: params.opacity, depthWrite: false,
    });
    const root = new THREE.LineSegments(geometry, material);
    root.name = "Rain";
    root.frustumCulled = false;

    function updatePositions(context: Context): void {
      const count = Math.min(drops.length, Math.max(0, Math.round(drops.length * params.density)));
      geometry.setDrawRange(0, count * 2);
      const wind = context.fields.get<WindVector>(params.windField);
      const samples = new Map<number, WindVector>();
      const half = params.fieldSize / 2;
      const top = params.baseHeight + params.volumeHeight;
      for (let i = 0; i < count; i += 1) {
        const drop = drops[i];
        const cellX = Math.min(7, Math.floor((drop.x + 0.5) * 8));
        const cellZ = Math.min(7, Math.floor((drop.z + 0.5) * 8));
        const key = cellZ * 8 + cellX;
        let breeze = samples.get(key);
        if (!breeze && wind) {
          breeze = wind.sample(
            ((cellX + 0.5) / 8 - 0.5) * params.fieldSize,
            params.baseHeight + params.volumeHeight / 2,
            ((cellZ + 0.5) / 8 - 0.5) * params.fieldSize,
            context.time.t,
          );
          samples.set(key, breeze);
        }
        const speed = params.fallSpeed * drop.speed;
        const phase = ((drop.phase + context.time.t * speed / params.volumeHeight) % 1 + 1) % 1;
        const y = top - phase * params.volumeHeight;
        const vx = (breeze?.x ?? 0) * params.windInfluence;
        const vz = (breeze?.z ?? 0) * params.windInfluence;
        const elapsed = phase * params.volumeHeight / speed;
        const x = wrap(drop.x * params.fieldSize + vx * elapsed, params.fieldSize);
        const z = wrap(drop.z * params.fieldSize + vz * elapsed, params.fieldSize);
        const upper = Math.min(top, y + params.streakLength / 2);
        const lower = Math.max(params.baseHeight, y - params.streakLength / 2);
        const offset = i * 6;
        positions[offset] = Math.max(-half, Math.min(half, x - vx * (upper - y) / speed));
        positions[offset + 1] = upper;
        positions[offset + 2] = Math.max(-half, Math.min(half, z - vz * (upper - y) / speed));
        positions[offset + 3] = Math.max(-half, Math.min(half, x + vx * (y - lower) / speed));
        positions[offset + 4] = lower;
        positions[offset + 5] = Math.max(-half, Math.min(half, z + vz * (y - lower) / speed));
      }
      attribute.needsUpdate = true;
    }

    updatePositions(ctx);
    return {
      root,
      update(_dt, context) {
        currentContext = context;
        updatePositions(context);
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.color !== undefined) material.color.set(changed.color);
        if (changed.opacity !== undefined) material.opacity = changed.opacity;
        if (changed.density !== undefined || changed.fieldSize !== undefined || changed.volumeHeight !== undefined
          || changed.baseHeight !== undefined || changed.fallSpeed !== undefined
          || changed.streakLength !== undefined || changed.windInfluence !== undefined) {
          updatePositions(currentContext);
        }
      },
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  },
});
