import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields } from "@gen-stage/runtime";
import { generate, type OrbitParams } from "./generate";
import { orbitDots } from "./index";

describe("Orbit Dots", () => {
  it("generates a deterministic ring from the resolved seed", () => {
    const params: OrbitParams = { count: 32, radius: 3, seed: 1, color: "#e9c46a" };
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const first = generate(params, 123, services);
    expect(generate(params, 123, services)).toEqual(first);
    expect(generate(params, 124, services)).not.toEqual(first);
    expect(first.positions).toHaveLength(params.count);
  });

  it("loads, updates, regenerates, and disposes through the runtime", () => {
    const registry = new DefinitionRegistry();
    registry.register(orbitDots);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.PerspectiveCamera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 7,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "dots", definition: orbitDots.id }],
    });
    const container = scene.children[0] as THREE.Group;
    const mesh = container.children[0]?.children[0];
    if (!(mesh instanceof THREE.InstancedMesh) || !(mesh.material instanceof THREE.MeshBasicMaterial)) {
      throw new Error("Expected an instanced orbit mesh");
    }
    expect(mesh.count).toBe(48);
    const meshDispose = vi.spyOn(mesh, "dispose");
    const geometryDispose = vi.spyOn(mesh.geometry, "dispose");
    const materialDispose = vi.spyOn(mesh.material, "dispose");
    runtime.setElementParams("dots", { color: "#ffffff" });
    expect(mesh.material.color.getHexString()).toBe("ffffff");
    runtime.setElementParams("dots", { count: 12 });
    expect(meshDispose).toHaveBeenCalledOnce();
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
    const replacement = container.children[0]?.children[0];
    if (!(replacement instanceof THREE.InstancedMesh)) throw new Error("Expected regenerated orbit mesh");
    expect(replacement.count).toBe(12);
    runtime.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
