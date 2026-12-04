import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom, type CompositionFile, type Context, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator } from "@gen-stage/runtime";
import { flockingBirds, type FlockingBirdsParams } from "./index";

const params: FlockingBirdsParams = {
  seed: 53, count: 40, spread: 130, altitude: 320, pathRadius: 260,
  speed: 35, wingbeatRate: 1.4, size: 5, color: "#20242b",
  cohesion: 0.7, separation: 0.55, wander: 0.45,
};

function context(t: number): Context {
  return {
    renderer: null, camera: null, time: { t, dt: 0 }, fields: new RuntimeFields(),
    random: createSeededRandom, resources: { track: (resource) => resource, dispose() {} },
  };
}

function matrixAt(mesh: THREE.InstancedMesh, index = 0): THREE.Matrix4 {
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(index, matrix);
  return matrix;
}

describe("flocking birds", () => {
  it("generates repeatable flock offsets and phases from the resolved seed", () => {
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const birds = flockingBirds.generate(params, 123, services);
    expect(birds).toHaveLength(params.count);
    expect(flockingBirds.generate({ ...params, seed: 99 }, 123, services)).toEqual(birds);
    expect(flockingBirds.generate(params, 124, services)).not.toEqual(birds);
  });

  it("travels the loop and flaps wings, reproducing poses after a seek", () => {
    const single = [{
      x: 0, y: 0, z: 0, phase: 0, size: 1,
      orbitScale: 1, orbitRate: 1, wanderPhase: 0, altitudeRate: 1,
    }];
    const instance = flockingBirds.create(single, context(0), {
      ...params,
      wingbeatRate: 1,
      wander: 0,
      spread: 0,
    });
    const root = instance.root as THREE.Group;
    const bodies = root.children[0] as THREE.InstancedMesh;
    const left = root.children[1] as THREE.InstancedMesh;
    const right = root.children[2] as THREE.InstancedMesh;
    expect(matrixAt(bodies).elements[12]).toBeCloseTo(params.pathRadius);
    expect(matrixAt(bodies).elements[14]).toBeCloseTo(0);
    instance.update?.(0, context(0.25));
    const leftAtQuarter = matrixAt(left);
    const rightAtQuarter = matrixAt(right);
    expect(leftAtQuarter.elements[1]).toBeLessThan(0);
    expect(rightAtQuarter.elements[1]).toBeGreaterThan(0);
    instance.update?.(0, context(Math.PI * params.pathRadius / (2 * params.speed)));
    expect(matrixAt(bodies).elements[12]).toBeCloseTo(0, 3);
    expect(matrixAt(bodies).elements[14]).toBeCloseTo(params.pathRadius, 3);
    instance.update?.(0, context(0.25));
    expect(matrixAt(left)).toEqual(leftAtQuarter);
    expect(matrixAt(right)).toEqual(rightAtQuarter);
    instance.dispose();
  });

  it("updates live controls, regenerates count and disposes resources", () => {
    const registry = new DefinitionRegistry();
    registry.register(flockingBirds);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "birds", definition: "flocking-birds", params: { count: 3 } }],
    });
    const container = scene.children[0] as THREE.Group;
    const root = container.children[0] as THREE.Group;
    const meshes = root.children as THREE.InstancedMesh[];
    const disposals = [
      ...meshes.map((mesh) => vi.spyOn(mesh, "dispose")),
      ...meshes.map((mesh) => vi.spyOn(mesh.geometry, "dispose")),
      vi.spyOn(meshes[0].material as THREE.Material, "dispose"),
    ];
    const initialHeight = matrixAt(meshes[0]).elements[13];
    runtime.setElementParams("birds", { altitude: 600, color: "#ff0000" });
    expect(container.children[0]).toBe(root);
    expect(matrixAt(meshes[0]).elements[13] - initialHeight).toBeCloseTo(280, 3);
    expect((meshes[0].material as THREE.MeshBasicMaterial).color.getHexString()).toBe("ff0000");
    runtime.setElementParams("birds", { count: 5 });
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
    const replacement = container.children[0] as THREE.Group;
    expect((replacement.children[0] as THREE.InstancedMesh).count).toBe(5);
    const replacementDispose = vi.spyOn((replacement.children[0] as THREE.InstancedMesh).geometry, "dispose");
    runtime.dispose();
    expect(replacementDispose).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
  });

  it("gives birds independent trajectories and headings as spread increases", () => {
    const birds = flockingBirds.generate(params, 123, {
      fields: new RuntimeFields(),
      random: createSeededRandom,
    });
    const instance = flockingBirds.create(birds, context(3), params);
    const bodies = (instance.root as THREE.Group).children[0] as THREE.InstancedMesh;
    const a = matrixAt(bodies, 0);
    const b = matrixAt(bodies, 1);
    instance.update?.(0, context(6));
    const aLater = matrixAt(bodies, 0);
    const bLater = matrixAt(bodies, 1);
    expect(a.elements.slice(12, 15)).not.toEqual(aLater.elements.slice(12, 15));
    expect(b.elements.slice(12, 15)).not.toEqual(bLater.elements.slice(12, 15));
    expect(aLater.elements[0]).not.toBeCloseTo(bLater.elements[0], 3);
    instance.setParams({ spread: 500 });
    const wideA = matrixAt(bodies, 0);
    const wideB = matrixAt(bodies, 1);
    expect(Math.hypot(
      wideA.elements[12] - wideB.elements[12],
      wideA.elements[14] - wideB.elements[14],
    )).toBeGreaterThan(Math.hypot(
      aLater.elements[12] - bLater.elements[12],
      aLater.elements[14] - bLater.elements[14],
    ));
    instance.dispose();
  });

  it("reconstructs score-driven spread and poses after a backward seek", () => {
    const registry = new DefinitionRegistry();
    registry.register(flockingBirds);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "birds", definition: "flocking-birds", params: { count: 3 } }],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 10,
      tracks: [{ target: "birds.spread", keys: [[0, 20, "linear"], [10, 200, "linear"]] }], cues: [],
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    function seek(t: number): THREE.Matrix4 {
      runtime.applyScore(evaluator, t);
      runtime.clock.set(t);
      runtime.update();
      return matrixAt(((scene.children[0] as THREE.Group).children[0] as THREE.Group).children[1] as THREE.InstancedMesh);
    }
    const first = seek(3);
    expect(seek(8)).not.toEqual(first);
    expect(seek(3)).toEqual(first);
    evaluator.dispose();
    runtime.dispose();
  });
});
