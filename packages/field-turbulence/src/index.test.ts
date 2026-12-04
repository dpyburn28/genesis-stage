import { describe, expect, it } from "vitest";
import { createSeededRandom, schemaDefaults, type Context } from "@gen-stage/contract";
import {
  computeTurbulenceSeedOffsets,
  evaluateTurbulence,
  fieldTurbulence,
  turbulenceShaderChunk,
  type TurbulenceParams,
} from "./index";

const params: TurbulenceParams = {
  scale: 0.02,
  strength: 12,
  speed: 1,
  octaves: 3,
  seed: 1,
};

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

describe("field-turbulence", () => {
  it("provides complete presets within the turbulence schema", () => {
    const presets = fieldTurbulence.presets ?? [];
    expect(presets.map((preset) => preset.id)).toEqual([
      "turbulence-calm",
      "turbulence-breeze",
      "turbulence-storm",
    ]);
    for (const preset of presets) {
      const resolved = { ...schemaDefaults(fieldTurbulence.schema), ...preset.params };
      for (const [key, value] of Object.entries(resolved)) {
        const descriptor = fieldTurbulence.schema[key as keyof TurbulenceParams];
        if (descriptor.type === "number" && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });

  it("is deterministic and finite at grid positions and times", () => {
    for (const x of [-20, 0, 20]) {
      for (const y of [-5, 0, 5]) {
        for (const z of [-20, 0, 20]) {
          const a = evaluateTurbulence(params, x, y, z, 1);
          const b = evaluateTurbulence(params, x, y, z, 1);
          expect(a).toEqual(b);
          expect(Number.isFinite(a.x + a.y + a.z)).toBe(true);
        }
      }
    }
  });

  it("returns a non-zero vector for non-zero strength", () => {
    const sample = evaluateTurbulence(params, 3, 7, -4, 2);
    expect(Math.hypot(sample.x, sample.y, sample.z)).toBeGreaterThan(0);
  });

  it("scales turbulence magnitude with strength", () => {
    const weak = evaluateTurbulence({ ...params, strength: 2 }, 1, 2, 3, 0);
    const strong = evaluateTurbulence({ ...params, strength: 20 }, 1, 2, 3, 0);
    expect(Math.hypot(strong.x, strong.y, strong.z))
      .toBeCloseTo(Math.hypot(weak.x, weak.y, weak.z) * 10, 8);
  });

  it("exports a GLSL chunk with the CPU-facing entry function and uniforms", () => {
    expect(turbulenceShaderChunk.name).toBe("turbulence-default");
    expect(turbulenceShaderChunk.entry).toBe("gsTurbulenceEvaluate");
    expect(turbulenceShaderChunk.source).toContain("gsTurbulenceEvaluate");
    expect(turbulenceShaderChunk.source).toContain("gsTurbNoise3");
    expect(turbulenceShaderChunk.source).toContain("gsTurbFbm3");
    expect(turbulenceShaderChunk.source).toContain("u_turbScale");
    expect(turbulenceShaderChunk.source).toContain("u_turbOctaves");
  });

  it("rejects invalid parameter combinations", () => {
    expect(() => fieldTurbulence.create(makeCtx(), { ...params, scale: 0 })).toThrow();
    expect(() => fieldTurbulence.create(makeCtx(), { ...params, strength: -1 })).toThrow();
    expect(() => fieldTurbulence.create(makeCtx(), { ...params, octaves: 0 })).toThrow();
    expect(() => fieldTurbulence.create(makeCtx(), { ...params, octaves: 2.5 })).toThrow();
  });

  it("creates a field, updates uniforms, and disposes", () => {
    const ctx = makeCtx();
    const field = fieldTurbulence.create(ctx, params);

    expect(field.shader?.uniforms?.u_turbScale).toEqual({ value: 0.02 });
    expect(field.shader?.uniforms?.u_turbStrength).toEqual({ value: 12 });
    expect(field.shader?.uniforms?.u_turbOctaves).toEqual({ value: 3 });

    field.setParams({ strength: 0 });
    expect(field.shader?.uniforms?.u_turbStrength).toEqual({ value: 0 });
    field.setParams({ scale: 0.05, octaves: 5 });
    expect(field.shader?.uniforms?.u_turbScale).toEqual({ value: 0.05 });
    expect(field.shader?.uniforms?.u_turbOctaves).toEqual({ value: 5 });

    field.setParams({ seed: 99 });
    const offsets = computeTurbulenceSeedOffsets(99);
    expect(field.shader?.uniforms?.u_turbOffset1X).toEqual({ value: offsets.o1[0] });
    expect(field.shader?.uniforms?.u_turbOffset2Y).toEqual({ value: offsets.o2[1] });
    expect(field.shader?.uniforms?.u_turbOffset3Z).toEqual({ value: offsets.o3[2] });

    ctx.time.t = 2.5;
    field.update?.(0, ctx);
    expect(field.shader?.uniforms?.u_turbTime).toEqual({ value: 2.5 });

    const sample = field.sample(0, 1, 0, 0);
    expect(Number.isFinite(sample.x + sample.y + sample.z)).toBe(true);

    field.dispose();
  });

  it("keeps sampling deterministic across separately-created instances", () => {
    const a = fieldTurbulence.create(makeCtx(), params);
    const b = fieldTurbulence.create(makeCtx(), params);
    expect(a.sample(4, -2, 8, 1.5)).toEqual(b.sample(4, -2, 8, 1.5));
    a.dispose();
    b.dispose();
  });
});
