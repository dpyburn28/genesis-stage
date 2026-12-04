import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom, type CompositionFile, type Context, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator } from "@gen-stage/runtime";
import { fogBanks, type FogBanksParams } from "./index";

const params: FogBanksParams = {
  seed: 71, bankCount: 4, area: 200, bankSize: 40, bankHeight: 20,
  altitude: 10, density: 0.5, softness: 0.7, driftSpeed: 3,
  driftDirection: 0, windInfluence: 0.5, turbulence: 0.2, color: "#dbe4e8",
  windField: "field.wind",
};

function context(fields = new RuntimeFields(), t = 0): Context {
  return {
    renderer: null,
    camera: new THREE.PerspectiveCamera(),
    time: { t, dt: 0 },
    fields,
    random: createSeededRandom,
    resources: { track: (resource) => resource, dispose() {} },
  };
}

function matrices(root: THREE.InstancedMesh): number[][] {
  const matrix = new THREE.Matrix4();
  return Array.from({ length: root.count }, (_, index) => {
    root.getMatrixAt(index, matrix);
    return [...matrix.elements];
  });
}

describe("fog banks", () => {
  it("generates repeatable banks from the resolved seed", () => {
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const banks = fogBanks.generate(params, 123, services);
    expect(banks).toHaveLength(params.bankCount);
    expect(fogBanks.generate({ ...params, seed: 99 }, 123, services)).toEqual(banks);
    expect(fogBanks.generate(params, 124, services)).not.toEqual(banks);
  });

  it("validates defaults and preset overrides against the schema ranges", () => {
    for (const preset of [{ id: "default", params: {} }, ...(fogBanks.presets ?? [])]) {
      for (const [key, value] of Object.entries({ ...params, ...preset.params })) {
        const descriptor = fogBanks.schema[key as keyof FogBanksParams];
        if (descriptor.type === "number" || descriptor.type === "integer" || descriptor.type === "seed") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });

  it("uses wind and terrain, while reproducing absolute-time positions after seeking", () => {
    const fields = new RuntimeFields();
    fields.set("field.wind", { sample: () => ({ x: 4, y: 0, z: 2 }) });
    fields.set("field.height", { sample: (x: number) => x / 10 });
    const banks = fogBanks.generate(params, 123, { fields, random: createSeededRandom });
    const instance = fogBanks.create(banks, context(fields, 0), params);
    const root = instance.root as THREE.InstancedMesh;
    const atZero = matrices(root);
    instance.update?.(0, context(fields, 8));
    const atEight = matrices(root);
    expect(atEight).not.toEqual(atZero);
    expect(atEight[0][13]).toBeCloseTo(params.altitude + atEight[0][12] / 10);
    instance.update?.(0, context(fields, 3));
    const atThree = matrices(root);
    instance.update?.(0, context(fields, 8));
    instance.update?.(0, context(fields, 3));
    expect(matrices(root)).toEqual(atThree);
    instance.update?.(0, context(fields, 0));
    expect(matrices(root)).toEqual(atZero);
    instance.dispose();
  });

  it("falls back to flat altitude and configured drift without fields", () => {
    const banks = [{ x: 0, z: 0, scale: 1, aspect: 1, phase: 0, driftScale: 1, noiseSeed: 1 }];
    const instance = fogBanks.create(banks, context(), params);
    const root = instance.root as THREE.InstancedMesh;
    const atZero = matrices(root)[0];
    instance.update?.(0, context(new RuntimeFields(), 2));
    const moved = matrices(root)[0];
    expect(moved[13]).toBe(params.altitude);
    expect(moved[12]).toBeCloseTo(atZero[12] + params.driftSpeed * 2);
    instance.dispose();
  });

  it("updates uniform controls in place, regenerates count and disposes resources", () => {
    const registry = new DefinitionRegistry();
    registry.register(fogBanks);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "fog", definition: "fog-banks", params: { bankCount: 2 } }],
    });
    const container = scene.children[0] as THREE.Group;
    const root = container.children[0] as THREE.InstancedMesh;
    const material = root.material as THREE.ShaderMaterial;
    const meshDispose = vi.spyOn(root, "dispose");
    const geometryDispose = vi.spyOn(root.geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    runtime.setElementParams("fog", { density: 0.8, softness: 0.2, turbulence: 0.9, color: "#ff0000" });
    expect(container.children[0]).toBe(root);
    expect(material.uniforms.uDensity.value).toBe(0.8);
    expect(material.uniforms.uSoftness.value).toBe(0.2);
    expect(material.uniforms.uTurbulence.value).toBe(0.9);
    expect(material.uniforms.uColor.value.getHexString()).toBe("ff0000");
    runtime.setElementParams("fog", { bankCount: 5 });
    expect(meshDispose).toHaveBeenCalledOnce();
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
    const replacement = container.children[0] as THREE.InstancedMesh;
    expect(replacement.count).toBe(5);
    runtime.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it("reconstructs score-driven density and motion after a backward seek", () => {
    const registry = new DefinitionRegistry();
    registry.register(fogBanks);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "fog", definition: "fog-banks", params: { bankCount: 2 } }],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 10,
      tracks: [
        { target: "fog.density", keys: [[0, 0.1, "linear"], [10, 0.9, "linear"]] },
        { target: "fog.driftSpeed", keys: [[0, 1, "linear"], [10, 20, "linear"]] },
      ],
      cues: [],
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    function seek(t: number): { density: number; matrices: number[][] } {
      runtime.applyScore(evaluator, t);
      runtime.clock.set(t);
      runtime.update();
      const root = (scene.children[0] as THREE.Group).children[0] as THREE.InstancedMesh;
      return {
        density: (root.material as THREE.ShaderMaterial).uniforms.uDensity.value,
        matrices: matrices(root),
      };
    }
    const first = seek(3);
    expect(first.density).toBeCloseTo(0.34);
    seek(8);
    expect(seek(3)).toEqual(first);
    evaluator.dispose();
    runtime.dispose();
  });
});
