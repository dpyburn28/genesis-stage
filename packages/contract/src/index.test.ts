import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  compactCompositionCamera,
  compactElementTransform,
  createSeededRandom,
  DEFAULT_COMPOSITION_CAMERA,
  defineBundle,
  IDENTITY_ELEMENT_TRANSFORM,
  migrateFile,
  resolveCompositionCamera,
  resolveElementTransform,
  resolveParams,
  resolveSeed,
  resolveVariation,
  schemaDefaults,
} from "./index";
import type { CompositionFile, Schema, VariationFile } from "./index";

describe("contract helpers", () => {
  it("uses preset, element, variation and automation priority", () => {
    const schema = {
      amount: { type: "number" as const, default: 1, effect: "uniform" as const },
      seed: { type: "seed" as const, default: 3, effect: "regenerate" as const },
    };
    expect(resolveParams({
      schema,
      preset: { amount: 2 },
      element: { amount: 3 },
      variation: { amount: 4 },
      automation: { amount: 5 },
    }).amount).toBe(5);
  });

  it("returns concrete schema defaults", () => {
    expect(schemaDefaults({
      enabled: { type: "boolean", default: true, effect: "uniform" },
      seed: { type: "seed", default: 9, effect: "regenerate" },
    })).toEqual({ enabled: true, seed: 9 });
  });

  it("resolves element transforms without sharing identity arrays", () => {
    const identity = resolveElementTransform();
    expect(identity).toEqual(IDENTITY_ELEMENT_TRANSFORM);
    expect(identity.position).not.toBe(IDENTITY_ELEMENT_TRANSFORM.position);

    identity.position[0] = 5;
    expect(resolveElementTransform().position).toEqual([0, 0, 0]);
    expect(resolveElementTransform({ position: [1, 2, 3], scale: [2, 2, 2] })).toEqual({
      position: [1, 2, 3],
      rotation: [0, 0, 0],
      scale: [2, 2, 2],
    });
  });

  it("compacts element transforms to non-default components", () => {
    expect(compactElementTransform(resolveElementTransform())).toBeUndefined();
    expect(compactElementTransform({
      position: [4, 0, -2],
      rotation: [0, 90, 0],
      scale: [1, 1, 1],
    })).toEqual({ position: [4, 0, -2], rotation: [0, 90, 0] });
  });

  it("resolves and compacts composition camera config without sharing default arrays", () => {
    const resolved = resolveCompositionCamera();
    expect(resolved).toEqual(DEFAULT_COMPOSITION_CAMERA);
    expect(compactCompositionCamera(resolved)).toBeUndefined();

    resolved.position[0] = 100;
    expect(resolveCompositionCamera().position).toEqual(DEFAULT_COMPOSITION_CAMERA.position);

    const custom = resolveCompositionCamera({
      fov: 45,
      lookAt: { mode: "element", elementId: "tree-1" },
      constraints: { minDistance: 10 },
    });
    expect(compactCompositionCamera(custom)).toEqual({
      fov: 45,
      lookAt: { mode: "element", elementId: "tree-1" },
      constraints: { minDistance: 10 },
    });
  });

  it("combines composition and element seeds deterministically", () => {
    const seedA = resolveSeed(7, 42);
    const seedB = resolveSeed(7, 42);
    const random = createSeededRandom(seedA);
    expect(seedA).toBe(seedB);
    expect(random.next()).toBeGreaterThanOrEqual(0);
    expect(random.next()).toBeLessThan(1);
  });

  it("creates a two-role bundle", () => {
    const schema = {
      speed: { type: "number" as const, default: 1, effect: "uniform" as const },
    };
    const bundle = defineBundle({
      id: "test",
      apiVersion: 0,
      title: "Test",
      version: "0.1.0",
      schema,
      members: [
        {
          id: "generator",
          role: "generator",
          apiVersion: 0,
          title: "Generator",
          version: "0.1.0",
          schema,
          generate: () => ({}),
          create: () => ({ root: {}, setParams() {}, dispose() {} }),
        },
        {
          id: "field.test",
          role: "field",
          apiVersion: 0,
          title: "Field",
          version: "0.1.0",
          schema,
          provides: ["field.test"],
          create: () => ({
            sample: () => 0,
            setParams() {},
            dispose() {},
          }),
        },
      ],
    });
    expect(bundle.members).toHaveLength(2);
    expect(bundle.provides).toContain("field.test");
  });

  it("opens a saved M3 v1 composition fixture", () => {
    const fixture: CompositionFile & { customKey?: unknown } = {
      format: "composition",
      version: 1,
      id: "m3-demo",
      title: "M3 grass world",
      seed: 7,
      stage: { size: [1280, 720], fps: 60, background: "#111827" },
      elements: [
        { id: "wind", definition: "field.wind", params: { strength: 12 } },
        { id: "terrain", definition: "terrain", preset: "rolling-dunes" },
        { id: "grass", definition: "grass", preset: "meadow", params: { count: 10000 } },
      ],
      customKey: { futureStudioData: true },
    };
    const migrated = migrateFile(fixture, 1);
    expect(migrated.version).toBe(1);
    expect(migrated.elements).toHaveLength(3);
    expect(migrated.customKey).toEqual({ futureStudioData: true });
  });

  it("rejects files newer than the supported format", () => {
    expect(() => migrateFile({
      format: "composition",
      version: 2,
      id: "future",
    }, 1)).toThrow("newer than this runtime supports");
  });

  it("migrates shipped v0 preset targets without losing unknown data", () => {
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/preset-v1.json", import.meta.url), "utf8")) as {
      format: string; version: number; target: { definition: string; apiVersion: number; customTarget: boolean };
      customKey: { retained: boolean };
    };
    const migrated = migrateFile(fixture, 2);
    expect(migrated.version).toBe(2);
    expect(migrated.target).toEqual({ definition: "grass", apiVersion: 1, customTarget: true });
    expect(migrated.customKey).toEqual({ retained: true });
    expect(fixture.target.apiVersion).toBe(0);
    expect(() => migrateFile({ ...fixture, target: { definition: "unknown", apiVersion: 0 } }, 2))
      .toThrow('Cannot migrate preset target "unknown"');
  });

  it("migrates v1 live takes without changing their meaning or unknown fields", () => {
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/take-v1.json", import.meta.url), "utf8")) as {
      format: string; version: number; mode: string; future: { preserved: boolean };
    };
    const migrated = migrateFile(fixture, 2);
    expect(migrated).toMatchObject({ version: 2, mode: "live", future: { preserved: true } });
    expect(fixture.version).toBe(1);
    expect(() => migrateFile({ ...fixture, mode: "offline" }, 2)).toThrow("invalid v1 mode");
  });

  it("applies variation overrides without mutating the base and preserves stale overrides", () => {
    const base: CompositionFile = {
      format: "composition",
      version: 1,
      id: "meadow",
      title: "Meadow",
      seed: 7,
      stage: { size: [1920, 1080], fps: 60, background: "#111827" },
      elements: [
        {
          id: "grass",
          definition: "grass",
          params: { count: 100 },
          layers: [{ id: "sway", definition: "layer.wind-sway", params: { strength: 1 } }],
        },
        {
          id: "tree",
          definition: "tree",
          layers: [{ id: "canopy", definition: "layer.test" }],
        },
      ],
    };
    const variation: VariationFile = {
      format: "variation",
      version: 1,
      id: "storm",
      title: "Storm",
      base: { composition: "meadow" },
      overrides: {
        "grass.count": 50,
        "grass.enabled": false,
        "tree.enabled": true,
        "tree.age": 240,
        "canopy.enabled": false,
        "removed.wind": 1,
      },
    };

    const result = resolveVariation(base, variation, (definition): Schema | undefined => {
      if (definition === "grass") {
        return { count: { type: "integer", default: 100, effect: "regenerate" } };
      }
      if (definition === "tree") {
        return { age: { type: "number", default: 180, effect: "regenerate" } };
      }
      return {};
    });

    expect(result.composition.elements).toEqual([
      { id: "tree", definition: "tree", params: { age: 240 }, layers: [] },
    ]);
    expect(base.elements).toHaveLength(2);
    expect(result.warnings).toContain('Unknown variation target "removed.wind"');
  });

  it("can enable an effect disabled in the base composition", () => {
    const base: CompositionFile = {
      format: "composition", version: 1, id: "scene", title: "Scene", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [], effects: [{ id: "fx", definition: "effect.test", enabled: false }],
    };
    const variation: VariationFile = {
      format: "variation", version: 1, id: "variant", title: "Variant",
      base: { composition: "scene" }, overrides: { "fx.enabled": true },
    };
    expect(resolveVariation(base, variation).composition.effects?.[0].enabled).toBe(true);
    expect(base.effects?.[0].enabled).toBe(false);
  });
});
