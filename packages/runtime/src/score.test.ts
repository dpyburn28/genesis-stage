import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  defineEffect, defineGenerator, defineModulator, defineShadingLayer, type CompositionFile, type Context, type ScoreFile, type VariationFile,
} from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, ScoreEvaluator, lfoModulator } from "./index";

function setup() {
  const registry = new DefinitionRegistry();
  const generate = vi.fn(() => null);
  const setParams = vi.fn();
  registry.register(defineGenerator({
    id: "shape", apiVersion: 1, title: "Shape", version: "1", role: "generator",
    schema: {
      amount: { type: "number", default: 0, min: 0, max: 10, effect: "regenerate" },
      size: { type: "number", default: 0, effect: "regenerate" },
      opacity: { type: "number", default: 0, effect: "uniform" },
      locked: { type: "number", default: 0, effect: "uniform", automatable: false },
    },
    presets: [{ id: "large", title: "Large", params: { amount: 8 } }],
    generate,
    create: () => ({ root: new THREE.Object3D(), setParams, dispose() {} }),
  }));
  registry.register(lfoModulator);
  const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);
  const composition: CompositionFile = {
    format: "composition", version: 1, id: "base", title: "Base", seed: 1,
    stage: { size: [10, 10], fps: 60, background: "#000000" },
    elements: [{ id: "shape", definition: "shape" }],
  };
  const score: ScoreFile = {
    format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 10,
    tracks: [], cues: [],
  };
  return { registry, runtime, composition, score, generate, setParams };
}

