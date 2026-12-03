import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { defineGenerator, defineRig, type CompositionFile, type ScoreFile, type VariationFile } from "@gen-stage/contract";
import { orbitRig } from "@gen-stage/rig-orbit";
import { CompositionRuntime, DefinitionRegistry, ScoreEvaluator, ScorePlayback } from "./index";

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
});
