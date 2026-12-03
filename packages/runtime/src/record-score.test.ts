import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { defineEffect, defineGenerator, type CompositionFile, type ScoreFile } from "@gen-stage/contract";
import { orbitRig } from "@gen-stage/rig-orbit";

const probe = vi.hoisted(() => ({ frames: 0 }));
vi.mock("mediabunny", () => ({
  CanvasSource: class { async add() { probe.frames++; } close() {} },
  EncodedAudioPacketSource: class { async add() {} close() {} },
  EncodedPacket: class {},
  Output: class {
    state = "pending";
    addVideoTrack() {}
    addAudioTrack() {}
    async start() { this.state = "started"; }
    async finalize() { this.state = "finalized"; }
    async cancel() { this.state = "canceled"; }
  },
  Quality: class {},
  StreamTarget: class {},
  WebMOutputFormat: class {},
}));

import { CompositionRuntime, DefinitionRegistry, ScoreEvaluator, ScorePlayback, recordScore } from "./index";

function setup() {
  const registry = new DefinitionRegistry();
  registry.register(defineGenerator({
    id: "moving", apiVersion: 1, title: "Moving", version: "1", role: "generator",
    schema: {},
    generate: () => null,
    create: () => {
      const root = new THREE.Object3D();
      return { root, update(dt) { root.position.x += dt; }, setParams() {}, dispose() {} };
    },
  }));
  const scene = new THREE.Scene();
  const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
  const composition: CompositionFile = {
    format: "composition", version: 1, id: "base", title: "Base", seed: 1,
    stage: { size: [1920, 1080], fps: 60, background: "#000000" },
    elements: [{ id: "item", definition: "moving" }],
  };
  const score: ScoreFile = {
    format: "score", version: 1, id: "score", base: { composition: "base" },
    duration: 30, tracks: [], cues: [],
  };
  const target = { stream: new WritableStream(), commit: vi.fn(), abort: vi.fn() };
  return { registry, runtime, scene, composition, score, target };
}

function itemRoot(scene: THREE.Scene): THREE.Object3D | undefined {
  return scene.getObjectByName("item")?.children[0];
}

describe("offline score recording", () => {
  it("restarts and renders every fixed-step score frame before committing", async () => {
    probe.frames = 0;
    const { registry, runtime, scene, composition, score, target } = setup();
    const player = new ScorePlayback(runtime, new ScoreEvaluator({ score, composition, registry, context: runtime.ctx }));
    await player.seek(2);
    const times: number[] = [];
    const positions: number[] = [];
    await recordScore({
      canvas: { width: 1920, height: 1080 } as HTMLCanvasElement, player, target,
      render() { times.push(runtime.clock.t); positions.push(itemRoot(scene)!.position.x); },
    });
    expect(probe.frames).toBe(1800);
    expect(times[0]).toBe(0);
    expect(times[1799]).toBe(1799 / 60);
    expect(positions[1799]).toBeCloseTo(1799 / 60, 10);
    expect(target.commit).toHaveBeenCalledOnce();
    expect(target.abort).not.toHaveBeenCalled();
    player.dispose();
    runtime.dispose();
  });

  it("replays stateful cue changes identically and matches scrubbing", async () => {
    const { registry, runtime, scene, composition, score, target } = setup();
    score.cues = [
      { at: 2.025, action: "enabled", target: "item", value: false },
      { at: 3.037, action: "enabled", target: "item", value: true },
    ];
    const player = new ScorePlayback(runtime, new ScoreEvaluator({ score, composition, registry, context: runtime.ctx }));
    const capture = async () => {
      const positions: Array<number | null> = [];
      await recordScore({
        canvas: { width: 1920, height: 1080 } as HTMLCanvasElement, player, target,
        render() { positions.push(itemRoot(scene)?.position.x ?? null); },
      });

      return positions;
    };
    const first = await capture();
    expect(await capture()).toEqual(first);
    for (const frame of [0, 1, 122, 181, 300, 1799]) {
      await player.seek(frame / 60);
      expect(itemRoot(scene)?.position.x ?? null).toBe(first[frame]);
    }
    player.dispose();
    runtime.dispose();
  });

  it("exports the deterministic orbit and keeps a paused manual camera fixed", async () => {
    const { registry, runtime, composition, score, target } = setup();
    registry.register(orbitRig);
    composition.rigs = [{ id: "camera", definition: "rig.orbit", params: { radius: 10, height: 5, targetY: 0 } }];
    const player = new ScorePlayback(runtime, new ScoreEvaluator({ score, composition, registry, context: runtime.ctx }));
    const capture = async () => {
      const positions: number[][] = [];
      await recordScore({
        canvas: { width: 1920, height: 1080 } as HTMLCanvasElement, player, target,
        render() { positions.push(runtime.camera.position.toArray()); },
      });
      return positions;
    };
    const first = await capture();
    expect(await capture()).toEqual(first);
    for (const frame of [0, 1, 300, 1799]) {
      await player.seek(frame / 60);
      expect(runtime.camera.position.toArray()).toEqual(first[frame]);
    }
    runtime.rigPaused = true;
    runtime.camera.position.set(9, 8, 7);
    const paused = await capture();
    expect(paused.every((position) => position.join(",") === "9,8,7")).toBe(true);
    player.dispose();
    runtime.dispose();
  });

  it("aborts a partially rendered take when a cue enables a live-only effect", async () => {
    const { registry, runtime, composition, score, target } = setup();
    registry.register(defineEffect({
      id: "effect.live", apiVersion: 1, title: "Live", version: "1", role: "effect",
      deterministic: false, schema: {},
      create: () => ({ passes: [{ fragmentShader: "", feedback: true }], setParams() {}, dispose() {} }),
    }));
    composition.effects = [{ id: "fx", definition: "effect.live", enabled: false }];
    score.cues = [
      { at: 0.025, action: "enabled", target: "fx", value: true },
      { at: 0.03, action: "enabled", target: "fx", value: false },
    ];
    const player = new ScorePlayback(runtime, new ScoreEvaluator({ score, composition, registry, context: runtime.ctx }));
    await expect(recordScore({
      canvas: { width: 1920, height: 1080 } as HTMLCanvasElement, player, target, render() {},
    })).rejects.toThrow("non-deterministic");
    expect(target.abort).toHaveBeenCalledOnce();
    expect(target.commit).not.toHaveBeenCalled();
    player.dispose();
    runtime.dispose();
  });

  it("aborts a partially rendered take on cancellation", async () => {
    const { registry, runtime, composition, score, target } = setup();
    const player = new ScorePlayback(runtime, new ScoreEvaluator({ score, composition, registry, context: runtime.ctx }));
    const abort = new AbortController();
    await expect(recordScore({
      canvas: { width: 1920, height: 1080 } as HTMLCanvasElement, player, target,
      signal: abort.signal, render() {},
      onProgress(completed) { if (completed === 10) abort.abort(); },
    })).rejects.toMatchObject({ name: "AbortError" });
    expect(target.abort).toHaveBeenCalledOnce();
    expect(target.commit).not.toHaveBeenCalled();
    player.dispose();
    runtime.dispose();
  });
});
