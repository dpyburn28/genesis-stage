import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom, type CompositionFile, type Context, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator } from "@gen-stage/runtime";
import { rain, type RainParams } from "./index";

const params: RainParams = {
  seed: 42, capacity: 100, density: 1, fieldSize: 100, volumeHeight: 100, baseHeight: 10,
  fallSpeed: 50, streakLength: 10, windInfluence: 2, opacity: 0.55, color: "#c5d9ec",
  windField: "field.wind",
};

function context(fields: RuntimeFields, t = 0): Context {
  return {
    renderer: null, camera: null, time: { t, dt: 0 }, fields,
    random: createSeededRandom, resources: { track: (resource) => resource, dispose() {} },
  };
}

function positions(root: THREE.LineSegments): number[] {
  return Array.from(root.geometry.getAttribute("position").array);
}

describe("rain", () => {
  it("uses the resolved seed to generate repeatable drops", () => {
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const drops = rain.generate(params, 123, services);
    expect(drops).toHaveLength(params.capacity);
    expect(rain.generate({ ...params, seed: 99 }, 123, services)).toEqual(drops);
    expect(rain.generate(params, 124, services)).not.toEqual(drops);
  });

  it("falls vertically without wind and stays in the configured volume", () => {
    const fields = new RuntimeFields();
    const drops = rain.generate(params, 123, { fields, random: createSeededRandom });
    const instance = rain.create(drops, context(fields), params);
    const root = instance.root as THREE.LineSegments;
    instance.update?.(0, context(fields, 3));
    const data = positions(root);
    for (let i = 0; i < data.length; i += 6) {
      expect(data[i]).toBe(data[i + 3]);
      expect(data[i + 2]).toBe(data[i + 5]);
      expect(Math.abs(data[i])).toBeLessThanOrEqual(50);
      expect(Math.abs(data[i + 2])).toBeLessThanOrEqual(50);
      expect(data[i + 1]).toBeGreaterThanOrEqual(data[i + 4]);
      expect(data[i + 1]).toBeLessThanOrEqual(110);
      expect(data[i + 4]).toBeGreaterThanOrEqual(10);
    }
    instance.dispose();
  });

  it("leans with wind and reproduces positions after seeking", () => {
    const fields = new RuntimeFields();
    fields.set("field.wind", { sample: (_x, _y, _z, t) => ({ x: 8 + t, y: 0, z: 0 }) });
    const drops = rain.generate(params, 123, { fields, random: createSeededRandom });
    const instance = rain.create(drops, context(fields), params);
    const root = instance.root as THREE.LineSegments;
    instance.update?.(0, context(fields, 3));
    const first = positions(root);
    expect(first[3]).toBeGreaterThan(first[0]);
    instance.update?.(0, context(fields, 8));
    expect(positions(root)).not.toEqual(first);
    instance.update?.(0, context(fields, 3));
    expect(positions(root)).toEqual(first);
    instance.setParams({ windInfluence: 0 });
    expect(positions(root)[3]).toBe(positions(root)[0]);
    instance.dispose();
  });

  it("updates density and appearance live and disposes resources", () => {
    const registry = new DefinitionRegistry();
    registry.register(rain);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "rain", definition: "rain", params: { capacity: 100, density: 1 } }],
    });
    const container = scene.children[0] as THREE.Group;
    const root = container.children[0] as THREE.LineSegments;
    const material = root.material as THREE.LineBasicMaterial;
    const geometryDispose = vi.spyOn(root.geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    runtime.setElementParams("rain", { density: 0, opacity: 0.2, color: "#ff0000" });
    expect(root.geometry.drawRange.count).toBe(0);
    expect(material.opacity).toBe(0.2);
    expect(material.color.getHexString()).toBe("ff0000");
    runtime.setElementParams("rain", { density: 0.5 });
    expect(root.geometry.drawRange.count).toBe(100);
    runtime.dispose();
    expect(scene.children).toHaveLength(0);
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
  });

  it("reconstructs score-driven density and positions after a backward seek", () => {
    const registry = new DefinitionRegistry();
    registry.register(rain);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "rain", definition: "rain", params: { capacity: 100 } }],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 10,
      tracks: [{ target: "rain.density", keys: [[0, 0, "linear"], [10, 1, "linear"]] }], cues: [],
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    function seek(t: number): THREE.LineSegments {
      runtime.applyScore(evaluator, t);
      runtime.clock.set(t);
      runtime.update();
      return (scene.children[0] as THREE.Group).children[0] as THREE.LineSegments;
    }
    const first = seek(3);
    const visible = first.geometry.drawRange.count;
    const data = positions(first).slice(0, visible * 3);
    expect(visible).toBe(60);
    expect(seek(8).geometry.drawRange.count).toBe(160);
    const restored = seek(3);
    expect(restored.geometry.drawRange.count).toBe(visible);
    expect(positions(restored).slice(0, visible * 3)).toEqual(data);
    evaluator.dispose();
    runtime.dispose();
  });
});
