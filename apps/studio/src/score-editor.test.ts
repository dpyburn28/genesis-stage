import { describe, expect, it } from "vitest";
import { defineEffect, defineGenerator, defineShadingLayer, type CompositionFile } from "@gen-stage/contract";
import { DefinitionRegistry, STAGE_CAMERA_TARGETS } from "@gen-stage/runtime";
import { scoreEntries, scoreTargets } from "./score-editor";

describe("score editor target discovery", () => {
  it("includes disabled entries and layers but excludes non-numeric, forbidden, and bound parameters", () => {
    const registry = new DefinitionRegistry();
    registry.register(defineGenerator({
      id: "generator", apiVersion: 1, version: "1", title: "Generator", role: "generator",
      schema: {
        amount: { type: "number", default: 1, effect: "uniform" },
        count: { type: "integer", default: 1, effect: "rebuild" },
        seed: { type: "seed", default: 1, effect: "regenerate", automatable: false },
        visible: { type: "boolean", default: true, effect: "uniform" },
      },
      generate: () => null,
      create: () => ({ root: {}, setParams() {}, dispose() {} }),
    }));
    registry.register(defineShadingLayer({
      id: "layer", apiVersion: 1, version: "1", title: "Layer", role: "shadingLayer", hook: "vertex",
      schema: { strength: { type: "number", default: 2, effect: "uniform" } },
      create: () => ({ setParams() {}, dispose() {} }),
    }));
    registry.register(defineEffect({
      id: "effect", apiVersion: 1, version: "1", title: "Effect", role: "effect",
      schema: { gain: { type: "number", default: 1, effect: "uniform" } },
      create: () => ({ passes: [], setParams() {}, dispose() {} }),
    }));
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Base", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "item", definition: "generator", layers: [{ id: "layer1", definition: "layer" }] }],
      effects: [{ id: "effect1", definition: "effect", enabled: false }],
      bindings: [{ target: "item.amount", modulator: { definition: "mod.lfo" } }],
    };
    expect(scoreEntries(composition).map((entry) => entry.id)).toEqual(["item", "layer1", "effect1"]);
    expect(scoreTargets(composition, registry).map((target) => target.path)).toEqual([
      "item.count",
      "layer1.strength",
      "effect1.gain",
      ...Object.keys(STAGE_CAMERA_TARGETS),
    ]);
  });
});
