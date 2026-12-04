import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields } from "@gen-stage/runtime";
import { pebbles } from "./index";
import { generatePebbles, type PebbleParams } from "./generate";

describe("pebbles", () => {
  it("generates deterministically and handles an optional height field", () => {
    const params: PebbleParams = { seed: 1, count: 10, area: 100, size: 2, color: "#8a8478" };
    const fields = new RuntimeFields();
    const services = { fields, random: createSeededRandom };
    const first = generatePebbles(params, 123, services);
    expect(generatePebbles(params, 123, services)).toEqual(first);
    expect(generatePebbles(params, 124, services)).not.toEqual(first);
    fields.set("field.height", { sample: () => 10 });
    const raised = generatePebbles(params, 123, services);
    expect(raised.positions[1] - first.positions[1]).toBeCloseTo(10);
  });

  it("runs through the unchanged registry/runtime and disposes resources", () => {
    const registry = new DefinitionRegistry();
    registry.register(pebbles);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "stones", definition: "pebbles", params: { count: 3 } }],
    });
    const container = scene.children[0] as THREE.Group;
    const mesh = container.children[0] as THREE.InstancedMesh;
    const geometryDispose = vi.spyOn(mesh.geometry, "dispose");
    const material = mesh.material as THREE.MeshStandardMaterial;
    const materialDispose = vi.spyOn(material, "dispose");
    runtime.setElementParams("stones", { color: "#ff0000" });
    expect(material.color.getHexString()).toBe("ff0000");
    runtime.dispose();
    expect(scene.children).toHaveLength(0);
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
  });
});
