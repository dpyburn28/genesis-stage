import { defineModulator } from "@gen-stage/contract";

export interface NoiseModulatorParams {
  rate: number;
  octaves: number;
  seed: number;
  vectorOutput: boolean;
}

function hash1D(index: number, seedOffset: number): number {
  const x = Math.sin(index * 127.1 + seedOffset * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function valueNoise1D(t: number, seedOffset: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1D(i, seedOffset);
  const b = hash1D(i + 1, seedOffset);
  return a + (b - a) * u;
}

function fbm1D(t: number, octaves: number, seedOffset: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o += 1) {
    sum += amp * valueNoise1D(t * freq, seedOffset + o * 19.37);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return norm > 0 ? sum / norm : 0.5;
}

export const noiseModulator = defineModulator<NoiseModulatorParams>({
  id: "mod.noise",
  apiVersion: 1,
  title: "Noise",
  version: "1.0.0",
  role: "modulator",
  schema: {
    rate: { type: "number", default: 0.5, min: 0, max: 20, step: 0.05, unit: "Hz", effect: "uniform" },
    octaves: { type: "integer", default: 2, min: 1, max: 5, effect: "uniform" },
    seed: { type: "seed", default: 1, effect: "uniform" },
    vectorOutput: { type: "boolean", label: "Vector3 output", default: false, effect: "uniform" },
  },
  create(ctx, params) {
    if (!Number.isFinite(params.rate) || params.rate < 0 || !Number.isInteger(params.octaves) || params.octaves < 1) {
      throw new Error("Noise modulator requires non-negative rate and positive integer octaves");
    }
    const rng = ctx.random(params.seed);
    const offset0 = rng.next() * 1000;
    const offset1 = rng.next() * 1000 + 37.1;
    const offset2 = rng.next() * 1000 + 91.7;

    return {
      value(t: number): number | number[] {
        const phase = t * params.rate;
        if (params.vectorOutput) {
          return [
            fbm1D(phase, params.octaves, offset0),
            fbm1D(phase, params.octaves, offset1),
            fbm1D(phase, params.octaves, offset2),
          ];
        }
        return fbm1D(phase, params.octaves, offset0);
      },
      dispose() {},
    };
  },
});
