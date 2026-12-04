import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  createSeededRandom,
  type Context,
  type Fields,
  type SampledField,
} from "@gen-stage/contract";
import { grass, windSway, type GrassParams } from "./index";

const params: GrassParams = {
  seed: 7,
  count: 20,
  fieldSize: 300,
  bladeHeight: 80,
  bladeWidth: 5,
  heightVariation: 0.35,
  color: "#1a6a20",
};

describe("grass generator", () => {
  it("generates the same blades for the same seed and parameters", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const a = grass.generate(params, 12345, services);
    const b = grass.generate(params, 12345, services);
    expect(a).toEqual(b);
    expect(a).toHaveLength(params.count);
  });

  it("uses the resolved seed and not params.seed", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const a = grass.generate({ ...params, seed: 1 }, 12345, services);
    const b = grass.generate({ ...params, seed: 999 }, 12345, services);
    expect(a).toEqual(b);
  });

  it("declares height and wind as optional capabilities", () => {
    expect(grass.requires).toEqual([
      { capability: "field.height", optional: true },
      { capability: "field.wind", optional: true },
    ]);
  });

  it("creates an instanced mesh seated on field.height", () => {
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
    const blades = grass.generate(params, 123, { random: createSeededRandom, fields });
    const instance = grass.create(blades, ctx, params);

    expect(instance.root).toBeInstanceOf(THREE.Group);
    const mesh = (instance.root as THREE.Group).children[0];
    expect(mesh).toBeInstanceOf(THREE.InstancedMesh);
    expect((mesh as THREE.InstancedMesh).count).toBe(params.count);
    const bladePositions = (mesh as THREE.InstancedMesh).geometry.getAttribute("position");
    const bladeColors = (mesh as THREE.InstancedMesh).geometry.getAttribute("color");
    expect(Math.abs(bladePositions.getX(10))).toBeLessThan(Math.abs(bladePositions.getX(0)));
    expect(bladeColors.getY(10)).toBeGreaterThan(bladeColors.getY(0));
    expect((mesh as THREE.InstancedMesh).material).toBeInstanceOf(THREE.MeshBasicMaterial);
    const matrix = new THREE.Matrix4();
    (mesh as THREE.InstancedMesh).getMatrixAt(0, matrix);
    expect(matrix.elements[13]).toBe(12);
    instance.dispose();
  });

  it("provides three presets and a wind-sway layer", () => {
    expect(grass.presets?.map((preset) => preset.id)).toEqual([
      "meadow",
      "dense-turf",
      "windswept",
    ]);
    expect(windSway.role).toBe("shadingLayer");
    expect(windSway.hook).toBe("vertex");
    expect(windSway.create({
      renderer: null,
      camera: null,
      time: { t: 0, dt: 0 },
      fields: { get: () => undefined },
      random: createSeededRandom,
      resources: { track: (resource) => resource, dispose() {} },
    }, { sway: 1, tipScale: 1.75, windField: "field.wind" }).shader?.source).not.toContain("* 0.012");
  });

  it("uses a jittered grid so equal seeds retain even blade coverage", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const blades = grass.generate({ ...params, count: 100 }, 123, services);
    const sortedX = blades.map((blade) => blade.x).sort((a, b) => a - b);
    expect(sortedX[0]).toBeLessThan(-params.fieldSize * 0.4);
    expect(sortedX.at(-1)).toBeGreaterThan(params.fieldSize * 0.4);
    expect(Math.max(...sortedX)).toBeLessThan(params.fieldSize);
    expect(Math.min(...sortedX)).toBeGreaterThan(-params.fieldSize);
  });
});
