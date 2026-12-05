import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom, defineField, type CompositionFile, type Context, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator } from "@gen-stage/runtime";
import {
  buildWaterWaves,
  waterHeightAt,
  waterOcean,
  waterOceanGenerator,
  type WaterOceanParams,
  type WaterWaves,
} from "./index";

const params: WaterOceanParams = {
  seed: 42,
  size: 1000,
  resolution: 128,
  waterLevel: 10,
  seaState: "moderate",
  waveCount: 24,
  waveHeight: 8,
  waveLength: 100,
  waveSpeed: 8,
  waveDirection: 0,
  windInfluence: 0.5,
  waveChoppiness: 0.6,
  waveSpread: 0.55,
  windSpeedResponse: 0.55,
  rippleStrength: 0.4,
  foamStrength: 0.3,
  shoreFoam: 0.5,
  shoreWidth: 12,
  translucency: 0.75,
  shallowFade: 8,
  depthFade: 18,
  sunGlitter: 0.5,
  waterColor: "#125b71",
  shallowColor: "#55b4ae",
  foamColor: "#e5f4ed",
  reflectionColor: "#a9cddd",
  skyZenithColor: "#3f7fb5",
  skyHorizonColor: "#c3d9e6",
  reflectionStrength: 0.5,
  specularPower: 220,
  windField: "field.wind",
};

function context(fields = new RuntimeFields(), t = 0): Context {
  return {
    renderer: null, camera: new THREE.PerspectiveCamera(), time: { t, dt: 0 }, fields,
    random: createSeededRandom, resources: { track: (resource) => resource, dispose() {} },
  };
}

