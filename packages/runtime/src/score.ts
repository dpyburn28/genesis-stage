import {
  assertScoreFile,
  defineModulator,
  resolveCompositionCamera,
  resolveParams,
  resolveVariation,
  type CompositionFile,
  type Context,
  type ModulatorBinding,
  type ParamDescriptor,
  type Preset,
  type ScoreFile,
  type ScoreKey,
  type Schema,
  type VariationFile,
} from "@gen-stage/contract";
import type { DefinitionRegistry } from "./index";
import { findPreset } from "./presets";
import { RuntimeResourceTracker } from "./resources";

export const lfoModulator = defineModulator<{ rate: number; phase: number }>({
  id: "mod.lfo",
  apiVersion: 1,
  title: "LFO",
  version: "1.0.0",
  role: "modulator",
  schema: {
    rate: { type: "number", default: 1, min: 0, effect: "uniform" },
    phase: { type: "number", default: 0, effect: "uniform" },
  },
  create: (_ctx, params) => ({
    value: (t) => (Math.sin(2 * Math.PI * (params.rate * t + params.phase)) + 1) / 2,
    dispose() {},
  }),
});

type NumericDescriptor = Extract<ParamDescriptor, { type: "number" | "integer" | "seed" }>;
type AutomatableDescriptor = NumericDescriptor | Extract<ParamDescriptor, { type: "vector" }>;

export const STAGE_CAMERA_TARGETS: Readonly<Record<string, NumericDescriptor>> = {
  "stageCamera.fov": { type: "number", default: 60, min: 1, max: 179, effect: "uniform" },
  "stageCamera.near": { type: "number", default: 0.1, min: 0.001, max: 10000, effect: "uniform" },
  "stageCamera.far": { type: "number", default: 10000, min: 1, max: 1000000, effect: "uniform" },
  "stageCamera.zoom": { type: "number", default: 1, min: 0.01, max: 100, effect: "uniform" },
  "stageCamera.position.x": { type: "number", default: 0, effect: "uniform" },
  "stageCamera.position.y": { type: "number", default: 0, effect: "uniform" },
  "stageCamera.position.z": { type: "number", default: 0, effect: "uniform" },
  "stageCamera.lookAt.x": { type: "number", default: 0, effect: "uniform" },
  "stageCamera.lookAt.y": { type: "number", default: 0, effect: "uniform" },
  "stageCamera.lookAt.z": { type: "number", default: 0, effect: "uniform" },
};

const STAGE_CAMERA_ENTRY_ID = "__stageCamera__";
type Entry = { id: string; definition: string; params?: Record<string, unknown> };
type Driver = {
  target: string;
  entryId: string;
  parameter: string;
  descriptor: AutomatableDescriptor;
  value(t: number): number | number[];
};

function entries(composition: CompositionFile): Entry[] {
  return [
    ...composition.elements.flatMap((element) => [element, ...(element.layers ?? [])]),
    ...(composition.effects ?? []),
    ...(composition.rigs ?? []),
  ];
}

function numericValue(value: number, descriptor: NumericDescriptor, target: string): number {
  if (!Number.isFinite(value)) throw new Error(`Non-finite value for "${target}"`);
  if ("min" in descriptor && descriptor.min !== undefined && value < descriptor.min
    || "max" in descriptor && descriptor.max !== undefined && value > descriptor.max) {
    throw new Error(`Value for "${target}" is outside its schema range`);
  }
  return descriptor.type === "integer" || descriptor.type === "seed" ? Math.round(value) : value;
}

