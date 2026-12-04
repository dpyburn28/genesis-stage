import { describe, expect, it } from "vitest";
import { createSeededRandom, schemaDefaults, type Context } from "@gen-stage/contract";
import {
  evaluateWindCpu,
  evaluateWindGpuMirror,
  fieldWind,
  windShaderChunk,
  type WindParams,
} from "./index";

const params: WindParams = {
  direction: 45,
  speed: 1.8,
  strength: 12,
  waveFreq: 0.019,
  waveHarmonics: true,
  roughnessLength: 0.05,
  referenceHeight: 200,
  gustStrength: 18,
  gustSpeed: 3,
  gustScale: 0.003,
  gustSharpness: 2,
  gustTemporality: 0.3,
  shear: true,
  shearAngle: 25,
  shearHeight: 150,
  turbulence: 3,
  turbOctaves: 5,
  turbLacunarity: 2.1,
  turbGain: 0.55,
  turbBaseFreq: 0.005,
  turbTimeScale: 1,
  turbWindCoupling: 0.7,
  verticalStrength: 0.15,
  boundaryLayer: true,
};

describe("field-wind", () => {
  it("provides complete presets within the wind schema", () => {
    const presets = fieldWind.presets ?? [];
    expect(presets.map((preset) => preset.id)).toEqual([
      "wind-calm",
      "wind-breeze",
      "wind-gusty",
      "wind-storm",
    ]);
    for (const preset of presets) {
      const resolved = { ...schemaDefaults(fieldWind.schema), ...preset.params };
      for (const [key, value] of Object.entries(resolved)) {
        const descriptor = fieldWind.schema[key as keyof WindParams];
        if (descriptor.type === "number" && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });

  it("is deterministic at grid positions and times", () => {
    for (const x of [-20, 0, 20]) {
      for (const z of [-20, 0, 20]) {
        const a = evaluateWindCpu(params, x, 2, z, 1);
        const b = evaluateWindCpu(params, x, 2, z, 1);
        expect(a).toEqual(b);
        expect(Number.isFinite(a.x + a.y + a.z)).toBe(true);
      }
    }
  });

  it("exports a GLSL chunk with a CPU-facing function name", () => {
    expect(windShaderChunk.name).toBe("wind-default");
    expect(windShaderChunk.entry).toBe("gsWindEvaluate");
    expect(windShaderChunk.source).toContain("gsWindEvaluate");
    expect(windShaderChunk.source).toContain("gsWindTurbulence");
    expect(windShaderChunk.source).toContain("u_gustTemporality");
    expect(windShaderChunk.source).toContain("u_shearAngle");
  });

  it("keeps the CPU and shader-equation mirror aligned across the full wind model", () => {
    const parameterSets: WindParams[] = [
      params,
      {
        ...params,
        direction: 220,
        speed: 0,
        strength: 0,
        gustStrength: 6,
        gustScale: 0.012,
        gustSharpness: 3.2,
        gustTemporality: 0,
        shear: false,
        turbulence: 8,
        turbOctaves: 4,
        turbTimeScale: 0,
        verticalStrength: 0.8,
        boundaryLayer: false,
      },
    ];

    for (const params of parameterSets) {
      for (const x of [-35, 0, 27.5]) {
        for (const y of [0.1, 2, 75]) {
          for (const z of [-18, 0, 42]) {
            for (const t of [0, 0.5, 3]) {
              const cpu = evaluateWindCpu(params, x, y, z, t);
              const gpu = evaluateWindGpuMirror(params, x, y, z, t);
              expect(gpu.x).toBeCloseTo(cpu.x, 8);
              expect(gpu.y).toBeCloseTo(cpu.y, 8);
              expect(gpu.z).toBeCloseTo(cpu.z, 8);
            }
          }
        }
      }
    }
  });

  it("exposes configured direction independently of animated wind samples", () => {
    const ctx: Context = {
      renderer: null,
      camera: null,
      time: { t: 0, dt: 0 },
      fields: { get: () => undefined },
      random: createSeededRandom,
      resources: { track: (resource) => resource, dispose() {} },
    };
    const wind = fieldWind.create(ctx, params);

    expect(wind.metadata?.directionDegrees).toBe(45);
    const firstSample = wind.sample(0, 1, 0, 0);
    const laterSample = wind.sample(0, 1, 0, 2);
    expect(laterSample).not.toEqual(firstSample);
    expect(wind.metadata?.directionDegrees).toBe(45);

    wind.setParams({ strength: 0 });
    expect(wind.metadata?.directionDegrees).toBe(45);
    wind.setParams({ direction: 120 });
    expect(wind.metadata?.directionDegrees).toBe(120);
    expect(wind.shader?.uniforms?.u_windStrength).toEqual({ value: 0 });
    expect(wind.shader?.uniforms?.u_windDirection).toEqual({ value: 120 });
    wind.setParams({ shear: false, gustSpeed: 4.5, turbOctaves: 3 });
    expect(wind.shader?.uniforms?.u_shear).toEqual({ value: 0 });
    expect(wind.shader?.uniforms?.u_gustSpeed).toEqual({ value: 4.5 });
    expect(wind.shader?.uniforms?.u_turbOctaves).toEqual({ value: 3 });
    ctx.time.t = 3.5;
    wind.update?.(0, ctx);
    expect(wind.shader?.uniforms?.u_windTime).toEqual({ value: 3.5 });
    wind.dispose();
  });

  it("applies height-dependent shear and configurable boundary-layer roughness", () => {
    const base = evaluateWindCpu({ ...params, strength: 12, gustStrength: 0, turbulence: 0 }, 0, 0, 0, 0);
    const aloft = evaluateWindCpu({ ...params, strength: 12, gustStrength: 0, turbulence: 0 }, 0, 150, 0, 0);
    expect(aloft.x).not.toBeCloseTo(base.x);
    expect(aloft.z).not.toBeCloseTo(base.z);

    const noBoundary = evaluateWindCpu(
      { ...params, boundaryLayer: false, shear: false, gustStrength: 0, turbulence: 0 },
      0,
      0,
      0,
      0,
    );
    expect(Math.hypot(noBoundary.x, noBoundary.z)).toBeGreaterThan(0);
  });

  it("does not apply below-ground shear", () => {
    const surfaceParams = {
      ...params,
      gustStrength: 0,
      turbulence: 0,
    };
    expect(evaluateWindCpu(surfaceParams, 5, -10, 7, 1))
      .toEqual(evaluateWindCpu(surfaceParams, 5, 0, 7, 1));
  });
});
