import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createSeededRandom, type CompositionFile, type ScoreFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, RuntimeFields, ScoreEvaluator } from "@gen-stage/runtime";
import { rockFormations, createRockGeometry, type RockFormationParams } from "./index";

const params: RockFormationParams = {
  seed: 97, formation: "scatter", shape: "mixed", count: 20, area: 200,
  spacing: 8, circleRadius: 60, arcAngle: 240, scale: 10, scaleVariation: 0.4,
  heightRatio: 2, widthVariation: 0.3, lean: 8, erosion: 0.6, layers: 4,
  altitude: 3, rotationSpread: 60, roughness: 0.8, color: "#77736c",
  variationColor: "#b0aa9d",
};

describe("rock formations", () => {
  it("uses the resolved seed and optional height field deterministically", () => {
    const fields = new RuntimeFields();
    const services = { fields, random: createSeededRandom };
    const first = rockFormations.generate(params, 123, services);
    expect(first).toHaveLength(params.count);
    expect(rockFormations.generate({ ...params, seed: 999 }, 123, services)).toEqual(first);
    expect(rockFormations.generate(params, 124, services)).not.toEqual(first);
    fields.set("field.height", { sample: (x: number, _y: number, z: number) => x + z });
    const raised = rockFormations.generate(params, 123, services);
    expect(raised[0].groundY).toBeCloseTo(raised[0].x + raised[0].z);
  });

  it.each(["scatter", "circle", "arc", "cluster"] as const)("places the requested count for %s", (formation) => {
    const services = { fields: new RuntimeFields(), random: createSeededRandom };
    const rocks = rockFormations.generate({ ...params, formation }, 123, services);
    expect(rocks).toHaveLength(params.count);
    expect(rocks.every((rock) => Number.isFinite(rock.x) && Number.isFinite(rock.z))).toBe(true);
  });

  it("bounds impossible spacing searches and keeps finite placement", () => {
    const rocks = rockFormations.generate(
      { ...params, count: 160, area: 10, spacing: 100 },
      55,
      { fields: new RuntimeFields(), random: createSeededRandom },
    );
    expect(rocks).toHaveLength(160);
    expect(rocks.every((rock) => Math.abs(rock.x) <= 5 && Math.abs(rock.z) <= 5)).toBe(true);
  });

  it("checks scatter spacing against every previously placed rock", () => {
    const spacing = 35;
    const rocks = rockFormations.generate(
      { ...params, count: 25, area: 500, spacing },
      123,
      { fields: new RuntimeFields(), random: createSeededRandom },
    );
    for (let i = 0; i < rocks.length; i += 1) {
      for (let j = 0; j < i; j += 1) {
        expect(Math.hypot(rocks[i].x - rocks[j].x, rocks[i].z - rocks[j].z)).toBeGreaterThanOrEqual(spacing);
      }
    }
  });

  it("builds finite, non-empty geometry for each variant", () => {
    for (const variant of ["boulder", "monolith", "strata"] as const) {
      const geometry = createRockGeometry(variant, 1, 8);
      const positions = geometry.getAttribute("position");
      const normals = geometry.getAttribute("normal");
      expect(positions.count).toBeGreaterThan(0);
      expect(normals.count).toBe(positions.count);
      expect(Array.from(positions.array).every(Number.isFinite)).toBe(true);
      expect(Array.from(normals.array).every(Number.isFinite)).toBe(true);
      expect(geometry.boundingBox?.min.y).toBeCloseTo(0);
      geometry.dispose();
    }
  });

  it("samples the optional sun direction as the scene updates", () => {
    const registry = new DefinitionRegistry();
    registry.register(rockFormations);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "rocks", definition: "rock-formations", params: { count: 1 } }],
    });
    const sample = vi.fn(() => ({ direction: { x: 1, y: 1, z: 0 } }));
    runtime.ctx.fields.set("field.sun", { sample });
    runtime.clock.set(4);
    runtime.update();
    expect(sample).toHaveBeenCalledWith(0, 0, 0, 4);
    runtime.dispose();
  });

  it("validates all defaults and presets against schema ranges and options", () => {
    for (const preset of [{ id: "default", params: {} }, ...(rockFormations.presets ?? [])]) {
      const values = { ...params, ...preset.params };
      for (const [key, value] of Object.entries(values)) {
        const descriptor = rockFormations.schema[key as keyof RockFormationParams];
        if ((descriptor.type === "number" || descriptor.type === "integer") && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
        if (descriptor.type === "enum") expect(descriptor.options, `${preset.id}.${key}`).toContain(value);
      }
    }
  });

  it("updates material controls live, regenerates structure and disposes all resources", () => {
    const registry = new DefinitionRegistry();
    registry.register(rockFormations);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load({
      format: "composition", version: 1, id: "test", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "rocks", definition: "rock-formations", params: { count: 8, shape: "mixed" } }],
    });
    const container = scene.children[0] as THREE.Group;
    const root = container.children[0] as THREE.Group;
    const meshes = root.children as THREE.InstancedMesh[];
    const material = meshes[0].material as THREE.MeshStandardMaterial;
    const geometryDispose = vi.spyOn(meshes[0].geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    const meshDispose = vi.spyOn(meshes[0], "dispose");
    runtime.setElementParams("rocks", { color: "#ff0000", variationColor: "#00ff00", roughness: 0.3 });
    expect(container.children[0]).toBe(root);
    expect(material.roughness).toBe(0.3);
    expect(meshes[0].instanceColor?.count).toBe(meshes[0].count);
    runtime.setElementParams("rocks", { count: 12 });
    expect(meshDispose).toHaveBeenCalledOnce();
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
    const replacement = container.children[0] as THREE.Group;
    expect((replacement.children as THREE.InstancedMesh[]).reduce((total, mesh) => total + mesh.count, 0)).toBe(12);
    runtime.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it("restores score-driven material controls after a backward seek", () => {
    const registry = new DefinitionRegistry();
    registry.register(rockFormations);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Test", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "rocks", definition: "rock-formations", params: { count: 3 } }],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 10,
      tracks: [
        { target: "rocks.roughness", keys: [[0, 0.2, "linear"], [10, 0.9, "linear"]] },
      ],
      cues: [],
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    function roughnessAt(t: number): number {
      runtime.applyScore(evaluator, t);
      runtime.clock.set(t);
      runtime.update();
      const root = (scene.children[0] as THREE.Group).children[0] as THREE.Group;
      return (root.children[0] as THREE.InstancedMesh).material instanceof THREE.Material
        ? (root.children[0] as THREE.InstancedMesh).material.roughness
        : 0;
    }
    expect(roughnessAt(3)).toBeCloseTo(0.41);
    expect(roughnessAt(8)).toBeCloseTo(0.76);
    expect(roughnessAt(3)).toBeCloseTo(0.41);
    evaluator.dispose();
    runtime.dispose();
  });
});