function validateModulatorParams(params: Record<string, unknown>, schema: Schema, prefix = ""): void {
  for (const [key, value] of Object.entries(params)) {
    const name = prefix + key;
    const descriptor = schema[key];
    if (!descriptor) throw new Error(`Unknown modulator parameter "${name}"`);
    if (descriptor.type === "group") {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`Invalid modulator parameter "${name}"`);
      }
      validateModulatorParams(value as Record<string, unknown>, descriptor.children, `${name}.`);
    } else if (descriptor.type === "number" || descriptor.type === "integer" || descriptor.type === "seed") {
      if (typeof value !== "number") throw new Error(`Invalid modulator parameter "${name}"`);
      numericValue(value, descriptor, name);
      if ((descriptor.type === "integer" || descriptor.type === "seed") && !Number.isInteger(value)) {
        throw new Error(`Modulator parameter "${name}" must be an integer`);
      }
    } else if (
      descriptor.type === "boolean" && typeof value === "boolean"
      || descriptor.type === "enum" && typeof value === "string" && descriptor.options.includes(value)
      || descriptor.type === "color" && typeof value === "string" && /^#[\da-f]{6}$/i.test(value)
      || descriptor.type === "vector" && Array.isArray(value) && value.length === descriptor.size
        && value.every((part) => typeof part === "number" && Number.isFinite(part))
      || descriptor.type === "curve" && Array.isArray(value)
    ) {
      continue;
    } else {
      throw new Error(`Invalid modulator parameter "${name}"`);
    }
  }
}

function resolveModulatorParams(params: Record<string, unknown>, schema: Schema): Record<string, unknown> {
  const resolved = resolveParams({ schema, element: params });
  for (const [key, descriptor] of Object.entries(schema)) {
    const value = params[key];
    if (descriptor.type === "group" && value && typeof value === "object" && !Array.isArray(value)) {
      resolved[key] = resolveModulatorParams(value as Record<string, unknown>, descriptor.children);
    }
  }
  return resolved;
}

function evaluateScoreKeys(keys: ScoreKey[], t: number): number {
  if (keys.length === 0 || !Number.isFinite(t)) throw new Error("Score evaluation needs keys and a finite time");
  if (t <= keys[0][0]) return keys[0][1];
  for (let index = 1; index < keys.length; index += 1) {
    const previous = keys[index - 1];
    const next = keys[index];
    if (t <= next[0]) {
      let fraction = (t - previous[0]) / (next[0] - previous[0]);
      if (previous[2] === "ease") fraction = fraction * fraction * (3 - 2 * fraction);
      return previous[1] + (next[1] - previous[1]) * fraction;
    }
  }
  return keys[keys.length - 1][1];
}

export class ScoreEvaluator {
  readonly presets: Preset[];
  private readonly score: ScoreFile;
  private readonly base: CompositionFile;
  private readonly registry: DefinitionRegistry;
  private readonly context: Context;
  private readonly resources = new RuntimeResourceTracker();
  private readonly variations: Map<string, VariationFile>;
  private readonly drivers: Driver[] = [];
  private readonly modulators: Array<{ value(t: number): number | number[]; dispose(): void }> = [];
  private disposed = false;

  get duration(): number { return this.score.duration; }
  get fps(): number { return this.base.stage.fps; }
  get hasRigs(): boolean { return Boolean(this.base.rigs?.length); }
  get cueTimes(): number[] { return [...new Set(this.score.cues.map((cue) => cue.at))].sort((a, b) => a - b); }

