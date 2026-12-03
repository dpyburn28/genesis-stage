import { defineRig } from "@gen-stage/contract";
import { Camera } from "three";

export interface OrbitParams {
  radius: number;
  height: number;
  speed: number;
  phase: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

function validate(params: OrbitParams): void {
  if (!Object.values(params).every((value) => typeof value === "number" && Number.isFinite(value))
    || params.radius <= 0) {
    throw new Error("Orbit rig parameters must be finite numbers and radius must be positive");
  }
}

export const orbitRig = defineRig<OrbitParams>({
  id: "rig.orbit",
  apiVersion: 1,
  title: "Orbit camera",
  version: "1.0.0",
  role: "rig",
  schema: {
    radius: { type: "number", default: 500, min: 1, max: 10000, effect: "uniform" },
    height: { type: "number", default: 230, min: -10000, max: 10000, effect: "uniform" },
    speed: { type: "number", default: 0.02, min: -1, max: 1, step: 0.001, unit: "cycles/s", effect: "uniform" },
    phase: { type: "number", default: 0, min: -1, max: 1, step: 0.01, unit: "cycles", effect: "uniform" },
    targetX: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
    targetY: { type: "number", default: 220, min: -10000, max: 10000, effect: "uniform" },
    targetZ: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
  },
  create(ctx, initial) {
    if (!(ctx.camera instanceof Camera)) throw new Error("Orbit rig requires a Three.js camera");
    const camera = ctx.camera;
    let params = { ...initial };
    validate(params);
    return {
      update(_dt, context) {
        const angle = 2 * Math.PI * (params.phase + params.speed * context.time.t);
        camera.position.set(
          params.targetX + params.radius * Math.sin(angle),
          params.targetY + params.height,
          params.targetZ + params.radius * Math.cos(angle),
        );
        camera.lookAt(params.targetX, params.targetY, params.targetZ);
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
        params = next;
      },
      dispose() {},
    };
  },
});