describe("scores and modulators", () => {
  it("evaluates keys, cues and backward seeks from the base without mutation", () => {
    const { registry, runtime, composition, score } = setup();
    score.tracks = [{ target: "shape.amount", keys: [[2, 0, "ease"], [6, 8, "linear"]] }];
    score.cues = [
      { at: 5, action: "enabled", target: "shape", value: false },
      { at: 7, action: "enabled", target: "shape", value: true },
      { at: 3, action: "variation", value: "var" },
      { at: 4, action: "preset", target: "shape", value: "large" },
    ];
    const variation: VariationFile = {
      format: "variation", version: 1, id: "var", title: "Var",
      base: { composition: "base" }, overrides: { "shape.amount": 9 },
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx, variations: [variation] });
    expect(evaluator.evaluate(0).composition.elements[0].params?.amount).toBe(0);
    expect(evaluator.evaluate(4).composition.elements[0]).toMatchObject({ preset: "large", params: { amount: 4 } });
    expect(evaluator.evaluate(5).composition.elements).toEqual([]);
    expect(evaluator.evaluate(7).composition.elements[0].params?.amount).toBe(8);
    expect(evaluator.evaluate(2).composition.elements[0].preset).toBeUndefined();
    expect(composition.elements[0].params).toBeUndefined();
    evaluator.dispose();
    runtime.dispose();
  });

  it("uses a deterministic LFO and rejects conflicting or forbidden drivers", () => {
    const { registry, runtime, composition, score } = setup();
    composition.bindings = [{ target: "shape.amount", modulator: { definition: "mod.lfo", params: { rate: 1 } }, range: [2, 6] }];
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    expect(evaluator.evaluate(0).composition.elements[0].params?.amount).toBeCloseTo(4);
    expect(evaluator.evaluate(0.25).composition.elements[0].params?.amount).toBeCloseTo(6);
    expect(evaluator.evaluate(1).composition.elements[0].params?.amount).toBeCloseTo(4);
    evaluator.dispose();
    expect(() => evaluator.evaluate(0)).toThrow("disposed");
    score.tracks = [{ target: "shape.amount", keys: [[0, 1, "linear"]] }];
    expect(() => new ScoreEvaluator({ score, composition, registry, context: runtime.ctx })).toThrow("Multiple drivers");
    composition.bindings = [];
    score.tracks[0].target = "shape.locked";
    expect(() => new ScoreEvaluator({ score, composition, registry, context: runtime.ctx })).toThrow("not automatable");
    runtime.dispose();
  });

  it("coalesces non-uniform changes and applies uniform changes without rebuilding", () => {
    const { registry, runtime, composition, score, generate, setParams } = setup();
    score.tracks = [
      { target: "shape.amount", keys: [[0, 1, "linear"], [1, 2, "linear"]] },
      { target: "shape.size", keys: [[0, 1, "linear"], [1, 2, "linear"]] },
    ];
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    runtime.applyScore(evaluator, 0);
    runtime.applyScore(evaluator, 1);
    expect(generate).toHaveBeenCalledTimes(2);
    runtime.applyScore(evaluator, 1);
    expect(generate).toHaveBeenCalledTimes(2);
    evaluator.dispose();
    const uniformScore: ScoreFile = { ...score, tracks: [{ target: "shape.opacity", keys: [[0, 0, "linear"], [1, 1, "linear"]] }] };
    const uniform = new ScoreEvaluator({ score: uniformScore, composition, registry, context: runtime.ctx });
    runtime.applyScore(uniform, 0);
    runtime.applyScore(uniform, 1);
    expect(setParams).toHaveBeenCalledWith({ opacity: 1 });
    expect(generate).toHaveBeenCalledTimes(3);
    uniform.dispose();
    runtime.dispose();
  });

  it("rechecks effect determinism when a cue enables an effect", () => {
    const { registry, runtime, composition, score } = setup();
    registry.register(defineEffect({
      id: "feedback", apiVersion: 1, title: "Feedback", version: "1", role: "effect",
      deterministic: false, schema: {},
      create: () => ({ passes: [{ fragmentShader: "", feedback: true }], setParams() {}, dispose() {} }),
    }));
    composition.effects = [{ id: "fx", definition: "feedback", enabled: false }];
    score.cues = [{ at: 1, action: "enabled", target: "fx", value: true }];
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    runtime.applyScore(evaluator, 0);
    expect(() => runtime.applyScore(evaluator, 1)).toThrow("non-deterministic");
    evaluator.dispose();
    runtime.dispose();
  });

  it("disposes modulator instances after use and failed construction", () => {
    const { registry, runtime, composition, score } = setup();
    const dispose = vi.fn();
    const disposeResource = vi.fn();
    registry.register(defineModulator({
      id: "mod.test", apiVersion: 1, title: "Test", version: "1", role: "modulator",
      schema: {}, create: (ctx) => {
        ctx.resources.track({ dispose: disposeResource });
        return { value: () => 0.5, dispose };
      },
    }));
    composition.bindings = [{ target: "shape.amount", modulator: { definition: "mod.test" } }];
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    runtime.applyScore(evaluator, 0);
    expect(disposeResource).not.toHaveBeenCalled();
    evaluator.dispose();
    evaluator.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(disposeResource).toHaveBeenCalledTimes(1);
    composition.bindings.push({ target: "shape.amount", modulator: { definition: "mod.test" } });
    expect(() => new ScoreEvaluator({ score, composition, registry, context: runtime.ctx })).toThrow("Multiple drivers");
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(disposeResource).toHaveBeenCalledTimes(2);
    runtime.dispose();
  });

  it("reloads an effect when a score changes a non-uniform parameter", () => {
    const { registry, runtime, composition, score } = setup();
    const create = vi.fn((_ctx: Context, _params: { amount: number }) => ({
      passes: [{ fragmentShader: "vec4 gsEffect(vec2 uv) { return texture2D(gsInput, uv); }" }],
      setParams() {}, dispose() {},
    }));
    registry.register(defineEffect({
      id: "effect.test", apiVersion: 1, title: "Test", version: "1", role: "effect",
      schema: { amount: { type: "number", default: 0, effect: "rebuild" } }, create,
    }));
    composition.effects = [{ id: "fx", definition: "effect.test" }];
    score.tracks = [{ target: "fx.amount", keys: [[0, 0, "linear"], [1, 1, "linear"]] }];
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    runtime.applyScore(evaluator, 0);
    runtime.applyScore(evaluator, 1);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][1]).toMatchObject({ amount: 1 });
    evaluator.dispose();
    runtime.dispose();
  });

  it("coalesces layer and host rebuilds and carries both new parameter values", () => {
    const registry = new DefinitionRegistry();
    const generated = vi.fn((_params: { amount: number }) => null);
    const layerCreate = vi.fn((_ctx: Context, _params: { amount: number }) => ({
      shader: { entry: "gsLayer", source: "void gsLayer(inout vec4 p, vec2 uv) {}" },
      setParams() {}, dispose() {},
    }));
    const schema = { amount: { type: "number" as const, default: 0, effect: "rebuild" as const } };
    registry.register(defineGenerator({
      id: "host", apiVersion: 1, title: "Host", version: "1", role: "generator", schema,
      generate: generated,
      create: () => ({ root: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()), setParams() {}, dispose() {} }),
    }));
    registry.register(defineShadingLayer({
      id: "layer", apiVersion: 1, title: "Layer", version: "1", role: "shadingLayer",
      hook: "vertex", schema, create: layerCreate,
    }));
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);
    const composition: CompositionFile = {
      format: "composition", version: 1, id: "base", title: "Base", seed: 1,
      stage: { size: [10, 10], fps: 60, background: "#000000" },
      elements: [{ id: "host", definition: "host", layers: [{ id: "layer", definition: "layer" }] }],
    };
    const score: ScoreFile = {
      format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 1, cues: [],
      tracks: [
        { target: "host.amount", keys: [[0, 0, "linear"], [1, 1, "linear"]] },
        { target: "layer.amount", keys: [[0, 0, "linear"], [1, 2, "linear"]] },
      ],
    };
    const evaluator = new ScoreEvaluator({ score, composition, registry, context: runtime.ctx });
    runtime.applyScore(evaluator, 0);
    runtime.applyScore(evaluator, 1);
    expect(generated).toHaveBeenCalledTimes(2);
    expect(generated.mock.calls[1][0]).toEqual({ amount: 1 });
    expect(layerCreate).toHaveBeenCalledTimes(2);
    expect(layerCreate.mock.calls[1][1]).toEqual({ amount: 2 });
    evaluator.dispose();
    runtime.dispose();
  });
});
