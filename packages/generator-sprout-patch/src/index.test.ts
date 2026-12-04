import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields } from "@gen-stage/runtime";
import { generate, type SproutParams } from "./generate";
import { sproutPatch } from "./index";

describe("Sprout Patch", () => {
  it("generates deterministic sprouts from the resolved seed", () => {
    const params: SproutParams = { count: 24, spread: 4, seed: 1, color: "#79b86c" };
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const first = generate(params, 123, services);
    expect(generate(params, 123, services)).toEqual(first);
    expect(generate(params, 124, services)).not.toEqual(first);
    expect(first.sprouts).toHaveLength(params.count);
  });

  it("loads, updates, regenerates, and disposes through the runtime", () => {
    const registry = new DefinitionRegistry();
    registry.register(sproutPatch);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.PerspectiveCamera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 7,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "sprouts", definition: sproutPatch.id }],
    });
    const container = scene.children[0] as THREE.Group;
    const mesh = container.children[0]?.children[0];
    if (!(mesh instanceof THREE.InstancedMesh) || !(mesh.material instanceof THREE.MeshBasicMaterial)) {
      throw new Error("Expected an instanced sprout mesh");
    }
    expect(mesh.count).toBe(24);
    const meshDispose = vi.spyOn(mesh, "dispose");
    const geometryDispose = vi.spyOn(mesh.geometry, "dispose");
    const materialDispose = vi.spyOn(mesh.material, "dispose");
    runtime.setElementParams("sprouts", { color: "#ffffff" });
    expect(mesh.material.color.getHexString()).toBe("ffffff");
    runtime.setElementParams("sprouts", { count: 12 });
    expect(meshDispose).toHaveBeenCalledOnce();
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
    const replacement = container.children[0]?.children[0];
    if (!(replacement instanceof THREE.InstancedMesh)) throw new Error("Expected regenerated sprout mesh");
    expect(replacement.count).toBe(12);
    runtime.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
