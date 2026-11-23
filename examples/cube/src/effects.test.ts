import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { dither } from "@gen-stage/effect-dither";
import { datamosh } from "@gen-stage/effect-datamosh";
import { CompositionRuntime, DefinitionRegistry } from "@gen-stage/runtime";
import type { CompositionFile } from "@gen-stage/contract";

describe("ported effects", () => {
  const composition: CompositionFile = {
    format: "composition", version: 1, id: "test", title: "Test", seed: 1,
    stage: { size: [64, 64], fps: 60, background: "#000000" }, elements: [],
    effects: [{ id: "dither", definition: "effect.dither" }],
  };

  it("allows dither in scored mode and updates its uniform", () => {
    const registry = new DefinitionRegistry();
    registry.register(dither);
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);
    runtime.load(composition, [], "scored");
    expect(runtime.deterministic).toBe(true);
    expect(() => runtime.setEffectParams("dither", { strength: 0.5 })).not.toThrow();
    const instance = dither.create(runtime.ctx, { scale: 8, strength: 1, keepColor: 0 });
    instance.setParams({ strength: 0.5 });
    expect(instance.passes[0].uniforms?.strength.value).toBe(0.5);
    instance.dispose();
    runtime.dispose();
  });

  it("allows datamosh live but rejects it for scored and offline rendering", () => {
    const registry = new DefinitionRegistry();
    registry.register(datamosh);
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);
    const scene = { ...composition, effects: [{ id: "mosh", definition: "effect.datamosh" }] };
    expect(() => runtime.load(scene, [], "scored")).toThrow("non-deterministic");
    expect(() => runtime.load(scene, [], "offline")).toThrow("non-deterministic");
    runtime.load(scene);
    expect(runtime.deterministic).toBe(false);
    runtime.setEffectParams("mosh", { spawnRate: 0.5 });
    runtime.dispose();
  });
});
