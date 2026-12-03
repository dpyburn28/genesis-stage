import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { defineEffect, defineGenerator, type CompositionFile, type ScoreFile, type VariationFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, ScoreEvaluator, ScorePlayback } from "./index";

function setup() {
  const registry = new DefinitionRegistry();
  const createdAt: number[] = [];
  registry.register(defineGenerator<{ speed: number }, null>({
    id: "moving", apiVersion: 1, title: "Moving", version: "1", role: "generator",
    schema: { speed: { type: "number", default: 1, effect: "uniform" } },
    generate: () => null,
    create: (_data, ctx, params) => {
      createdAt.push(ctx.time.t);
      const root = new THREE.Object3D();
      let speed = params.speed;
      return {
        root,
        update(dt) { root.position.x += speed * dt; },
        setParams(changed) { if (changed.speed !== undefined) speed = changed.speed; },
        dispose() {},
      };
    },
  }));
  const scene = new THREE.Scene();
  const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
  const composition: CompositionFile = {
    format: "composition", version: 1, id: "base", title: "Base", seed: 1,
    stage: { size: [10, 10], fps: 10, background: "#000000" },
    elements: [{ id: "item", definition: "moving" }],
  };
  const score: ScoreFile = {
    format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 1.05,
    tracks: [{ target: "item.speed", keys: [[0, 1, "linear"], [1, 2, "linear"]] }], cues: [],
  };
  const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
  const playback = new ScorePlayback(runtime, evaluator);
  return { registry, runtime, scene, composition, score, playback, createdAt };
}

function itemRoot(scene: THREE.Scene): THREE.Object3D {
  const container = scene.getObjectByName("item");
  if (!container?.children[0]) throw new Error("Missing item root");
  return container.children[0];
}

describe("score playback", () => {
  it("reconstructs the same state as fixed-step playback, including backward and fractional seeks", async () => {
    const { runtime, scene, playback, createdAt } = setup();
    await playback.seek(0);
    while (!playback.advanceTo(1, 2)) {}
    const sequential = itemRoot(scene).position.x;
    await playback.seek(0.45, { batchSize: 2 });
    expect(playback.isPartial).toBe(true);
    expect(runtime.ctx.time.t).toBe(0.45);
    const fractional = itemRoot(scene).position.x;
    expect(() => playback.advanceTo(0.5)).toThrow("previous frame");
    await playback.seek(1, { batchSize: 3 });
    expect(itemRoot(scene).position.x).toBeCloseTo(sequential, 12);
    await playback.seek(0.45);
    expect(itemRoot(scene).position.x).toBeCloseTo(fractional, 12);
    await playback.seek(1.05);
    expect(playback.currentTime).toBe(1.05);
    expect(createdAt).toEqual([0, 0, 0, 0, 0]);
    playback.dispose();
    runtime.dispose();
  });

  it("cancels a long seek without continuing to mutate the runtime", async () => {
    const { runtime, scene, playback } = setup();
    const abort = new AbortController();
    let resume: (() => void) | undefined;
    const progress = vi.fn();
    const pending = playback.seek(1, {
      signal: abort.signal, batchSize: 2, onProgress: progress,
      yieldControl: () => new Promise<void>((resolve) => { resume = resolve; }),
    });
    expect(progress).toHaveBeenCalledWith(0.2, 1);
    abort.abort();
    const position = itemRoot(scene).position.x;
    resume?.();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(itemRoot(scene).position.x).toBe(position);
    await playback.seek(0);
    expect(itemRoot(scene).position.x).toBe(0);
    playback.dispose();
    runtime.dispose();
  });

  it("applies cues between frame boundaries at their actual times", async () => {
    const { registry, runtime, scene, composition, score, playback, createdAt } = setup();
    playback.dispose();
    score.base.variation = "hidden";
    score.cues = [{ at: 0.05, action: "enabled", target: "item", value: true }];
    const variation: VariationFile = {
      format: "variation", version: 1, id: "hidden", title: "Hidden",
      base: { composition: "base" }, overrides: { "item.enabled": false },
    };
    const player = new ScorePlayback(runtime, new ScoreEvaluator({
      score, composition, variations: [variation], registry, context: runtime.ctx,
    }));
    await player.seek(0.1);
    expect(createdAt).toEqual([0.05]);
    expect(itemRoot(scene).position.x).toBeCloseTo(0.055, 12);
    player.dispose();
    runtime.dispose();
  });

  it("does not skip a live-only effect enabled and disabled within one frame", async () => {
    const { registry, runtime, composition, score, playback } = setup();
    playback.dispose();
    registry.register(defineEffect({
      id: "effect.live", apiVersion: 1, title: "Live", version: "1", role: "effect",
      deterministic: false, schema: {},
      create: () => ({ passes: [{ fragmentShader: "", feedback: true }], setParams() {}, dispose() {} }),
    }));
    composition.effects = [{ id: "fx", definition: "effect.live", enabled: false }];
    score.cues = [
      { at: 0.02, action: "enabled", target: "fx", value: true },
      { at: 0.03, action: "enabled", target: "fx", value: false },
    ];
    const player = new ScorePlayback(runtime, new ScoreEvaluator({ score, composition, registry, context: runtime.ctx }));
    await expect(player.seek(0.1)).rejects.toThrow("non-deterministic");
    player.dispose();
    runtime.dispose();
  });
});
