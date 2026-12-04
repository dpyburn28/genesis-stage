import { describe, expect, it } from "vitest";
import { createSeededRandom, schemaDefaults, type Context } from "@gen-stage/contract";
import { bloom, bloomContribution, type BloomParams } from "./index";

function makeCtx(): Context {
  return {
    renderer: null,
    camera: null,
    time: { t: 0, dt: 0 },
    fields: { get: () => undefined },
    random: createSeededRandom,
    resources: { track: <T>(resource: T) => resource, dispose() {} },
  };
}

const defaults = schemaDefaults(bloom.schema) as BloomParams;

describe("effect-bloom", () => {
  it("exposes schema defaults", () => {
    expect(defaults).toEqual({ threshold: 0.7, intensity: 0.6, radius: 2.5 });
  });

  it("keeps presets within the schema bounds", () => {
    const presets = bloom.presets ?? [];
    expect(presets.map((preset) => preset.id)).toEqual([
      "bloom-subtle",
      "bloom-dreamy",
      "bloom-neon",
    ]);
    for (const preset of presets) {
      const resolved = { ...defaults, ...preset.params };
      for (const [key, value] of Object.entries(resolved)) {
        const descriptor = bloom.schema[key as keyof BloomParams];
        if (descriptor.type === "number" && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });

  it("extracts highlights deterministically and only above the threshold", () => {
    const dim = bloomContribution([0.2, 0.2, 0.2], 0.5);
    expect(dim).toEqual([0, 0, 0]);

    const bright = bloomContribution([1, 1, 1], 0.5);
    const brightAgain = bloomContribution([1, 1, 1], 0.5);
    expect(bright).toEqual(brightAgain);
    expect(bright[0]).toBeCloseTo(0.5);
    expect(bright[1]).toBeCloseTo(0.5);
    expect(bright[2]).toBeCloseTo(0.5);

    const thresholded = bloomContribution([1, 1, 1], 1.5);
    expect(thresholded).toEqual([0, 0, 0]);
  });

  it("builds a separable bright-pass and composite pass", () => {
    const instance = bloom.create(makeCtx(), defaults);
    expect(instance.passes).toHaveLength(2);
    expect(instance.passes[0].fragmentShader).toContain("uniform float threshold;");
    expect(instance.passes[0].fragmentShader).not.toContain("gsOriginal");
    expect(instance.passes[1].fragmentShader).toContain("texture2D(gsOriginal, uv)");
    expect(instance.passes[1].fragmentShader).toContain("uniform float intensity;");
    instance.dispose();
  });

  it("rejects invalid parameters", () => {
    expect(() => bloom.create(makeCtx(), { ...defaults, threshold: -1 })).toThrow();
    expect(() => bloom.create(makeCtx(), { ...defaults, intensity: -0.1 })).toThrow();
    expect(() => bloom.create(makeCtx(), { ...defaults, radius: Number.NaN })).toThrow();
  });

  it("updates uniforms across passes, validates changes and disposes", () => {
    const instance = bloom.create(makeCtx(), defaults);
    instance.setParams({ threshold: 0.5, intensity: 1.2, radius: 4 });

    expect(instance.passes[0].uniforms?.threshold.value).toBe(0.5);
    expect(instance.passes[0].uniforms?.radius.value).toBe(4);
    expect(instance.passes[1].uniforms?.intensity.value).toBe(1.2);
    expect(instance.passes[1].uniforms?.radius.value).toBe(4);

    expect(() => instance.setParams({ intensity: 4 })).toThrow();
    instance.dispose();
  });
});
