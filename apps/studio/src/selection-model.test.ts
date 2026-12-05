import { describe, expect, it } from "vitest";
import {
  defineEffect,
  defineGenerator,
  defineRig,
  defineShadingLayer,
  type CompositionFile,
  type RegisteredDefinition,
} from "@gen-stage/contract";
import { DefinitionRegistry } from "@gen-stage/runtime";
import { matchesSelection, roleKey, selectionTitle } from "./selection-model";

const composition: CompositionFile = {
  format: "composition",
  version: 1,
  id: "base",
  title: "Base",
  seed: 1,
  stage: { size: [10, 10], fps: 60, background: "#000000" },
  elements: [{ id: "grass", definition: "my-generator", layers: [{ id: "snow", definition: "my-layer" }] }],
  effects: [{ id: "bloom", definition: "my-effect", enabled: true, mix: 0.5 }],
  rigs: [{ id: "orbit", definition: "my-rig" }],
};

function buildRegistry(): DefinitionRegistry {
  const registry = new DefinitionRegistry();
  registry.register(defineGenerator({
    id: "my-generator",
    apiVersion: 1,
    version: "1",
    title: "Grass",
    role: "generator",
    schema: { amount: { type: "number", default: 1, effect: "uniform" } },
    generate: () => null,
    create: () => ({ root: {}, setParams() {}, dispose() {} }),
  }));
  registry.register(defineShadingLayer({
    id: "my-layer",
    apiVersion: 1,
    version: "1",
    title: "Snow",
    role: "shadingLayer",
    hook: "vertex",
    schema: { strength: { type: "number", default: 1, effect: "uniform" } },
    create: () => ({ setParams() {}, dispose() {} }),
  }));
  registry.register(defineEffect({
    id: "my-effect",
    apiVersion: 1,
    version: "1",
    title: "Bloom",
    role: "effect",
    schema: { gain: { type: "number", default: 1, effect: "uniform" } },
    create: () => ({ passes: [], setParams() {}, dispose() {} }),
  }));
  registry.register(defineRig({
    id: "my-rig",
    apiVersion: 1,
    version: "1",
    title: "Orbit",
    role: "rig",
    schema: { radius: { type: "number", default: 1, effect: "uniform" } },
    create: () => ({ dispose() {} }),
  }));
  return registry;
}

describe("studio selection model", () => {
  it("maps definitions to role keys", () => {
    const registry = buildRegistry();
    expect(roleKey(undefined)).toBe("unknown");
    expect(roleKey(registry.get("my-generator"))).toBe("generator");
    expect(roleKey(registry.get("my-layer"))).toBe("layer");
    expect(roleKey(registry.get("my-effect"))).toBe("effect");
    expect(roleKey(registry.get("my-rig"))).toBe("rig");
    expect(roleKey({ members: [] } as unknown as RegisteredDefinition)).toBe("bundle");
  });

  it("matches typed selections by kind and identity", () => {
    expect(matchesSelection(undefined, { kind: "element", id: "grass" })).toBe(false);
    expect(matchesSelection({ kind: "element", id: "grass" }, { kind: "element", id: "grass" })).toBe(true);
    expect(matchesSelection({ kind: "element", id: "grass" }, { kind: "element", id: "rocks" })).toBe(false);
    expect(matchesSelection({ kind: "element", id: "grass" }, { kind: "effect", id: "grass" })).toBe(false);
    expect(matchesSelection(
      { kind: "layer", elementId: "grass", layerId: "snow" },
      { kind: "layer", elementId: "grass", layerId: "snow" },
    )).toBe(true);
    expect(matchesSelection(
      { kind: "layer", elementId: "grass", layerId: "snow" },
      { kind: "layer", elementId: "grass", layerId: "frost" },
    )).toBe(false);
    expect(matchesSelection({ kind: "effect", id: "bloom" }, { kind: "effect", id: "bloom" })).toBe(true);
    expect(matchesSelection({ kind: "rig", id: "orbit" }, { kind: "rig", id: "orbit" })).toBe(true);
  });

  it("resolves inspector titles for every selection kind", () => {
    const registry = buildRegistry();
    expect(selectionTitle({ kind: "element", id: "grass" }, composition, registry)).toBe("Grass");
    expect(selectionTitle({ kind: "layer", elementId: "grass", layerId: "snow" }, composition, registry)).toBe("Snow");
    expect(selectionTitle({ kind: "effect", id: "bloom" }, composition, registry)).toBe("Bloom");
    expect(selectionTitle({ kind: "rig", id: "orbit" }, composition, registry)).toBe("Orbit");
    expect(selectionTitle({ kind: "element", id: "missing" }, composition, registry)).toBe("missing");
  });
});
