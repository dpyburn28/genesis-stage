import { defineModulator } from "@gen-stage/contract";

export type EnvelopeShape = "sine" | "triangle" | "saw" | "square" | "pulse";

export interface EnvelopeModulatorParams {
  shape: EnvelopeShape;
  rate: number;
  phase: number;
  duty: number;
  smoothing: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (span <= 1e-6) return x >= edge1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - edge0) / span));
  return t * t * (3 - 2 * t);
}

export const envelopeModulator = defineModulator<EnvelopeModulatorParams>({
  id: "mod.envelope",
  apiVersion: 1,
  title: "Envelope",
  version: "1.0.0",
  role: "modulator",
  schema: {
    shape: {
      type: "enum",
      default: "pulse",
      options: ["sine", "triangle", "saw", "square", "pulse"],
      effect: "uniform",
    },
    rate: { type: "number", default: 0.5, min: 0, max: 20, step: 0.05, unit: "Hz", effect: "uniform" },
    phase: { type: "number", default: 0, min: -1, max: 1, step: 0.05, unit: "cycles", effect: "uniform" },
    duty: { type: "number", default: 0.3, min: 0.05, max: 0.95, step: 0.05, effect: "uniform" },
    smoothing: { type: "number", default: 0.2, min: 0, max: 1, step: 0.05, effect: "uniform" },
  },
  create(_ctx, params) {
    if (!Number.isFinite(params.rate) || params.rate < 0 || !Number.isFinite(params.phase)) {
      throw new Error("Envelope modulator requires non-negative rate and finite phase");
    }
    const duty = Math.min(0.95, Math.max(0.05, params.duty));
    const smoothing = Math.min(1, Math.max(0, params.smoothing));

    return {
      value(t: number): number {
        const raw = t * params.rate + params.phase;
        const u = raw - Math.floor(raw);
        switch (params.shape) {
          case "sine":
            return (Math.sin(2 * Math.PI * u) + 1) / 2;
          case "triangle":
            return u < 0.5 ? u * 2 : 2 - u * 2;
          case "saw":
            return u;
          case "square": {
            const edge = smoothing * 0.15;
            if (edge <= 1e-5) return u < duty ? 1 : 0;
            const rise = smoothstep(0, edge, u);
            const fall = 1 - smoothstep(Math.max(0, duty - edge), duty, u);
            return Math.min(rise, fall);
          }
          case "pulse":
          default: {
            if (u >= duty) return 0;
            const norm = u / duty;
            const attack = Math.max(0.02, smoothing * 0.5);
            if (norm < attack) return smoothstep(0, attack, norm);
            return 1 - smoothstep(attack, 1, norm);
          }
        }
      },
      dispose() {},
    };
  },
});