  constructor(options: {
    score: ScoreFile;
    composition: CompositionFile;
    variations?: VariationFile[];
    registry: DefinitionRegistry;
    context: Context;
    presets?: Preset[];
  }) {
    assertScoreFile(options.score);
    this.score = structuredClone(options.score);
    this.registry = options.registry;
    this.context = options.context;
    this.presets = structuredClone(options.presets ?? []);
    this.base = structuredClone(options.composition);
    if (this.base.id !== this.score.base.composition) throw new Error("Score base composition does not match");
    const targets = new Map<string, Entry>();
    for (const entry of entries(this.base)) {
      if (targets.has(entry.id)) throw new Error(`Duplicate composition target id: ${entry.id}`);
      targets.set(entry.id, entry);
    }
    this.variations = new Map();
    for (const variation of options.variations ?? []) {
      if (this.variations.has(variation.id)) throw new Error(`Duplicate variation id: ${variation.id}`);
      if (variation.base.composition !== this.base.id) throw new Error(`Variation "${variation.id}" has a different base`);
      this.variations.set(variation.id, structuredClone(variation));
    }
    const requireVariation = (id: string) => {
      if (!this.variations.has(id)) throw new Error(`Missing variation: ${id}`);
    };
    if (this.score.base.variation) requireVariation(this.score.base.variation);
    for (const cue of this.score.cues) {
      if (cue.action === "variation") requireVariation(cue.value);
      else {
        const target = targets.get(cue.target);
        if (!target) throw new Error(`Unknown cue target: ${cue.target}`);
        if (cue.action === "preset"
          && !findPreset(options.registry.require(target.definition), cue.value, this.presets)) {
          throw new Error(`Unknown preset "${cue.value}" for "${cue.target}"`);
        }
      }
    }
    const driverTargets = new Set<string>();
    const targetFor = (path: string, allowVector = false) => {
      const cameraDescriptor = STAGE_CAMERA_TARGETS[path];
      if (cameraDescriptor) {
        if (driverTargets.has(path)) throw new Error(`Multiple drivers for "${path}"`);
        driverTargets.add(path);
        return { entryId: STAGE_CAMERA_ENTRY_ID, parameter: path.slice("stageCamera.".length), descriptor: cameraDescriptor as AutomatableDescriptor };
      }
      const separator = path.lastIndexOf(".");
      const entryId = path.slice(0, separator);
      const parameter = path.slice(separator + 1);
      const entry = targets.get(entryId);
      if (separator <= 0 || !entry || !parameter || parameter === "enabled" || parameter === "preset") {
        throw new Error(`Unknown automation target: ${path}`);
      }
      const definition = options.registry.require(entry.definition);
      const descriptor = (definition.schema as Schema)[parameter];
      const isScalar = descriptor && (descriptor.type === "number" || descriptor.type === "integer" || descriptor.type === "seed");
      const isVector = allowVector && descriptor?.type === "vector";
      if (!isScalar && !isVector) {
        throw new Error(`Automation target "${path}" must be numeric`);
      }
      if (descriptor.automatable === false) throw new Error(`Automation target "${path}" is not automatable`);
      if (driverTargets.has(path)) throw new Error(`Multiple drivers for "${path}"`);
      driverTargets.add(path);
      return { entryId, parameter, descriptor: descriptor as AutomatableDescriptor };
    };
    try {
      for (const track of this.score.tracks) {
        const target = targetFor(track.target, false);
        const scalarDesc = target.descriptor as NumericDescriptor;
        for (const key of track.keys) numericValue(key[1], scalarDesc, track.target);
        this.drivers.push({ target: track.target, ...target, value: (t) => evaluateScoreKeys(track.keys, t) });
      }
      for (const binding of this.base.bindings ?? []) {
        this.addBinding(binding, (path) => targetFor(path, true), options.registry, { ...options.context, resources: this.resources });
      }
    } catch (error) {
      for (const modulator of this.modulators.reverse()) modulator.dispose();
      this.resources.dispose();
      throw error;
    }
  }

  private addBinding(
    binding: ModulatorBinding,
    targetFor: (path: string) => { entryId: string; parameter: string; descriptor: AutomatableDescriptor },
    registry: DefinitionRegistry,
    context: Context,
  ): void {
    if (!binding || typeof binding !== "object" || typeof binding.target !== "string"
      || !binding.modulator || typeof binding.modulator.definition !== "string"
      || (binding.modulator.params !== undefined && (binding.modulator.params === null
        || typeof binding.modulator.params !== "object" || Array.isArray(binding.modulator.params)))
      || (binding.range !== undefined && (!Array.isArray(binding.range) || binding.range.length !== 2
        || !binding.range.every((value) => typeof value === "number" && Number.isFinite(value))))) {
      throw new Error("Invalid modulator binding");
    }
    const target = targetFor(binding.target);
    const definition = registry.require(binding.modulator.definition);
    if ("members" in definition || definition.role !== "modulator") {
      throw new Error(`Definition "${binding.modulator.definition}" is not a modulator`);
    }
    const params = binding.modulator.params ?? {};
    validateModulatorParams(params, definition.schema as Schema);
    const instance = definition.create(context, resolveModulatorParams(params, definition.schema as Schema));
    this.modulators.push(instance);
    const range = binding.range;
    if (range && target.descriptor.type !== "vector") {
      numericValue(range[0], target.descriptor, binding.target);
      numericValue(range[1], target.descriptor, binding.target);
    }
    this.drivers.push({
      target: binding.target, ...target,
      value: (t) => {
        const value = instance.value(t);
        if (target.descriptor.type === "vector") {
          const size = target.descriptor.size;
          const parts = typeof value === "number" ? Array.from({ length: size }, () => value) : value;
          if (!Array.isArray(parts) || parts.length !== size || !parts.every((v) => typeof v === "number" && Number.isFinite(v))) {
            throw new Error(`Modulator for "${binding.target}" must return a finite vector of size ${size}`);
          }
          if (range) {
            return parts.map((v) => {
              if (v < 0 || v > 1) throw new Error(`Modulator for "${binding.target}" must return 0..1`);
              return range[0] + (range[1] - range[0]) * v;
            });
          }
          return parts;
        }
        if (typeof value !== "number" || !Number.isFinite(value)) {
          throw new Error(`Modulator for "${binding.target}" must return a finite scalar`);
        }
        if (range) {
          if (value < 0 || value > 1) throw new Error(`Modulator for "${binding.target}" must return 0..1`);
          return range[0] + (range[1] - range[0]) * value;
        }
        return value;
      },
    });
  }

