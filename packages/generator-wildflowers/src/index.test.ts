import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom, type CompositionFile, type Context, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator } from "@gen-stage/runtime";
import { wildflowers, type WildflowerParams } from "./index";

const params: WildflowerParams = {
  seed: 21, count: 40, fieldSize: 600, clustering: 0.7,
  height: 110, bloomSize: 10, color: "#fff4db", accentColor: "#dc80ba",
  stemColor: "#42763c", sway: 1, bloomVariation: 0.65, bloomCurl: 0.8, bloomTilt: 0.35,
  bloomSizeVariation: 0.45, bloomPetalVariation: 0.75,
  windField: "field.wind",
};

function context(fields: RuntimeFields, t = 0): Context {
  return {
    renderer: null, camera: null, time: { t, dt: 0 }, fields,
    random: createSeededRandom, resources: { track: (resource) => resource, dispose() {} },
  };
}

function matrixAt(mesh: THREE.InstancedMesh, index = 0): THREE.Matrix4 {
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(index, matrix);
  return matrix;
}

describe("wildflowers", () => {
  it("builds cupped, curled petals with height variation", () => {
    const instance = wildflowers.create(
      wildflowers.generate(params, 123, { fields: new RuntimeFields(), random: createSeededRandom }),
      context(new RuntimeFields()),
      params,
    );
    const geometry = ((instance.root as THREE.Group).children[1] as THREE.InstancedMesh).geometry;
    const position = geometry.getAttribute("position");
    const heights = Array.from({ length: position.count }, (_, index) => position.getY(index));
    expect(Math.min(...heights)).toBeLessThan(-0.2);
    expect(Math.max(...heights)).toBeGreaterThan(0.18);
    expect(new Set(heights.map((height) => height.toFixed(3))).size).toBeGreaterThan(10);
    instance.dispose();
  });

  it("generates distinct bloom traits and updates variation controls in place", () => {
    const fields = new RuntimeFields();
    const flowers = wildflowers.generate(params, 123, { fields, random: createSeededRandom });
    expect(new Set(flowers.map((flower) => flower.shapeLength)).size).toBe(flowers.length);
    expect(new Set(flowers.map((flower) => flower.shapeAngle)).size).toBe(flowers.length);
    const instance = wildflowers.create(flowers, context(fields), params);
    const mesh = (instance.root as THREE.Group).children[1] as THREE.InstancedMesh;
    const shape = mesh.geometry.getAttribute("instanceBloomShape");
    expect(shape.count).toBe(flowers.length);
    expect(shape.getX(0)).toBeCloseTo(flowers[0].shapeLength, 7);
    expect(new Set(flowers.map((flower) => flower.petalCount)).size).toBeGreaterThan(3);
    expect(new Set(flowers.map((flower) => flower.bloomScale)).size).toBe(flowers.length);
    const before = matrixAt(mesh);
    instance.setParams({
      bloomTilt: 0.9,
      bloomCurl: 1.2,
      bloomVariation: 0.2,
      bloomSizeVariation: 1,
      bloomPetalVariation: 1,
    });
    expect(instance.root.children[1]).toBe(mesh);
    expect(matrixAt(mesh)).not.toEqual(before);
    instance.dispose();
  });

  it("generates repeatable, bounded patches from the resolved seed", () => {
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const flowers = wildflowers.generate(params, 123, services);
    expect(wildflowers.generate({ ...params, seed: 999 }, 123, services)).toEqual(flowers);
    expect(wildflowers.generate(params, 124, services)).not.toEqual(flowers);
    expect(flowers).toHaveLength(params.count);
    for (const clustering of [0, 1]) {
      for (const flower of wildflowers.generate({ ...params, clustering }, 123, services)) {
        expect(Math.abs(flower.x)).toBeLessThanOrEqual(params.fieldSize / 2);
        expect(Math.abs(flower.z)).toBeLessThanOrEqual(params.fieldSize / 2);
      }
    }
    expect(wildflowers.generate({ ...params, clustering: 0 }, 123, services))
      .not.toEqual(wildflowers.generate({ ...params, clustering: 1 }, 123, services));
  });

  it("follows optional terrain and wind and reconstructs the same pose at the same time", () => {
    const fields = new RuntimeFields();
    const flowers = wildflowers.generate(params, 123, { fields, random: createSeededRandom });
    const instance = wildflowers.create(flowers, context(fields), params);
    const root = instance.root as THREE.Group;
    const stems = root.children[0] as THREE.InstancedMesh;
    const blooms = root.children[1] as THREE.InstancedMesh;
    expect(matrixAt(stems).elements[13]).toBe(0);
    expect(matrixAt(blooms).elements[13]).toBeCloseTo(params.height * flowers[0].heightScale);

    fields.set("field.height", { sample: (_x, _y, _z, t) => 12 + t });
    fields.set("field.wind", { sample: (_x, _y, _z, t) => ({ x: 20 + t, y: 0, z: 0 }) });
    instance.update?.(0, context(fields, 3));
    const stemAtThree = matrixAt(stems).clone();
    const bloomAtThree = matrixAt(blooms).clone();
    expect(stemAtThree.elements[13]).toBe(15);
    expect(bloomAtThree.elements[12]).toBeGreaterThan(flowers[0].x);
    instance.update?.(0, context(fields, 7));
    instance.update?.(0, context(fields, 3));
    expect(matrixAt(stems)).toEqual(stemAtThree);
    expect(matrixAt(blooms)).toEqual(bloomAtThree);
    instance.setParams({ sway: 0 });
    expect(matrixAt(blooms).elements[12]).toBeCloseTo(flowers[0].x, 4);
    instance.dispose();
  });

  it("supports live controls and disposes resources through the runtime", () => {
    const registry = new DefinitionRegistry();
    registry.register(wildflowers);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "flowers", definition: "wildflowers", params: { count: 3 } }],
    });
    const container = scene.children[0] as THREE.Group;
    const root = container.children[0] as THREE.Group;
    const stems = root.children[0] as THREE.InstancedMesh;
    const blooms = root.children[1] as THREE.InstancedMesh;
    const disposals = [
      vi.spyOn(stems, "dispose"), vi.spyOn(blooms, "dispose"),
      vi.spyOn(stems.geometry, "dispose"), vi.spyOn(blooms.geometry, "dispose"),
      vi.spyOn(stems.material as THREE.Material, "dispose"),
      vi.spyOn(blooms.material as THREE.Material, "dispose"),
    ];
    const before = matrixAt(blooms).elements[13];
    runtime.setElementParams("flowers", { height: 200, color: "#ff0000", accentColor: "#ff0000" });
    expect(matrixAt(blooms).elements[13]).toBeGreaterThan(before);
    const color = new THREE.Color();
    blooms.getColorAt(0, color);
    expect(color.getHexString()).toBe("ff0000");
    runtime.dispose();
    expect(scene.children).toHaveLength(0);
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
  });

  it("reconstructs an automated height when a score seeks backwards", () => {
    const registry = new DefinitionRegistry();
    registry.register(wildflowers);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "flowers", definition: "wildflowers", params: { count: 3 } }],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 10,
      tracks: [{ target: "flowers.height", keys: [[0, 50, "linear"], [10, 150, "linear"]] }],
      cues: [],
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    runtime.applyScore(evaluator, 3);
    runtime.clock.set(3);
    runtime.update();
    const first = matrixAt(((scene.children[0] as THREE.Group).children[0] as THREE.Group).children[1] as THREE.InstancedMesh);
    runtime.applyScore(evaluator, 8);
    runtime.clock.set(8);
    runtime.update();
    runtime.applyScore(evaluator, 3);
    runtime.clock.set(3);
    runtime.update();
    expect(matrixAt(((scene.children[0] as THREE.Group).children[0] as THREE.Group).children[1] as THREE.InstancedMesh)).toEqual(first);
    evaluator.dispose();
    runtime.dispose();
  });
});
