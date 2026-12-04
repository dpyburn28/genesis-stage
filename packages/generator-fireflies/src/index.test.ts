import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom, type CompositionFile, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator } from "@gen-stage/runtime";
import { fireflies, type FireflyParams } from "./index";

const params: FireflyParams = {
  seed: 31, count: 40, area: 600, altitude: 90, height: 160, drift: 20,
  driftRate: 0.18, pulseRate: 0.35, synchronization: 0, glowSize: 18,
  brightness: 0.9, color: "#e9f88a",
};

describe("fireflies", () => {
  it("uses the resolved seed to produce repeatable positions and phases", () => {
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const first = fireflies.generate(params, 123, services);
    expect(first.positions).toHaveLength(params.count * 3);
    expect(first.phases).toHaveLength(params.count);
    expect(first.driftPhases).toHaveLength(params.count);
    expect(fireflies.generate({ ...params, seed: 99 }, 123, services)).toEqual(first);
    expect(fireflies.generate(params, 124, services)).not.toEqual(first);
  });

  it("updates live controls and time without rebuilding and disposes resources", () => {
    const registry = new DefinitionRegistry();
    registry.register(fireflies);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "flies", definition: "fireflies", params: { count: 10 } }],
    });
    const container = scene.children[0] as THREE.Group;
    const points = container.children[0] as THREE.Points;
    const material = points.material as THREE.ShaderMaterial;
    const geometryDispose = vi.spyOn(points.geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    runtime.setElementParams("flies", { synchronization: 1, brightness: 0, color: "#ff0000", glowSize: 25 });
    expect(container.children[0]).toBe(points);
    expect(material.uniforms.uSynchronization.value).toBe(1);
    expect(material.uniforms.uBrightness.value).toBe(0);
    expect(material.uniforms.uColor.value.getHexString()).toBe("ff0000");
    expect(material.uniforms.uGlowSize.value).toBe(25);
    runtime.clock.set(3);
    runtime.update();
    expect(material.uniforms.uTime.value).toBe(3);
    runtime.setElementParams("flies", { count: 20 });
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
    const replacement = container.children[0] as THREE.Points;
    expect(replacement.geometry.getAttribute("position").count).toBe(20);
    const replacementDispose = vi.spyOn(replacement.geometry, "dispose");
    runtime.dispose();
    expect(replacementDispose).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
  });

  it("restores score-driven brightness and time after a backward seek", () => {
    const registry = new DefinitionRegistry();
    registry.register(fireflies);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "flies", definition: "fireflies", params: { count: 10 } }],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 10,
      tracks: [{ target: "flies.brightness", keys: [[0, 0, "linear"], [10, 1, "linear"]] }], cues: [],
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    function seek(t: number): THREE.ShaderMaterial {
      runtime.applyScore(evaluator, t);
      runtime.clock.set(t);
      runtime.update();
      return ((scene.children[0] as THREE.Group).children[0] as THREE.Points).material as THREE.ShaderMaterial;
    }
    expect(seek(3).uniforms.uBrightness.value).toBeCloseTo(0.3);
    expect(seek(8).uniforms.uBrightness.value).toBeCloseTo(0.8);
    const restored = seek(3);
    expect(restored.uniforms.uBrightness.value).toBeCloseTo(0.3);
    expect(restored.uniforms.uTime.value).toBe(3);
    evaluator.dispose();
    runtime.dispose();
  });
});
