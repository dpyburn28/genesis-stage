import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom, defineField, type CompositionFile, type Context, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator } from "@gen-stage/runtime";
import { waterOcean, type WaterOceanParams } from "./index";

const params: WaterOceanParams = {
  seed: 42, size: 1000, resolution: 128, waterLevel: 10, waveHeight: 5,
  waveLength: 100, waveSpeed: 8, waveDirection: 0, windInfluence: 0.5,
  waveChoppiness: 0.65, waveSpread: 0.55, windSpeedResponse: 0.55,
  rippleStrength: 0.4, foamStrength: 0.3, shoreFoam: 0.5, shoreWidth: 12,
  waterColor: "#125b71", shallowColor: "#55b4ae", foamColor: "#e5f4ed",
  reflectionColor: "#a9cddd", reflectionStrength: 0.5,
  windField: "field.wind",
};

function context(fields = new RuntimeFields(), t = 0): Context {
  return {
    renderer: null, camera: new THREE.PerspectiveCamera(), time: { t, dt: 0 }, fields,
    random: createSeededRandom, resources: { track: (resource) => resource, dispose() {} },
  };
}

describe("water and ocean", () => {
  it("uses the resolved seed and keeps all presets within schema ranges", () => {
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const waves = waterOcean.generate(params, 123, services);
    expect(waterOcean.generate({ ...params, seed: 999 }, 123, services)).toEqual(waves);
    expect(waterOcean.generate(params, 124, services)).not.toEqual(waves);
    expect([...waves.phases, ...waves.angles].every(Number.isFinite)).toBe(true);
    for (const preset of [{ id: "default", params: {} }, ...(waterOcean.presets ?? [])]) {
      for (const [key, value] of Object.entries({ ...params, ...preset.params })) {
        const descriptor = waterOcean.schema[key as keyof WaterOceanParams];
        if ((descriptor.type === "number" || descriptor.type === "integer" || descriptor.type === "seed")
          && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });

  it("updates terrain samples over time and falls back when fields disappear", () => {
    const fields = new RuntimeFields();
    fields.set("field.height", { sample: (x, _y, z, t) => x + z + t });
    fields.set("field.wind", { sample: () => ({ x: 0, y: 0, z: 2 }) });
    fields.set("field.sun", { sample: () => ({
      direction: { x: 0, y: 2, z: 0 }, color: new THREE.Color("#ff8000"), intensity: 2,
    }) });
    const waves = waterOcean.generate(params, 123, { fields, random: createSeededRandom });
    const instance = waterOcean.create(waves, context(fields), params);
    const material = (instance.root as THREE.Mesh).material as THREE.ShaderMaterial;
    const uniforms = material.uniforms;
    const grid = uniforms.uHeightMap.value.image.data as Float32Array;
    expect(grid[0]).toBe(-1000);
    expect(grid[32 * 65 + 32]).toBe(0);
    expect(uniforms.uDirection.value.x).toBeCloseTo(Math.SQRT1_2);
    expect(uniforms.uDirection.value.y).toBeCloseTo(Math.SQRT1_2);
    expect(uniforms.uWindStrength.value).toBeGreaterThan(0.55);
    expect(uniforms.uSunDirection.value.y).toBe(1);
    expect(uniforms.uSunIntensity.value).toBe(2);
    instance.update?.(0, context(fields, 8));
    expect(grid[32 * 65 + 32]).toBe(8);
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
    const waves = waterOcean.generate(settings, 123, { fields, random: createSeededRandom });
    const instance = waterOcean.create(waves, context(fields), settings);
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
    const instance = waterOcean.create(
      waterOcean.generate(params, 123, { fields, random: createSeededRandom }),
      context(fields),
      params,
    );
    const uniforms = ((instance.root as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
    const direction = uniforms.uDirection.value.clone();
    const speed = uniforms.uWindStrength.value;
    instance.update?.(0, context(fields, 2));
    expect(uniforms.uDirection.value).toEqual(direction);
    expect(uniforms.uWindStrength.value).toBeCloseTo(speed);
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
});
