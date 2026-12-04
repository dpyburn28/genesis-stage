import { describe, expect, it } from "vitest";
import { createSeededRandom, type Context } from "@gen-stage/contract";
import { envelopeModulator } from "./index";

function makeCtx(): Context {
  return {
    renderer: null,
    camera: null,
    time: { t: 0, dt: 0 },
    fields: { get: () => undefined },
    random: createSeededRandom,
    resources: { track: <T>(r: T) => r, dispose() {} },
  };
}

describe("mod.envelope", () => {
  it("evaluates pulse, triangle, and sine waveforms in [0, 1]", () => {
    const pulse = envelopeModulator.create(makeCtx(), {
      shape: "pulse", rate: 1, phase: 0, duty: 0.4, smoothing: 0.2,
    });
    expect(pulse.value(0.05) as number).toBeGreaterThan(0);
    expect(pulse.value(0.6)).toBe(0);

    const tri = envelopeModulator.create(makeCtx(), {
      shape: "triangle", rate: 1, phase: 0, duty: 0.5, smoothing: 0,
    });
    expect(tri.value(0)).toBeCloseTo(0);
    expect(tri.value(0.5)).toBeCloseTo(1);
    expect(tri.value(0.75)).toBeCloseTo(0.5);

    const sine = envelopeModulator.create(makeCtx(), {
      shape: "sine", rate: 1, phase: 0, duty: 0.5, smoothing: 0,
    });
    expect(sine.value(0.25)).toBeCloseTo(1);
    expect(sine.value(0.75)).toBeCloseTo(0);
  });
});
