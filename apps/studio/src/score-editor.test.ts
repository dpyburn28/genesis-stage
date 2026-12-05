import { describe, expect, it } from "vitest";
import { defineEffect, defineGenerator, defineShadingLayer, type CompositionFile } from "@gen-stage/contract";
import { DefinitionRegistry, STAGE_CAMERA_TARGETS } from "@gen-stage/runtime";
import { scoreEntries, scoreTargets } from "./score-editor";
import {
  addCue,
  addKeyAfter,
  autosaveEligible,
  clampPercent,
  nextKeyTime,
  scoreStatusText,
  sortKeys,
  timePercent,
} from "./score-workspace";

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

describe("score workspace helpers", () => {
  it("maps times to clamped timeline percentages", () => {
    expect(timePercent(0, 30)).toBe(0);
    expect(timePercent(15, 30)).toBe(50);
    expect(timePercent(30, 30)).toBe(100);
    expect(timePercent(60, 30)).toBe(100);
    expect(timePercent(Number.NaN, 30)).toBe(0);
    expect(timePercent(10, 0)).toBe(0);
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(120)).toBe(100);
  });

  it("sorts keys and appends new keys at the next whole second", () => {
    const keys: Array<[number, number, "linear" | "ease"]> = [[5, 1, "linear"], [1, 0.5, "ease"]];
    sortKeys(keys);
    expect(keys.map((key) => key[0])).toEqual([1, 5]);

    const track = { target: "t", keys: [[0, 0.2, "linear"] as [number, number, "linear" | "ease"]] };
    expect(nextKeyTime(track, 10)).toBe(1);
    const added = addKeyAfter(track, 10);
    expect(added).toEqual([1, 0.2, "linear"]);
    expect(track.keys).toHaveLength(2);

    const capped = addKeyAfter({ target: "t", keys: [[10, 1, "linear"]] }, 10);
    expect(capped[0]).toBe(10);
  });

  it("creates a cue from the first entry or variation", () => {
    const score = {
      format: "score" as const,
      version: 1 as const,
      id: "s",
      base: { composition: "c" },
      duration: 10,
      tracks: [],
      cues: [],
    };
    const enabled = addCue(score, "grass", "dusk");
    expect(enabled).toEqual({ at: 0, action: "enabled", target: "grass", value: true });
    const variation = addCue(score, undefined, "dusk");
    expect(variation).toEqual({ at: 0, action: "variation", value: "dusk" });
    expect(addCue(score, undefined, undefined)).toBeUndefined();
    expect(score.cues).toHaveLength(2);
  });

  it("reports draft status text", () => {
    const score = {
      format: "score" as const,
      version: 1 as const,
      id: "s",
      base: { composition: "c" },
      duration: 10,
      tracks: [],
      cues: [],
    };
    expect(scoreStatusText(score, true)).toContain("unsaved draft");
    expect(scoreStatusText(score, false)).toContain("saved");
  });

  it("only autosaves already-saved drafts that are unchanged on disk", () => {
    const base = { isNew: false, dirty: true, savedId: "s", draftId: "s", changedExternally: false };
    expect(autosaveEligible(base)).toBe(true);
    expect(autosaveEligible({ ...base, isNew: true })).toBe(false);
    expect(autosaveEligible({ ...base, dirty: false })).toBe(false);
    expect(autosaveEligible({ ...base, savedId: undefined })).toBe(false);
    expect(autosaveEligible({ ...base, draftId: "other" })).toBe(false);
    expect(autosaveEligible({ ...base, changedExternally: true })).toBe(false);
  });
});
