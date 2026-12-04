import { describe, expect, it } from "vitest";
import { createSeededRandom, schemaDefaults, type Context } from "@gen-stage/contract";
import { colorGrade, evaluateColorGrade, type ColorGradeParams } from "./index";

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

const defaults = schemaDefaults(colorGrade.schema) as ColorGradeParams;

describe("effect-color-grade", () => {
  it("exposes schema defaults", () => {
    expect(defaults).toEqual({
      exposure: 0,
      contrast: 1,
      saturation: 1,
      temperature: 0,
      vignette: 0.2,
    });
  });

  it("keeps presets within the schema bounds", () => {
    const presets = colorGrade.presets ?? [];
    expect(presets.map((preset) => preset.id)).toEqual([
      "grade-neutral",
      "grade-warm-cinema",
      "grade-cool-noir",
    ]);
    for (const preset of presets) {
      const resolved = { ...defaults, ...preset.params };
      for (const [key, value] of Object.entries(resolved)) {
        const descriptor = colorGrade.schema[key as keyof ColorGradeParams];
        if (descriptor.type === "number" && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });

  it("grades deterministically", () => {
    const params: ColorGradeParams = { ...defaults, exposure: 0.4, contrast: 1.2, saturation: 1.3 };
    const a = evaluateColorGrade([0.2, 0.45, 0.8], [0.3, 0.7], params);
    const b = evaluateColorGrade([0.2, 0.45, 0.8], [0.3, 0.7], params);
    expect(a).toEqual(b);
  });

  it("applies exposure, contrast, saturation and temperature", () => {
    expect(evaluateColorGrade([0.25, 0.5, 0.75], [0.5, 0.5], defaults)).toEqual([0.25, 0.5, 0.75]);

    const brighter = evaluateColorGrade([0.25, 0.5, 0.75], [0.5, 0.5], { ...defaults, exposure: 1 });
    expect(brighter).toEqual([0.5, 1, 1.5]);

    const mono = evaluateColorGrade([0.2, 0.4, 0.8], [0.5, 0.5], { ...defaults, saturation: 0 });
    expect(mono[0]).toBeCloseTo(mono[1]);
    expect(mono[1]).toBeCloseTo(mono[2]);

    const warm = evaluateColorGrade([0.4, 0.4, 0.4], [0.5, 0.5], { ...defaults, temperature: 1 });
    const cool = evaluateColorGrade([0.4, 0.4, 0.4], [0.5, 0.5], { ...defaults, temperature: -1 });
    expect(warm[0]).toBeGreaterThan(cool[0]);
    expect(warm[2]).toBeLessThan(cool[2]);
  });

  it("darkens the corners without touching the center", () => {
    const center = evaluateColorGrade([1, 1, 1], [0.5, 0.5], { ...defaults, vignette: 1 });
    const corner = evaluateColorGrade([1, 1, 1], [0, 0], { ...defaults, vignette: 1 });
    expect(center).toEqual([1, 1, 1]);
    expect(corner[0]).toBeLessThan(center[0]);
  });

  it("rejects invalid parameters", () => {
    expect(() => colorGrade.create(makeCtx(), { ...defaults, contrast: -1 })).toThrow();
    expect(() => colorGrade.create(makeCtx(), { ...defaults, saturation: -0.1 })).toThrow();
    expect(() => colorGrade.create(makeCtx(), { ...defaults, vignette: 1.5 })).toThrow();
    expect(() => colorGrade.create(makeCtx(), { ...defaults, exposure: Number.NaN })).toThrow();
  });

  it("updates uniforms, validates changes and disposes", () => {
    const instance = colorGrade.create(makeCtx(), defaults);
    expect(instance.passes).toHaveLength(1);
    expect(instance.passes[0].fragmentShader).toContain("vec4 gsEffect(vec2 uv)");

    instance.setParams({ exposure: 0.5, contrast: 1.1 });
    expect(instance.passes[0].uniforms?.exposure.value).toBe(0.5);
    expect(instance.passes[0].uniforms?.contrast.value).toBe(1.1);

    expect(() => instance.setParams({ vignette: 2 })).toThrow();
    instance.dispose();
  });
});
