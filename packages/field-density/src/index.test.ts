import { describe, expect, it } from "vitest";
import { createSeededRandom, schemaDefaults, type Context } from "@gen-stage/contract";
import { evaluateDensity, fieldDensity, type DensityParams } from "./index";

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

const params: DensityParams = {
  shape: "radial",
  radius: 150,
  falloff: 2,
  scale: 0.02,
  seed: 1,
};

describe("field-density", () => {
  it("provides complete presets within the density schema", () => {
    const presets = fieldDensity.presets ?? [];
    expect(presets.map((preset) => preset.id)).toEqual([
      "density-core",
      "density-clouds",
      "density-strata",
    ]);
    for (const preset of presets) {
      const resolved = { ...schemaDefaults(fieldDensity.schema), ...preset.params };
      for (const [key, value] of Object.entries(resolved)) {
        const descriptor = fieldDensity.schema[key as keyof DensityParams];
        if (descriptor.type === "number" && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });

  it("is deterministic and bounded to [0, 1]", () => {
    const shapes: DensityParams["shape"][] = ["radial", "noise", "bands"];
    for (const shape of shapes) {
      for (const x of [-20, 0, 20]) {
        for (const y of [-20, 0, 20]) {
          for (const z of [-20, 0, 20]) {
            const a = evaluateDensity({ ...params, shape }, x, y, z);
            const b = evaluateDensity({ ...params, shape }, x, y, z);
            expect(a).toBe(b);
            expect(a).toBeGreaterThanOrEqual(0);
            expect(a).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it("peaks at the center and falls off with radial distance", () => {
    const center = evaluateDensity(params, 0, 0, 0);
    const near = evaluateDensity(params, 50, 0, 0);
    const far = evaluateDensity(params, 150, 0, 0);
    expect(center).toBeCloseTo(1);
    expect(far).toBeCloseTo(0);
    expect(near).toBeGreaterThan(far);
    expect(near).toBeLessThan(center);
  });

  it("produces non-constant noise density", () => {
    const a = evaluateDensity({ ...params, shape: "noise", scale: 0.05 }, 0, 0, 0);
    const b = evaluateDensity({ ...params, shape: "noise", scale: 0.05 }, 40, 0, 0);
    expect(a).not.toBe(b);
  });

  it("oscillates density along the vertical axis for the bands shape", () => {
    const banded: DensityParams = { ...params, shape: "bands", radius: 1e6, scale: 0.1 };
    const a = evaluateDensity(banded, 0, 12, 0);
    const b = evaluateDensity(banded, 0, 12 + Math.PI / banded.scale, 0);
    // Half a period flips the sine band, so the two values sum to ~1 (mask ≈ 1).
    expect(a + b).toBeCloseTo(1, 3);
    expect(b).not.toBeCloseTo(a, 3);
  });

  it("rejects invalid parameter combinations", () => {
    expect(() => fieldDensity.create(makeCtx(), { ...params, radius: 0 })).toThrow();
    expect(() => fieldDensity.create(makeCtx(), { ...params, falloff: -1 })).toThrow();
    expect(() => fieldDensity.create(makeCtx(), { ...params, scale: 0 })).toThrow();
    expect(() => fieldDensity.create(makeCtx(), { ...params, shape: "spiral" as DensityParams["shape"] }))
      .toThrow();
  });

  it("updates parameters and disposes", () => {
    const field = fieldDensity.create(makeCtx(), params);
    expect(field.sample(0, 0, 0, 0)).toBeCloseTo(1);

    field.setParams({ shape: "noise", scale: 0.05, seed: 12 });
    const noise = field.sample(3, 7, -2, 0);
    expect(noise).toBeGreaterThanOrEqual(0);
    expect(noise).toBeLessThanOrEqual(1);

    field.dispose();
  });

  it("keeps sampling deterministic across separately-created instances", () => {
    const a = fieldDensity.create(makeCtx(), { ...params, shape: "noise" });
    const b = fieldDensity.create(makeCtx(), { ...params, shape: "noise" });
    expect(a.sample(4, -2, 8, 0)).toEqual(b.sample(4, -2, 8, 0));
    a.dispose();
    b.dispose();
  });
});
