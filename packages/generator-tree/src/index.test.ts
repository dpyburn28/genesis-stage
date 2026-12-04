import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  createSeededRandom,
  type Context,
  type Fields,
  type SampledField,
} from "@gen-stage/contract";
import {
  NEVER,
  TREE_GROWTH_HORIZON,
  TREE_MAX_NODES,
  generateTreeData,
  growthSteps,
  growthTime,
  tree,
  type TreeParams,
} from "./index";

const params: TreeParams = {
  seed: 1234,
  species: "oak",
  lifespan: 300,
  age: 180,
  angle: 42,
  branch: 0.65,
  apical: 0.32,
  sympodial: 0.35,
  photo: 0.15,
  droop: 0.22,
  shade: 0.55,
  shed: 0.4,
  plagiotropism: 0.4,
  tortuosity: 0.25,
  reiteration: 0.35,
  rootCount: 6,
  rootSpread: 28,
  leafDensity: 0.65,
  barkColor: "#4a3524",
  leafColor: "#4f7f38",
  windField: "field.wind",
};

describe("parametric tree", () => {
  it("generates deterministically from resolved seed and params", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const a = generateTreeData(params, 4242, services);
    const b = generateTreeData(params, 4242, services);
    expect(a).toEqual(b);
  });

  it("uses the resolved seed instead of params.seed", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const a = generateTreeData({ ...params, seed: 1 }, 4242, services);
    const b = generateTreeData({ ...params, seed: 999 }, 4242, services);
    expect(a).toEqual(b);
  });

  it("bounds growth and preserves parent ordering", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const data = generateTreeData(params, 4242, services);
    expect(growthSteps(params.lifespan)).toBeLessThanOrEqual(TREE_GROWTH_HORIZON);
    expect(data.nodes.length).toBeLessThanOrEqual(TREE_MAX_NODES);
    for (let index = 1; index < data.nodes.length; index += 1) {
      expect(data.nodes[index].parent).toBeGreaterThanOrEqual(0);
      expect(data.nodes[index].parent).toBeLessThan(index);
    }
  });

  it("generates a branched 3D crown with stable lateral axes and paired roots", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const data = generateTreeData(params, 1234, services);
    expect(data.nodes.length).toBeGreaterThan(1000);
    expect(data.nodes.some((node) => node.order === 4)).toBe(true);
    expect(data.nodes.filter((node) => node.isBranchRoot).length).toBeGreaterThan(100);
    expect(data.roots).toHaveLength(params.rootCount * 2);
    expect(data.nodes.every((node) => Number.isFinite(node.dirX + node.dirY + node.dirZ))).toBe(true);
    const horizontalSpan = Math.hypot(
      data.bounds.maxX - data.bounds.minX,
      data.bounds.maxZ - data.bounds.minZ,
    );
    expect(horizontalSpan).toBeGreaterThan((data.bounds.maxY - data.bounds.minY) * 0.45);
  });

  it("keeps skeleton generation independent of the age being viewed", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    expect(generateTreeData({ ...params, age: 20 }, 1234, services))
      .toEqual(generateTreeData({ ...params, age: 180 }, 1234, services));
  });

  it("maps age through the compressed growth horizon without a second simulation", () => {
    expect(growthTime(20, 300)).toBe(20);
    expect(growthTime(300, 300)).toBe(80);
    expect(growthTime(180, 300)).toBeGreaterThan(40);
  });

  it("creates and disposes a Three.js representation", () => {
    const heightField: SampledField<number> = { sample: () => 12 };
    const fields: Fields = {
      get<S>(capability: string) {
        return capability === "field.height" ? heightField as SampledField<S> : undefined;
      },
    };
    const ctx: Context = {
      renderer: null,
      camera: null,
      time: { t: 0, dt: 0 },
      fields,
      random: createSeededRandom,
      resources: { track: (resource) => resource, dispose() {} },
    };
    const data = generateTreeData(params, 4242, {
      random: createSeededRandom,
      fields,
    });
    const instance = tree.create(data, ctx, params);

    expect(instance.root).toBeInstanceOf(THREE.Group);
    const group = instance.root as THREE.Group;
    expect(group.position.y).toBe(12);
    expect(group.children.some((child) => child instanceof THREE.InstancedMesh)).toBe(true);
    const branches = group.children.find((child) => child instanceof THREE.Mesh) as THREE.Mesh;
    const positions = branches.geometry.getAttribute("position");
    const indices = branches.geometry.getIndex();
    expect(positions.count).toBeGreaterThan(0);
    expect(indices).not.toBeNull();
    let maxIndex = 0;
    for (const index of indices!.array) maxIndex = Math.max(maxIndex, index);
    expect(maxIndex).toBeLessThan(positions.count);
    const previousGeometry = branches.geometry;
    instance.setParams({ age: 90 });
    expect(branches.geometry).not.toBe(previousGeometry);
    instance.setParams({ barkColor: "#111111" });
    instance.dispose();
  });

  it("declares height, wind and sun as optional capabilities", () => {
    expect(tree.requires).toEqual([
      { capability: "field.height", optional: true },
      { capability: "field.wind", optional: true },
      { capability: "field.turbulence", optional: true },
      { capability: "field.sun", optional: true },
    ]);
  });

  it("ships distinct species presets", () => {
    expect(tree.presets?.map((preset) => preset.id)).toEqual(["oak", "poplar", "pine"]);
  });

  it("uses never-shed and shed node states", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const data = generateTreeData(params, 4242, services);
    expect(data.nodes.some((node) => node.death === NEVER)).toBe(true);
  });
});