  evaluate(t: number): { composition: CompositionFile; warnings: string[] } {
    if (this.disposed) throw new Error("Score evaluator is disposed");
    if (!Number.isFinite(t) || t < 0 || t > this.score.duration) throw new Error("Time is outside the score");
    let variationId = this.score.base.variation;
    const overrides: Record<string, unknown> = {};
    const cues = [...this.score.cues].sort((a, b) => a.at - b.at);
    for (const cue of cues) {
      if (cue.at > t) break;
      if (cue.action === "variation") variationId = cue.value;
      else overrides[`${cue.target}.${cue.action}`] = cue.value;
    }
    const variation = variationId ? this.variations.get(variationId) : undefined;
    const resolved = resolveVariation(this.base, {
      format: "variation", version: 1, id: variationId ?? "", title: "",
      base: { composition: this.base.id },
      overrides: { ...variation?.overrides, ...overrides },
    }, (definition) => this.registry.get(definition)?.schema as Schema | undefined);
    const targets = new Map(entries(resolved.composition).map((entry) => [entry.id, entry]));
    for (const driver of this.drivers) {
      const rawEvaluated = driver.value(t);
      if (driver.descriptor.type === "vector") {
        const entry = targets.get(driver.entryId);
        if (entry && Array.isArray(rawEvaluated)) {
          entry.params = { ...entry.params, [driver.parameter]: rawEvaluated };
        }
        continue;
      }
      const evaluated = numericValue(rawEvaluated as number, driver.descriptor, driver.target);
      if (driver.entryId === STAGE_CAMERA_ENTRY_ID) {
        const camera = (resolved.composition.camera ??= {});
        if (driver.parameter === "fov" || driver.parameter === "near" || driver.parameter === "far" || driver.parameter === "zoom") {
          camera[driver.parameter] = evaluated;
        } else if (driver.parameter.startsWith("position.")) {
          const axis = driver.parameter.slice("position.".length);
          const pos = camera.position ?? [...resolveCompositionCamera(camera).position];
          if (axis === "x") pos[0] = evaluated;
          else if (axis === "y") pos[1] = evaluated;
          else if (axis === "z") pos[2] = evaluated;
          camera.position = pos;
        } else if (driver.parameter.startsWith("lookAt.")) {
          const axis = driver.parameter.slice("lookAt.".length);
          const resolvedCamera = resolveCompositionCamera(camera);
          const lookAt = (camera.lookAt ??= { mode: resolvedCamera.lookAt.mode });
          const point = lookAt.point ?? [...resolvedCamera.lookAt.point];
          if (axis === "x") point[0] = evaluated;
          else if (axis === "y") point[1] = evaluated;
          else if (axis === "z") point[2] = evaluated;
          lookAt.point = point;
        }
        continue;
      }
      const entry = targets.get(driver.entryId);
      if (entry) {
        entry.params = { ...entry.params, [driver.parameter]: evaluated };
      }
    }
    return resolved;
  }

  assertCompatible(registry: DefinitionRegistry, context: Context): void {
    if (registry !== this.registry || context !== this.context) {
      throw new Error("Score evaluator belongs to a different runtime");
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const modulator of this.modulators.reverse()) modulator.dispose();
    this.resources.dispose();
  }
}
