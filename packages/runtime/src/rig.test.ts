import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { defineEffect, defineGenerator, defineModulator, defineRig, defineSimulation, type CompositionFile, type ScoreFile, type VariationFile } from "@gen-stage/contract";
import { orbitRig } from "@gen-stage/rig-orbit";
import { pathRig } from "@gen-stage/rig-path";
import { driftRig } from "@gen-stage/rig-drift";
import { threePointRig } from "@gen-stage/rig-three-point";
import { ambientHemiRig } from "@gen-stage/rig-ambient-hemi";
import { CompositionRuntime, DefinitionRegistry, lfoModulator, ScoreEvaluator, ScorePlayback } from "./index";

function setup() {
  const registry = new DefinitionRegistry();
  registry.register(orbitRig);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(1, 2, 3);
  const runtime = new CompositionRuntime(registry, new THREE.Scene(), camera, null);
  const composition: CompositionFile = {
    format: "composition", version: 1, id: "base", title: "Base", seed: 1,
    stage: { size: [10, 10], fps: 10, background: "#000000" },
    elements: [], rigs: [{ id: "camera", definition: "rig.orbit", params: { radius: 10, height: 5, targetY: 0, speed: 0.1 } }],
  };
  return { registry, camera, runtime, composition };
}

describe("camera rigs", () => {
  it("uses absolute time, updates parameters, pauses across reloads, and rejects conflicting rigs", () => {
    const { runtime, camera, composition } = setup();
    runtime.load(composition);
    runtime.clock.set(2.5);
    runtime.update();
    expect(camera.position.x).toBeCloseTo(10);
    expect(camera.position.z).toBeCloseTo(0);
    expect(runtime.cameraRigTarget).toEqual([0, 0, 0]);
    runtime.setRigParams("camera", { radius: 20, targetY: 3 });
    runtime.update();
    expect(camera.position.x).toBeCloseTo(20);
    expect(camera.position.y).toBe(8);
    expect(() => runtime.setRigParams("camera", { radius: -1 })).toThrow("radius");
    runtime.rigPaused = true;
    camera.position.set(9, 8, 7);
    runtime.load(composition);
    runtime.clock.set(4);
    runtime.update();
    expect(camera.position.toArray()).toEqual([9, 8, 7]);
    expect(() => runtime.load({ ...composition, rigs: [...composition.rigs!, { id: "other", definition: "rig.orbit" }] }))
      .toThrow("Only one rig");
    expect(runtime.cameraRigTarget).toEqual([0, 3, 0]);
    expect(() => runtime.load({ ...composition, rigs: [{ id: "camera", definition: "missing" }] }))
      .toThrow("Missing definition");
    runtime.rigPaused = false;
    runtime.update();
    expect(camera.position.x).toBeCloseTo(10 * Math.sin(0.8 * Math.PI));
    runtime.dispose();
  });

  it("recreates legacy rigs when parameters change and disposes instances", () => {
    const { registry, runtime, composition } = setup();
    const dispose = vi.fn();
    const update = vi.fn();
    const create = vi.fn(() => ({ update, dispose }));
    registry.register(defineRig<{ value: number }>({
      id: "legacy", apiVersion: 1, title: "Legacy", version: "1", role: "rig",
      schema: { value: { type: "number", default: 1, effect: "uniform" } }, create,
    }));
    composition.rigs = [{ id: "rig", definition: "legacy" }];
    runtime.load(composition);
    runtime.update();
    expect(update).toHaveBeenCalledOnce();
    runtime.setRigParams("rig", { value: 2 });
    expect(create).toHaveBeenCalledTimes(2);
    expect(dispose).toHaveBeenCalledOnce();
    runtime.dispose();
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it("reconstructs cue-driven orbit and its initial camera for seeks, including manual override", async () => {
    const { registry, camera, runtime, composition } = setup();
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base", variation: "hidden" },
      duration: 4, tracks: [{ target: "camera.radius", keys: [[0, 10, "linear"], [4, 20, "linear"]] }],
      cues: [{ at: 1, action: "enabled", target: "camera", value: true },
        { at: 3, action: "enabled", target: "camera", value: false }],
    };
    const variation: VariationFile = {
      format: "variation", version: 1, id: "hidden", title: "Hidden",
      base: { composition: "base" }, overrides: { "camera.enabled": false },
    };
    const player = new ScorePlayback(runtime, new ScoreEvaluator({
      score, composition, variations: [variation], registry, context: runtime.ctx,
    }));
    await player.seek(0);
    expect(camera.position.toArray()).toEqual([1, 2, 3]);
    expect(runtime.cameraRigTarget).toBeUndefined();
    while (!player.advanceTo(3.5, 5)) {}
    const sequential = camera.position.toArray();
    await player.seek(0.5);
    expect(camera.position.toArray()).toEqual([1, 2, 3]);
    expect(runtime.cameraRigTarget).toBeUndefined();
    await player.seek(3.5);
    expect(camera.position.toArray()).toEqual(sequential);
    expect(runtime.cameraRigTarget).toEqual([0, 0, 0]);
    await player.seek(2);
    expect(camera.position.x).toBeCloseTo(15 * Math.sin(0.4 * Math.PI));
    runtime.rigPaused = true;
    camera.position.set(30, 40, 50);
    await player.seek(2.5);
    expect(camera.position.toArray()).toEqual([30, 40, 50]);
    runtime.rigPaused = false;
    await player.seek(2);
    expect(camera.position.x).toBeCloseTo(15 * Math.sin(0.4 * Math.PI));
    player.dispose();
    runtime.dispose();
  });

  it("supports updating orbit rig target and resolving renderable element centers", () => {
    const { registry, camera, runtime, composition } = setup();
    registry.register(defineGenerator<Record<string, never>, null>({
      id: "box",
      apiVersion: 1,
      title: "Box",
      version: "1.0.0",
      role: "generator",
      schema: {},
      generate: () => null,
      create: () => ({
        root: new THREE.Mesh(new THREE.BoxGeometry(2, 4, 6)),
        setParams() {},
        dispose() {},
      }),
    }));
    composition.elements = [{ id: "my-box", definition: "box", transform: { position: [10, 20, 30] } }];
    runtime.load(composition);

    expect(runtime.hasRig).toBe(true);
    expect(runtime.getRenderableElementIds()).toEqual(["my-box"]);
    expect(runtime.getElementWorldCenter("my-box")).toEqual([10, 20, 30]);
    expect(runtime.getElementWorldCenter("missing")).toBeUndefined();
    const container = runtime.getElementContainer("my-box");
    expect(container).toBeDefined();
    expect(runtime.getElementIdForObject(container!.children[0] ?? null)).toBe("my-box");
    expect(runtime.getElementIdForObject(null)).toBeUndefined();

    const center = runtime.getElementWorldCenter("my-box")!;
    expect(runtime.setCameraRigTarget(center)).toBe(true);
    expect(runtime.cameraRigTarget).toEqual([10, 20, 30]);

    runtime.clock.set(0);
    runtime.update();
    expect(camera.position.x).toBeCloseTo(10);
    expect(camera.position.y).toBeCloseTo(25);
    expect(camera.position.z).toBeCloseTo(40);
    runtime.dispose();
  });

  it("animates stageCamera targets in scores and restores initial lens/pose on backward seek", async () => {
    const { registry, camera, runtime, composition } = setup();
    composition.rigs = [];
    camera.fov = 60;
    camera.position.set(0, 10, 20);
    const score: ScoreFile = {
      format: "score", version: 1, id: "cam-score", base: { composition: "base" },
      duration: 2,
      tracks: [
        { target: "stageCamera.fov", keys: [[0, 60, "linear"], [2, 30, "linear"]] },
        { target: "stageCamera.position.x", keys: [[0, 0, "linear"], [2, 40, "linear"]] },
        { target: "stageCamera.lookAt.y", keys: [[0, 0, "linear"], [2, 10, "linear"]] },
      ],
      cues: [],
    };
    const player = new ScorePlayback(runtime, new ScoreEvaluator({
      score, composition, registry, context: runtime.ctx,
    }));
    await player.seek(1);
    expect(camera.fov).toBeCloseTo(45);
    expect(camera.position.x).toBeCloseTo(20);
    expect(runtime.scoreCameraTarget).toEqual([0, 5, 0]);

    await player.seek(0);
    expect(camera.fov).toBeCloseTo(60);
    expect(camera.position.x).toBeCloseTo(0);
    expect(runtime.scoreCameraTarget).toEqual([0, 0, 0]);
    player.dispose();
    runtime.dispose();
  });

  it("runs pathRig and driftRig deterministically and supports setCameraTarget", () => {
    const registry = new DefinitionRegistry();
    registry.register(pathRig);
    registry.register(driftRig);
    const camera = new THREE.PerspectiveCamera();
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), camera, null);

    runtime.load({
      format: "composition", version: 1, id: "path-comp", title: "Path", seed: 1,
      stage: { size: [10, 10], fps: 10, background: "#000000" },
      elements: [],
      rigs: [{
        id: "path",
        definition: "rig.path",
        params: {
          startX: 0, startY: 0, startZ: 10,
          midX: 10, midY: 0, midZ: 10,
          endX: 20, endY: 0, endZ: 10,
          targetX: 0, targetY: 0, targetZ: 0,
          duration: 2, loop: false, ease: false,
        },
      }],
    });
    runtime.clock.set(1);
    runtime.update();
    expect(camera.position.x).toBeCloseTo(10);
    expect(runtime.setCameraRigTarget([5, 6, 7])).toBe(true);
    expect(runtime.cameraRigTarget).toEqual([5, 6, 7]);

    runtime.load({
      format: "composition", version: 1, id: "drift-comp", title: "Drift", seed: 1,
      stage: { size: [10, 10], fps: 10, background: "#000000" },
      elements: [],
      rigs: [{ id: "drift", definition: "rig.drift", params: { baseX: 10, baseY: 20, baseZ: 30, amplitude: 2, frequency: 0.5, seed: 7 } }],
    });
    runtime.clock.set(1.25);
    runtime.update();
    const first = camera.position.toArray();
    runtime.clock.set(1.25);
    runtime.update();
    expect(camera.position.toArray()).toEqual(first);
    expect(runtime.setCameraRigTarget([1, 2, 3])).toBe(true);
    expect(runtime.cameraRigTarget).toEqual([1, 2, 3]);
    runtime.dispose();
  });

  it("evaluates live modulator bindings during runtime.update()", () => {
    const { registry, camera, runtime, composition } = setup();
    registry.register(lfoModulator);
    composition.bindings = [
      { modulator: { definition: "mod.lfo", params: { rate: 1, phase: 0 } }, target: "camera.radius", range: [10, 30] },
      { modulator: { definition: "mod.lfo", params: { rate: 1, phase: 0 } }, target: "stageCamera.fov", range: [40, 80] },
    ];
    runtime.load(composition);
    // At t=0.25, sin(pi/2) = 1 -> (1 + 1) / 2 = 1 -> radius=30, fov=80
    runtime.clock.set(0.25);
    runtime.update();
    expect(camera.fov).toBeCloseTo(80);
    // angle at t=0.25 with speed=0.1 -> 2*pi*0.025 = pi/20 -> x = 30 * sin(pi/20)
    expect(camera.position.x).toBeCloseTo(30 * Math.sin(0.05 * Math.PI));
    runtime.dispose();
  });

  it("allows lighting rigs alongside a camera rig and keeps lighting rigs updating when camera rig is paused", () => {
    const { registry, runtime, composition } = setup();
    const lightUpdate = vi.fn();
    registry.register(defineRig<{ intensity: number }>({
      id: "rig.test-light",
      apiVersion: 1,
      title: "Test light",
      version: "1.0.0",
      role: "rig",
      rigKind: "lighting",
      schema: { intensity: { type: "number", default: 1, effect: "uniform" } },
      create: () => ({ update: lightUpdate, dispose() {} }),
    }));
    composition.rigs!.push({ id: "lights", definition: "rig.test-light" });
    runtime.load(composition);
    expect(runtime.hasCameraRig).toBe(true);

    runtime.rigPaused = true;
    runtime.clock.set(1);
    runtime.update();
    expect(lightUpdate).toHaveBeenCalledOnce();
    runtime.dispose();
  });

  it("captures and restores simulation checkpoints when stateless rigs and deterministic effects are active", async () => {
    const { registry, runtime, composition } = setup();
    let simCounter = 0;
    registry.register(defineSimulation<Record<string, never>>({
      id: "sim.counter",
      apiVersion: 1,
      title: "Counter",
      version: "1.0.0",
      role: "simulation",
      schema: {},
      create: () => ({
        root: new THREE.Group(),
        update() { simCounter += 1; },
        setParams() {},
        checkpoint: () => new Uint8Array([simCounter & 0xff]),
        restore: (state) => { simCounter = state[0] ?? 0; },
        dispose() {},
      }),
    }));
    registry.register(defineEffect<Record<string, never>>({
      id: "fx.pass",
      apiVersion: 1,
      title: "Pass",
      version: "1.0.0",
      role: "effect",
      deterministic: true,
      schema: {},
      create: () => ({
        passes: [{ fragmentShader: "void mainImage(const in vec4 i, const in vec2 uv, out vec4 o) { o = i; }" }],
        setParams() {},
        dispose() {},
      }),
    }));
    composition.elements = [{ id: "sim", definition: "sim.counter" }];
    composition.effects = [{ id: "fx", definition: "fx.pass" }];
    const score: ScoreFile = {
      format: "score", version: 1, id: "sim-score", base: { composition: "base" },
      duration: 2, tracks: [], cues: [],
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    runtime.applyScore(evaluator, 0);
    runtime.clock.set(0.5);
    runtime.update();
    simCounter = 42;
    const checkpoint = runtime.captureCheckpoint(1024);
    expect(checkpoint).toBeDefined();
    simCounter = 0;
    runtime.restoreCheckpoint(evaluator, checkpoint!);
    expect(simCounter).toBe(42);
    evaluator.dispose();
    runtime.dispose();
  });

  it("supports vector modulators in both live runtime and ScoreEvaluator", () => {
    const registry = new DefinitionRegistry();
    let latestVec: number[] = [];
    registry.register(defineGenerator<{ offset: number[] }, null>({
      id: "gen.vec",
      apiVersion: 1,
      title: "Vec",
      version: "1.0.0",
      role: "generator",
      schema: {
        offset: { type: "vector", default: [0, 0, 0], size: 3, effect: "uniform" },
      },
      generate: () => null,
      create: () => ({
        root: new THREE.Group(),
        setParams(changed) { if (changed.offset) latestVec = changed.offset; },
        dispose() {},
      }),
    }));
    registry.register(defineModulator<Record<string, never>>({
      id: "mod.vec3",
      apiVersion: 1,
      title: "Vec3",
      version: "1.0.0",
      role: "modulator",
      schema: {},
      create: () => ({
        value: (t) => [t, t * 0.5, 1],
        dispose() {},
      }),
    }));
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "vec-comp", title: "Vec", seed: 1,
      stage: { size: [10, 10], fps: 10, background: "#000000" },
      elements: [{ id: "el", definition: "gen.vec" }],
      bindings: [{ modulator: { definition: "mod.vec3" }, target: "el.offset", range: [0, 10] }],
    };
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.PerspectiveCamera(), null);
    runtime.load(composition);
    runtime.clock.set(0.5);
    runtime.update();
    expect(latestVec).toEqual([5, 2.5, 10]);

    const evaluator = new ScoreEvaluator({
      score: { format: "score", version: 1, id: "s", base: { composition: "vec-comp" }, duration: 2, tracks: [], cues: [] },
      composition,
      registry,
      context: runtime.ctx,
    });
    const evaluated = evaluator.evaluate(0.5);
    expect(evaluated.composition.elements[0].params?.offset).toEqual([5, 2.5, 10]);
    evaluator.dispose();
    runtime.dispose();
  });

  it("mounts threePointRig and ambientHemiRig lights into the scene alongside orbitRig and cleans up on dispose", () => {
    const registry = new DefinitionRegistry();
    registry.register(orbitRig);
    registry.register(threePointRig);
    registry.register(ambientHemiRig);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.PerspectiveCamera(), null);

    runtime.load({
      format: "composition", version: 1, id: "lit-comp", title: "Lit", seed: 1,
      stage: { size: [10, 10], fps: 10, background: "#000000" },
      elements: [],
      rigs: [
        { id: "cam", definition: "rig.orbit" },
        { id: "three-point", definition: "rig.three-point", params: { keyIntensity: 3 } },
        { id: "hemi", definition: "rig.ambient-hemi", params: { hemiIntensity: 0.9 } },
      ],
    });

    const threePointGroup = scene.getObjectByName("ThreePointLightingRig");
    const hemiGroup = scene.getObjectByName("AmbientHemiLightingRig");
    expect(threePointGroup).toBeDefined();
    expect(hemiGroup).toBeDefined();
    expect((threePointGroup!.children[0] as THREE.DirectionalLight).intensity).toBe(3);
    expect((hemiGroup!.children[0] as THREE.HemisphereLight).intensity).toBe(0.9);

    runtime.setRigParams("three-point", { keyIntensity: 5 });
    expect((threePointGroup!.children[0] as THREE.DirectionalLight).intensity).toBe(5);
    expect(() => runtime.setRigParams("three-point", { keyIntensity: -1 })).toThrow("non-negative");
    expect(() => runtime.setRigParams("hemi", { ambientIntensity: -1 })).toThrow("non-negative");

    runtime.dispose();
    expect(scene.getObjectByName("ThreePointLightingRig")).toBeUndefined();
    expect(scene.getObjectByName("AmbientHemiLightingRig")).toBeUndefined();
  });
});
