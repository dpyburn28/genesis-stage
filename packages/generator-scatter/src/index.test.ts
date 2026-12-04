import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createSeededRandom, type Context, type Fields, type SampledField } from "@gen-stage/contract";
import { scatter, type ScatterParams } from "./index";

describe("scatter generator", () => {
  it("generates deterministically from the resolved seed", () => {
    const params: ScatterParams = {
      seed: 11,
      count: 20,
      spread: 180,
      size: 1.4,
      color: "#6fa7a0",
      windField: "field.wind",
    };
    const services = {
      random: () => ({ next: () => 0.5 }),
      fields: {
        get: () => undefined,
      },
    };
    const a = scatter.generate(params, 12345, services);
    const b = scatter.generate(params, 12345, services);
    expect(a).toEqual(b);
    expect(a).toHaveLength(params.count);
  });

  it("declares height and wind as optional capabilities", () => {
    expect(scatter.requires).toEqual([
      { capability: "field.height", optional: true },
      { capability: "field.wind", optional: true },
      { capability: "field.turbulence", optional: true },
    ]);
  });

  it("uses field.height without importing the terrain package", () => {
    const params: ScatterParams = {
      seed: 11,
      count: 1,
      spread: 10,
      size: 2,
      color: "#6fa7a0",
      windField: "field.wind",
    };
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
    const points = scatter.generate(params, 123, {
      random: createSeededRandom,
      fields,
    });
    const instance = scatter.create(points, ctx, params);

    if (!(instance.root instanceof THREE.Group)) throw new Error("Scatter root should be a group");
    const mesh = instance.root.children[0];
    expect(mesh.position.y).toBe(12 + params.size * points[0].scale * 0.5);
    instance.dispose();
  });
});
