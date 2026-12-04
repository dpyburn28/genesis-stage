import { defineRig } from "@gen-stage/contract";
import { Camera, CatmullRomCurve3, Vector3 } from "three";

export interface PathRigParams {
  startX: number;
  startY: number;
  startZ: number;
  midX: number;
  midY: number;
  midZ: number;
  endX: number;
  endY: number;
  endZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  duration: number;
  loop: boolean;
  ease: boolean;
  progressCurve: Array<[number, number]>;
}

function evaluateCurve(points: Array<[number, number]>, u: number): number {
  if (!Array.isArray(points) || points.length === 0) return u;
  const sorted = [...points]
    .filter((p): p is [number, number] => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .sort((a, b) => a[0] - b[0]);
  if (sorted.length === 0) return u;
  if (u <= sorted[0][0]) return sorted[0][1];
  for (let i = 1; i < sorted.length; i += 1) {
    const [x0, y0] = sorted[i - 1];
    const [x1, y1] = sorted[i];
    if (u <= x1) {
      const span = x1 - x0;
      const t = span > 1e-6 ? (u - x0) / span : 0;
      return y0 + (y1 - y0) * t;
    }
  }
  return sorted[sorted.length - 1][1];
}

function validate(params: PathRigParams): void {
  const numericValues = [
    params.startX, params.startY, params.startZ,
    params.midX, params.midY, params.midZ,
    params.endX, params.endY, params.endZ,
    params.targetX, params.targetY, params.targetZ,
    params.duration,
  ];
  if (!numericValues.every((value) => typeof value === "number" && Number.isFinite(value)) || params.duration <= 0) {
    throw new Error("Path rig parameters must be finite numbers and duration must be positive");
  }
}

export const pathRig = defineRig<PathRigParams>({
  id: "rig.path",
  apiVersion: 1,
  title: "Path camera",
  version: "1.0.0",
  role: "rig",
  schema: {
    startX: { type: "number", default: 320, min: -10000, max: 10000, effect: "uniform" },
    startY: { type: "number", default: 420, min: -10000, max: 10000, effect: "uniform" },
    startZ: { type: "number", default: 380, min: -10000, max: 10000, effect: "uniform" },
    midX: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
    midY: { type: "number", default: 340, min: -10000, max: 10000, effect: "uniform" },
    midZ: { type: "number", default: 480, min: -10000, max: 10000, effect: "uniform" },
    endX: { type: "number", default: -320, min: -10000, max: 10000, effect: "uniform" },
    endY: { type: "number", default: 420, min: -10000, max: 10000, effect: "uniform" },
    endZ: { type: "number", default: 380, min: -10000, max: 10000, effect: "uniform" },
    targetX: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
    targetY: { type: "number", default: 220, min: -10000, max: 10000, effect: "uniform" },
    targetZ: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
    duration: { type: "number", default: 20, min: 0.5, max: 300, step: 0.5, unit: "s", effect: "uniform" },
    loop: { type: "boolean", default: true, effect: "uniform" },
    ease: { type: "boolean", default: true, effect: "uniform" },
    progressCurve: { type: "curve", label: "Progress curve", default: [[0, 0], [0.5, 0.5], [1, 1]], effect: "uniform" },
  },
  create(ctx, initial) {
    if (!(ctx.camera instanceof Camera)) throw new Error("Path rig requires a Three.js camera");
    const camera = ctx.camera;
    let params = { ...initial };
    validate(params);

    const p0 = new Vector3();
    const p1 = new Vector3();
    const p2 = new Vector3();
    const point = new Vector3();
    const curve = new CatmullRomCurve3([p0, p1, p2]);

    const syncCurve = () => {
      p0.set(params.startX, params.startY, params.startZ);
      p1.set(params.midX, params.midY, params.midZ);
      p2.set(params.endX, params.endY, params.endZ);
    };
    syncCurve();

    return {
      update(_dt, context) {
        let u = context.time.t / params.duration;
        if (params.loop) {
          const cycle = u % 2;
          u = cycle <= 1 ? cycle : 2 - cycle;
        } else {
          u = Math.min(1, Math.max(0, u));
        }
        if (params.ease) u = u * u * (3 - 2 * u);
        u = Math.min(1, Math.max(0, evaluateCurve(params.progressCurve, u)));
        curve.getPoint(u, point);
        camera.position.copy(point);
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
        syncCurve();
      },
      dispose() {},
    };
  },
});
