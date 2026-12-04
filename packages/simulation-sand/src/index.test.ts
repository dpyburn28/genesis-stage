import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator, ScorePlayback } from "@gen-stage/runtime";
import { createSeededRandom, defineEffect, defineField, type CompositionFile, type Context, type ScoreFile } from "@gen-stage/contract";
import { sand, type SandParams } from "./index";

const params: SandParams = {
  seed: 1, saltation: 20, creep: 10, avalanche: 5, fieldSize: 100,
  launchSpeed: 35, launchThreshold: 2, gravity: 180, airDrag: 1.5, creepSpeed: 0.06,
  angleOfRepose: 34, avalancheSpeed: 15, grainSize: 2.5, opacity: 0.7, color: "#c5a36a",
  windField: "field.wind",
};

function setup(seed = 7) {
  const fields = new RuntimeFields();
  const wind = vi.fn(() => ({ x: 15, y: 0, z: 5 }));
  const height = vi.fn((x: number) => x * 0.1);
  fields.set("field.wind", { sample: wind });
  fields.set("field.height", { sample: height });
  const ctx: Context = {
    renderer: null, camera: new THREE.Camera(), mode: "scored", time: { t: 0, dt: 0 },
    fields, random: createSeededRandom, resources: { track: (resource) => resource, dispose() {} },
  };
  const instance = sand.create(ctx, params, seed);
  const advance = (start: number, end: number) => {
    for (let frame = start + 1; frame <= end; frame += 1) {
      ctx.time.t = frame / 60;
      ctx.time.dt = 1 / 60;
      instance.update(ctx.time.dt, ctx);
    }
  };
  return { instance, advance, wind, height };
}

describe("sand simulation", () => {
  it("uses seeded particles and field samples, and restores the random stream and geometry", () => {
    const first = setup();
    const second = setup();
    const different = setup(8);
    first.advance(0, 60);
    second.advance(0, 60);
    different.advance(0, 60);
    const saved = first.instance.checkpoint();
    expect(second.instance.checkpoint()).toEqual(saved);
    expect(different.instance.checkpoint()).not.toEqual(saved);
    expect(first.wind).toHaveBeenCalled();
    expect(first.height).toHaveBeenCalled();
    first.advance(60, 120);
    const expected = first.instance.checkpoint();
    const points = first.instance.root as THREE.Points;
    const expectedGeometry = Array.from(points.geometry.getAttribute("position").array);
    first.instance.restore(saved);
    first.advance(60, 120);
    expect(first.instance.checkpoint()).toEqual(expected);
    expect(Array.from(points.geometry.getAttribute("position").array)).toEqual(expectedGeometry);
    expect(() => first.instance.restore(new Uint8Array(8))).toThrow("checkpoint length");
    first.instance.dispose();
    second.instance.dispose();
    different.instance.dispose();
  });

  it("replays the same particles after a checkpoint, fractional seeks, and effect cues", async () => {
    const registry = new DefinitionRegistry();
    registry.register(sand);
    registry.register(defineField({
      id: "field.test-wind", role: "field", apiVersion: 1, version: "1", title: "Wind",
      provides: ["field.wind"], checkpointStateless: true, schema: {},
      create: () => ({ sample: (_x: number, _y: number, _z: number, t: number) => ({ x: 16 + Math.sin(t), y: 0, z: 5 }), setParams() {}, dispose() {} }),
    }));
    registry.register(defineEffect({
      id: "effect.test", role: "effect", apiVersion: 1, version: "1", title: "Effect", schema: {},
      create: () => ({ passes: [{ fragmentShader: "" }], setParams() {}, dispose() {} }),
    }));
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Base", seed: 1,
      stage: { size: [10, 10], fps: 30, background: "#000000" },
      elements: [{ id: "wind", definition: "field.test-wind" }, { id: "sand", definition: sand.id, params: { ...params } }],
      effects: [{ id: "effect", definition: "effect.test", enabled: false }],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 12,
      tracks: [{ target: "sand.launchSpeed", keys: [[0, 30, "linear"], [12, 40, "linear"]] }],
      cues: [{ at: 5.25, action: "enabled", target: "effect", value: true },
        { at: 5.45, action: "enabled", target: "effect", value: false }],
    };
    function player() {
      const scene = new THREE.Scene();
      const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
      const playback = new ScorePlayback(runtime, new ScoreEvaluator({ score, composition, registry, context: runtime.ctx }));
      const positions = () => Array.from((scene.getObjectByName("SandParticles") as THREE.Points).geometry.getAttribute("position").array);
      return { playback, runtime, positions };
    }
    const cached = player();
    await cached.playback.seek(10);
    const restore = vi.spyOn(cached.runtime, "restoreCheckpoint");
    for (const time of [5.1, 5.35, 7.123, 10]) {
      await cached.playback.seek(time);
      const fresh = player();
      await fresh.playback.seek(time);
      expect(cached.positions()).toEqual(fresh.positions());
      fresh.playback.dispose(); fresh.runtime.dispose();
    }
    expect(restore).toHaveBeenCalled();
    cached.playback.dispose(); cached.runtime.dispose();
  });
});