describe("water and ocean", () => {
  it("builds a deterministic seeded spectrum and keeps presets in range", () => {
    const first = buildWaterWaves(params, createSeededRandom(123));
    expect(buildWaterWaves(params, createSeededRandom(123))).toEqual(first);
    expect(buildWaterWaves(params, createSeededRandom(124))).not.toEqual(first);
    expect(first.count).toBe(params.waveCount);
    expect([...first.packed].every(Number.isFinite)).toBe(true);

    const amplitude = first.waves.reduce((sum, wave) => sum + wave.amplitude, 0);
    expect(amplitude).toBeCloseTo(1, 5);

    for (const preset of [{ id: "default", params: {} }, ...(waterOcean.presets ?? [])]) {
      for (const [key, value] of Object.entries({ ...params, ...preset.params })) {
        const descriptor = (waterOcean.schema as Record<string, { type: string; min?: number; max?: number }>)[key];
        if (descriptor && (descriptor.type === "number" || descriptor.type === "integer" || descriptor.type === "seed")
          && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });

  it("evaluates the Gerstner height with the expected phase", () => {
    const waves: WaterWaves = {
      count: 1,
      packed: new Float32Array([0, 1, 1, 0]),
      waves: [{ angleOffset: 0, wavelengthRatio: 1, amplitude: 1, phase: 0 }],
    };
    const motion = { direction: [1, 0] as [number, number], windRate: 1 };
    const staticParams = { ...params, waveHeight: 2, waveLength: 100, waveSpeed: 0, waterLevel: 5 };
    expect(waterHeightAt(0, 0, 0, staticParams, waves, motion)).toBeCloseTo(5);
    expect(waterHeightAt(25, 0, 0, staticParams, waves, motion)).toBeCloseTo(7);
    expect(waterHeightAt(50, 0, 0, staticParams, waves, motion)).toBeCloseTo(5);
    expect(waterHeightAt(75, 0, 0, staticParams, waves, motion)).toBeCloseTo(3);
  });

  it("uses the resolved seed for the fallback wave set", () => {
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const waves = waterOceanGenerator.generate(params, 123, services);
    expect(waterOceanGenerator.generate({ ...params, seed: 999 }, 123, services)).toEqual(waves);
    expect(waterOceanGenerator.generate(params, 124, services)).not.toEqual(waves);
  });

  it("updates terrain samples over time and falls back when fields disappear", () => {
    const fields = new RuntimeFields();
    fields.set("field.height", { sample: (x, _y, z, t) => x + z + t });
    fields.set("field.wind", { sample: () => ({ x: 0, y: 0, z: 2 }) });
    fields.set("field.sun", { sample: () => ({
      direction: { x: 0, y: 2, z: 0 }, color: new THREE.Color("#ff8000"), intensity: 2,
    }) });
    const waves = waterOceanGenerator.generate(params, 123, { fields, random: createSeededRandom });
    const instance = waterOceanGenerator.create(waves, context(fields), params);
    const material = (instance.root as THREE.Mesh).material as THREE.ShaderMaterial;
    const uniforms = material.uniforms;
    const grid = uniforms.uHeightMap.value.image.data as Float32Array;
    expect(grid[0]).toBe(-1000);
    expect(grid[64 * 129 + 64]).toBe(0);
    expect(uniforms.uDirection.value.x).toBeCloseTo(Math.SQRT1_2);
    expect(uniforms.uDirection.value.y).toBeCloseTo(Math.SQRT1_2);
    expect(uniforms.uWindRate.value).toBeGreaterThan(0.5);
    expect(uniforms.uWindRate.value).toBeLessThan(1.5);
    expect(uniforms.uSunDirection.value.y).toBe(1);
    expect(uniforms.uSunIntensity.value).toBe(2);
    instance.update?.(0, context(fields, 8));
    expect(grid[64 * 129 + 64]).toBe(8);
    expect(uniforms.uTime.value).toBe(8);
    fields.clear();
    instance.update?.(0, context(fields, 3));
    expect(uniforms.uHasHeight.value).toBe(0);
    expect(uniforms.uDirection.value.toArray()).toEqual([1, 0]);
    expect(uniforms.uSunIntensity.value).toBe(1);
    instance.dispose();
  });

  it("handles zero and opposing wind and clamps wavelength to mesh spacing", () => {
    const fields = new RuntimeFields();
    fields.set("field.wind", { sample: () => ({ x: -1, y: 0, z: 0 }) });
    const settings = { ...params, size: 3000, resolution: 32, waveLength: 20, windInfluence: 0.5 };
    const waves = waterOceanGenerator.generate(settings, 123, { fields, random: createSeededRandom });
    const instance = waterOceanGenerator.create(waves, context(fields), settings);
    const uniforms = ((instance.root as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
    expect(uniforms.uDirection.value.toArray()).toEqual([1, 0]);
    expect(uniforms.uWaveLength.value).toBe(375);
    fields.set("field.wind", { sample: () => ({ x: 0, y: 0, z: 0 }) });
    instance.update?.(0, context(fields));
    expect(uniforms.uDirection.value.toArray()).toEqual([1, 0]);
    instance.dispose();
  });

  it("uses stable field heading and wind energy instead of rotating the wave set", () => {
    const fields = new RuntimeFields();
    let angle = 0;
    fields.set("field.wind", {
      metadata: { directionDegrees: 90 },
      sample: () => {
        const value = angle * 0.5;
        angle += 1;
        return { x: 20 * Math.cos(value), y: 0, z: 20 * Math.sin(value) };
      },
    });
    const instance = waterOceanGenerator.create(
      waterOceanGenerator.generate(params, 123, { fields, random: createSeededRandom }),
      context(fields),
      params,
    );
    const uniforms = ((instance.root as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
    const direction = uniforms.uDirection.value.clone();
    const rate = uniforms.uWindRate.value;
    instance.update?.(0, context(fields, 2));
    expect(uniforms.uDirection.value).toEqual(direction);
    expect(uniforms.uWindRate.value).toBeCloseTo(rate);
    expect(Math.abs(uniforms.uDirection.value.y)).toBeGreaterThan(0.7);
    instance.dispose();
  });

  it("updates uniforms in place, rebuilds resolution and disposes resources", () => {
    const registry = new DefinitionRegistry();
    registry.register(waterOcean);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "water", definition: "water-ocean", params: {} }],
    });
    const container = scene.children[0] as THREE.Group;
    const mesh = container.children[0] as THREE.Mesh;
    const material = mesh.material as THREE.ShaderMaterial;
    const texture = material.uniforms.uHeightMap.value as THREE.DataTexture;
    const geometryDispose = vi.spyOn(mesh.geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    const textureDispose = vi.spyOn(texture, "dispose");
    runtime.setElementParams("water", { size: 600, waveHeight: 11, waterColor: "#ff0000" });
    expect(container.children[0]).toBe(mesh);
    expect(mesh.scale.x).toBe(600);
    expect(material.uniforms.uWaveHeight.value).toBe(11);
    expect(material.uniforms.uWaterColor.value.getHexString()).toBe("ff0000");
    runtime.setElementParams("water", { resolution: 64 });
    expect(container.children[0]).not.toBe(mesh);
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
    expect(textureDispose).toHaveBeenCalledOnce();
    runtime.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it("restores score-driven wave state after an offline backward seek", () => {
    const registry = new DefinitionRegistry();
    registry.register(waterOcean);
    registry.register(defineField({
      id: "field.test-height", apiVersion: 1, title: "Test height", version: "1",
      role: "field", schema: {}, provides: ["field.height"], checkpointStateless: true,
      create: () => ({ sample: (_x: number, _y: number, _z: number, t: number) => t, setParams() {}, dispose() {} }),
    }));
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [
        { id: "height", definition: "field.test-height", params: {} },
        { id: "water", definition: "water-ocean", params: {} },
      ],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 10,
      tracks: [{ target: "water.waveHeight", keys: [[0, 2, "linear"], [10, 12, "linear"]] }],
      cues: [],
    };
    runtime.load(composition, [], "offline");
    runtime.clock.set(2);
    runtime.update();
    expect(runtime.ctx.mode).toBe("offline");
    expect(((((scene.children[0] as THREE.Group).children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uHeightMap.value.image.data as Float32Array)[0]).toBe(2);
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    function seek(t: number): number[] {
      runtime.applyScore(evaluator, t);
      runtime.clock.set(t);
      runtime.update();
      const uniforms = (((scene.children[0] as THREE.Group).children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
      return [uniforms.uTime.value, uniforms.uWaveHeight.value, uniforms.uHeightMap.value.image.data[0]];
    }
    const first = seek(3);
    expect(first).toEqual([3, 5, 3]);
    seek(8);
    expect(seek(3)).toEqual(first);
    evaluator.dispose();
    runtime.dispose();
  });

  it("fades shallow water with depth-driven translucency", () => {
    const fields = new RuntimeFields();
    const waves = waterOceanGenerator.generate(params, 123, { fields, random: createSeededRandom });
    const instance = waterOceanGenerator.create(waves, context(fields), params);
    const material = (instance.root as THREE.Mesh).material as THREE.ShaderMaterial;
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.uniforms.uTranslucency.value).toBe(params.translucency);
    expect(material.uniforms.uShallowFade.value).toBe(params.shallowFade);
    instance.setParams({ translucency: 0.2, shallowFade: 4 });
    expect(material.uniforms.uTranslucency.value).toBe(0.2);
    expect(material.uniforms.uShallowFade.value).toBe(4);
    instance.dispose();
  });
});
