import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { defineEffect, defineGenerator, defineSimulation, type CompositionFile, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, ScoreEvaluator, ScorePlayback } from "./index";

function setup(withUnknownState = false, duration = 12) {
  const registry = new DefinitionRegistry();
  const create = vi.fn((_ctx, params: { speed: number }) => {
    const root = new THREE.Object3D();
    let speed = params.speed;
    return {
      root,
      update(dt: number) { root.position.x += speed * dt; },
      setParams(changed: Partial<{ speed: number }>) { speed = changed.speed ?? speed; },
      checkpoint() { return new Uint8Array(new Float64Array([root.position.x]).buffer); },
      restore(state: Uint8Array) { root.position.x = new Float64Array(state.slice().buffer)[0]; },
      dispose() {},
    };
  });
  registry.register(defineSimulation({
    id: "sim", role: "simulation", apiVersion: 1, version: "1", title: "Sim",
    schema: { speed: { type: "number", default: 1, effect: "uniform" } }, create,
  }));
  registry.register(defineEffect({
    id: "fx", role: "effect", apiVersion: 1, version: "1", title: "Effect", schema: {},
    create: () => ({ passes: [{ fragmentShader: "" }], setParams() {}, dispose() {} }),
  }));
  if (withUnknownState) registry.register(defineGenerator({
    id: "unknown", role: "generator", apiVersion: 1, version: "1", title: "Unknown", schema: {},
    generate: () => null,
    create: () => ({ root: new THREE.Object3D(), update() {}, setParams() {}, dispose() {} }),
  }));
  const scene = new THREE.Scene();
  const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
  const composition: CompositionFile = {
    format: "composition", version: 1, id: "base", title: "Base", seed: 1,
    stage: { size: [10, 10], fps: 10, background: "#000000" },
    elements: [{ id: "sim", definition: "sim" }, ...(withUnknownState ? [{ id: "other", definition: "unknown" }] : [])],
    effects: [{ id: "effect", definition: "fx", enabled: false }],
  };
  const score: ScoreFile = {
    format: "score", version: 1, id: "score", base: { composition: "base" }, duration, tracks: [],
    cues: [{ at: 5.25, action: "enabled", target: "effect", value: true },
      { at: 5.45, action: "enabled", target: "effect", value: false }],
  };
  const player = new ScorePlayback(runtime, new ScoreEvaluator({ score, composition, registry, context: runtime.ctx }));
  return { registry, runtime, scene, player, create };
}

function simRoot(scene: THREE.Scene): THREE.Object3D {
  const container = scene.getObjectByName("sim");
  if (!container?.children[0]) throw new Error("Missing simulation root");
  return container.children[0];
}

describe("score checkpoints", () => {
  it("restores a checkpoint and preserves simulation state through unrelated cue reloads", async () => {
    const { runtime, scene, player } = setup();
    const restore = vi.spyOn(runtime, "restoreCheckpoint");
    await player.seek(0);
    while (!player.advanceTo(9, 20)) {}
    expect(simRoot(scene).position.x).toBeCloseTo(9, 10);
    await player.seek(5.1);
    expect(restore).toHaveBeenCalledOnce();
    expect(simRoot(scene).position.x).toBeCloseTo(5.1, 10);
    await player.seek(9);
    expect(simRoot(scene).position.x).toBeCloseTo(9, 10);
    await player.seek(5.35);
    expect(simRoot(scene).position.x).toBeCloseTo(5.35, 10);
    player.dispose();
    runtime.dispose();
  });

  it("falls back to replay when another member has unknown state", async () => {
    const { runtime, scene, player, create } = setup(true);
    const restore = vi.spyOn(runtime, "restoreCheckpoint");
    await player.seek(9);
    await player.seek(8);
    expect(restore).not.toHaveBeenCalled();
    expect(create.mock.calls.length).toBeGreaterThan(2);
    expect(simRoot(scene).position.x).toBeCloseTo(8, 10);
    player.dispose();
    runtime.dispose();
  });

  it("evicts old checkpoints and invalidates the cache when definitions change", async () => {
    const { registry, runtime, scene, player } = setup(false, 180);
    await player.seek(170);
    const restore = vi.spyOn(runtime, "restoreCheckpoint");
    await player.seek(5);
    expect(restore).not.toHaveBeenCalled();
    expect(simRoot(scene).position.x).toBeCloseTo(5, 10);
    await player.seek(165);
    expect(restore).toHaveBeenCalledOnce();
    registry.register(defineGenerator({
      id: "new", role: "generator", apiVersion: 1, version: "1", title: "New", schema: {},
      generate: () => null,
      create: () => ({ root: new THREE.Object3D(), setParams() {}, dispose() {} }),
    }));
    restore.mockClear();
    await player.seek(160);
    expect(restore).not.toHaveBeenCalled();
    expect(simRoot(scene).position.x).toBeCloseTo(160, 9);
    player.dispose();
    runtime.dispose();
  });
});
