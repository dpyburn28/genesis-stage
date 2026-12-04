import { describe, expect, it } from "vitest";
import { createSeededRandom, type Context } from "@gen-stage/contract";
import { noiseModulator } from "./index";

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

describe("mod.noise", () => {
  it("produces deterministic scalar values in [0, 1]", () => {
    const a = noiseModulator.create(makeCtx(), { rate: 1, octaves: 3, seed: 42, vectorOutput: false });
    const b = noiseModulator.create(makeCtx(), { rate: 1, octaves: 3, seed: 42, vectorOutput: false });
    const v1 = a.value(1.37) as number;
    const v2 = b.value(1.37) as number;
    expect(v1).toBe(v2);
    expect(v1).toBeGreaterThanOrEqual(0);
    expect(v1).toBeLessThanOrEqual(1);
    a.dispose();
    b.dispose();
  });

  it("produces 3-element vector output when vectorOutput is enabled", () => {
    const mod = noiseModulator.create(makeCtx(), { rate: 0.5, octaves: 2, seed: 7, vectorOutput: true });
    const vec = mod.value(2.5) as number[];
    expect(Array.isArray(vec)).toBe(true);
    expect(vec).toHaveLength(3);
    for (const part of vec) {
      expect(part).toBeGreaterThanOrEqual(0);
      expect(part).toBeLessThanOrEqual(1);
    }
    expect(vec[0]).not.toBe(vec[1]);
    mod.dispose();
  });
});
