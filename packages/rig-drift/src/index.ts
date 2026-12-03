import { defineRig } from "@gen-stage/contract";
import { Camera } from "three";

export interface DriftRigParams {
  baseX: number;
  baseY: number;
  baseZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  amplitude: number;
  frequency: number;
  targetDrift: number;
  seed: number;
}

function validate(params: DriftRigParams): void {
  if (!Object.values(params).every((value) => typeof value === "number" && Number.isFinite(value))
    || params.amplitude < 0 || params.frequency < 0 || params.targetDrift < 0) {
    throw new Error("Drift rig parameters must be finite numbers and amplitude/frequency must be non-negative");
  }
}

export const driftRig = defineRig<DriftRigParams>({
  id: "rig.drift",
  apiVersion: 1,
  title: "Drift camera",
  version: "1.0.0",
  role: "rig",
  schema: {
    baseX: { type: "number", default: 317, min: -10000, max: 10000, effect: "uniform" },
    baseY: { type: "number", default: 450, min: -10000, max: 10000, effect: "uniform" },
    baseZ: { type: "number", default: 374, min: -10000, max: 10000, effect: "uniform" },
    targetX: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
    targetY: { type: "number", default: 220, min: -10000, max: 10000, effect: "uniform" },
    targetZ: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
    amplitude: { type: "number", default: 18, min: 0, max: 500, step: 0.5, effect: "uniform" },
    frequency: { type: "number", default: 0.25, min: 0, max: 5, step: 0.01, unit: "Hz", effect: "uniform" },
    targetDrift: { type: "number", default: 0.25, min: 0, max: 1, step: 0.05, effect: "uniform" },
    seed: { type: "seed", default: 1, effect: "uniform" },
  },
  create(ctx, initial) {
    if (!(ctx.camera instanceof Camera)) throw new Error("Drift rig requires a Three.js camera");
    const camera = ctx.camera;
    let params = { ...initial };
    validate(params);

    const buildPhases = (seed: number) => {
      const rng = ctx.random(seed);
      return Array.from({ length: 6 }, () => rng.next() * Math.PI * 2);
    };
    let phases = buildPhases(params.seed);

    return {
      update(_dt, context) {
        const w = 2 * Math.PI * params.frequency * context.time.t;
        const dx = params.amplitude * (0.65 * Math.sin(w + phases[0]) + 0.35 * Math.sin(1.73 * w + phases[1]));
        const dy = params.amplitude * (0.65 * Math.sin(1.31 * w + phases[2]) + 0.35 * Math.sin(2.11 * w + phases[3]));
        const dz = params.amplitude * (0.65 * Math.sin(0.89 * w + phases[4]) + 0.35 * Math.sin(1.97 * w + phases[5]));

        const tx = params.targetX + dx * params.targetDrift;
        const ty = params.targetY + dy * params.targetDrift;
        const tz = params.targetZ + dz * params.targetDrift;

        camera.position.set(params.baseX + dx, params.baseY + dy, params.baseZ + dz);
        camera.lookAt(tx, ty, tz);
      },
      cameraTarget: () => [params.targetX, params.targetY, params.targetZ],
      setCameraTarget(target) {
        const next = { ...params, targetX: target[0], targetY: target[1], targetZ: target[2] };
        validate(next);
        params = next;
      },
      setParams(changed) {
        const next = { ...params, ...changed };
        validate(next);
        if (next.seed !== params.seed) phases = buildPhases(next.seed);
        params = next;
      },
      dispose() {},
    };
  },
});
