import * as THREE from "three";
import {
  CONTRACT_API_VERSION,
  createSeededRandom,
  resolveElementTransform,
  resolveParams,
  resolveSeed,
  type BundleDefinition,
  type CompositionElement,
  type CompositionEffect,
  type CompositionLayer,
  type Context,
  type EffectDefinition,
  type EffectInstance,
  type ElementTransform,
  type ElementTransformInput,
  type FieldInstance,
  type Fields,
  type GeneratorInstance,
  type ModulatorBinding,
  type ParamDescriptor,
  type RegisteredDefinition,
  type RigDefinition,
  type RigInstance,
  type RoleDefinition,
  type SampledField,
  type CompositionFile,
  type Preset,
  type Schema,
  type ShadingLayerDefinition,
  type ShadingLayerInstance,
  type SimulationInstance,
} from "@gen-stage/contract";
import { attachShadingLayers, type AttachedShadingLayer } from "./shading";
import { EffectStack } from "./effects";
import { ScoreEvaluator, STAGE_CAMERA_TARGETS } from "./score";
import { findPreset } from "./presets";
import { RuntimeResourceTracker } from "./resources";

export type { Recorder, RecorderOutput } from "./recorder";
export { encodeSilentWebM, type OfflineVideoOptions, type OfflineVideoTarget } from "./encode-silent-webm";
export { ScoreEvaluator, STAGE_CAMERA_TARGETS, lfoModulator } from "./score";
export { ScorePlayback } from "./playback";
export { recordScore } from "./record-score";

export class DefinitionRegistry {
  private readonly definitions = new Map<string, RegisteredDefinition>();
  revision = 0;

  register(definition: RegisteredDefinition): void {
    if (this.definitions.has(definition.id)) {
      throw new Error(`Duplicate definition id: ${definition.id}`);
    }
    const definitions = "members" in definition ? [definition, ...definition.members] : [definition];
    for (const candidate of definitions) {
      if (candidate.apiVersion !== CONTRACT_API_VERSION) {
        throw new Error(
          `Definition "${candidate.id}" uses unsupported apiVersion ${candidate.apiVersion}; this runtime supports ${CONTRACT_API_VERSION}`,
        );
      }
    }
    this.definitions.set(definition.id, definition);
    this.revision += 1;
  }

  get(id: string): RegisteredDefinition | undefined {
    return this.definitions.get(id);
  }

  require(id: string): RegisteredDefinition {
    const definition = this.definitions.get(id);
    if (!definition) throw new Error(`Missing definition: ${id}`);
    return definition;
  }

  clear(): void {
    this.definitions.clear();
    this.revision += 1;
  }

  list(): RegisteredDefinition[] {
    return [...this.definitions.values()];
  }
}

export class PerformanceClock {
  t = 0;
  dt = 0;

  advance(fixedStepSeconds: number): void {
    if (!Number.isFinite(fixedStepSeconds) || fixedStepSeconds < 0) {
      throw new Error("Clock step must be a finite non-negative number");
    }
    this.dt = fixedStepSeconds;
    this.t += fixedStepSeconds;
  }

  reset(): void {
    this.t = 0;
    this.dt = 0;
  }

  set(t: number, dt = 0): void {
    if (!Number.isFinite(t) || t < 0 || !Number.isFinite(dt) || dt < 0) {
      throw new Error("Clock time and step must be finite non-negative numbers");
    }
    this.t = t;
    this.dt = dt;
  }
}

export class AudioTransport {
  private playing = false;
  readonly clock: PerformanceClock;
  readonly duration: number;

  constructor(clock: PerformanceClock, duration: number) {
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(clock.t)
      || clock.t < 0 || clock.t > duration) {
      throw new Error("Audio transport needs a positive duration and a clock within that duration");
    }
    this.clock = clock;
    this.duration = duration;
  }

  get currentTime(): number { return this.clock.t; }
  get isPlaying(): boolean { return this.playing; }

  play(): void {
    if (this.clock.t >= this.duration) throw new Error("Seek before playing from the end of the transport");
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
    this.clock.set(this.clock.t);
  }

  seek(time: number): void {
    if (!Number.isFinite(time) || time < 0 || time > this.duration) {
      throw new Error("Time is outside the audio transport");
    }
    this.clock.set(time);
    if (time === this.duration) this.playing = false;
  }

  advance(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Invalid audio transport step");
    if (!this.playing) throw new Error("Audio transport is paused");
    const time = Math.min(this.duration, this.clock.t + seconds);
    this.clock.set(time, time - this.clock.t);
    if (time === this.duration) this.playing = false;
  }
}

export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  readonly renderer: THREE.WebGLRenderer;
  private resizeObserver?: ResizeObserver;
  private running = false;
  private animationFrame = 0;
  private lastFrameTime = 0;

  constructor(canvas: HTMLCanvasElement, size: [number, number] = [1920, 1080]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.camera.position.set(0, 1.5, 6);
    this.setSize(size[0], size[1]);
  }

  setSize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  start(clock: PerformanceClock, update: (clock: PerformanceClock) => void, render?: () => void): void {
    if (this.running) return;
    this.running = true;
    const frame = (timeMilliseconds: number) => {
      if (!this.running) return;
      const nowSeconds = timeMilliseconds / 1000;
      if (this.lastFrameTime === 0) this.lastFrameTime = nowSeconds;
      const dt = Math.max(0, nowSeconds - this.lastFrameTime);
      this.lastFrameTime = nowSeconds;
      clock.advance(dt);
      update(clock);
      if (render) render();
      else this.renderer.render(this.scene, this.camera);
      this.animationFrame = requestAnimationFrame(frame);
    };
    this.animationFrame = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
  }

  dispose(): void {
    this.stop();
    this.resizeObserver?.disconnect();
    this.renderer.dispose();
  }
}

export class RuntimeFields implements Fields {
  private readonly fields = new Map<string, SampledField>();

  set<S>(capability: string, field: SampledField<S>): void {
    this.fields.set(capability, field);
  }

  get<S>(capability: string): SampledField<S> | undefined {
    return this.fields.get(capability) as SampledField<S> | undefined;
  }

  listCapabilities(): string[] {
    return [...this.fields.keys()];
  }

  clear(): void {
    this.fields.clear();
  }
}

interface LoadedLayer {
  id: string;
  config: CompositionLayer;
  definition: ShadingLayerDefinition<Record<string, unknown>>;
  params: Record<string, unknown>;
  instance: ShadingLayerInstance<Record<string, unknown>>;
}

interface LoadedElement {
  id: string;
  definition: RegisteredDefinition;
  params: Record<string, unknown>;
  resolvedSeed: number;
  layerConfigs: CompositionLayer[];
  layers: LoadedLayer[];
  members: Array<{
    kind: "field" | "generator" | "simulation";
    definition: RoleDefinition;
    instance: FieldInstance<Record<string, unknown>, unknown> | GeneratorInstance<Record<string, unknown>>
      | SimulationInstance<Record<string, unknown>>;
  }>;
  roots: THREE.Object3D[];
  transform: ElementTransform;
  container?: THREE.Group;
  presets: Preset[];
}

interface LoadedEffect {
  id: string;
  definition: EffectDefinition<Record<string, unknown>>;
  params: Record<string, unknown>;
  mix: number;
  instance: EffectInstance<Record<string, unknown>>;
}

interface LoadedRig {
  id: string;
  definition: RigDefinition<Record<string, unknown>>;
  params: Record<string, unknown>;
  instance: RigInstance<Record<string, unknown>>;
}

type NumericDescriptor = Extract<ParamDescriptor, { type: "number" | "integer" | "seed" }>;
type AutomatableDescriptor = NumericDescriptor | Extract<ParamDescriptor, { type: "vector" }>;

interface LoadedBinding {
  target: string;
  entryId: string;
  parameter: string;
  kind: "element" | "layer" | "effect" | "rig" | "stageCamera";
  descriptor: AutomatableDescriptor;
  instance: { value(t: number): number | number[]; dispose(): void };
  range?: [number, number];
}

export interface RuntimeCheckpoint {
  time: number;
  dt: number;
  simulations: Array<{ id: string; member: number; state: Uint8Array }>;
  bytes: number;
}

export class CompositionRuntime {
  readonly clock = new PerformanceClock();
  readonly fields = new RuntimeFields();
  readonly resources = new RuntimeResourceTracker();
  readonly ctx: Context;
  private readonly loaded = new Map<string, LoadedElement>();
  private readonly effects: LoadedEffect[] = [];
  private readonly rigs: LoadedRig[] = [];
  private readonly bindings: LoadedBinding[] = [];
  private lastCameraRigTarget?: [number, number, number];
  private lastScoreCameraTarget?: [number, number, number];
  rigPaused = false;
  private effectStack?: EffectStack;
  private scoreState?: { evaluator: ScoreEvaluator; composition: CompositionFile; presets: string };
  readonly registry: DefinitionRegistry;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly renderer: Context["renderer"];

  constructor(
    registry: DefinitionRegistry,
    scene: THREE.Scene,
    camera: THREE.Camera,
    renderer: Context["renderer"],
  ) {
    this.registry = registry;
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.ctx = {
      renderer,
      camera,
      mode: "live",
      time: { t: this.clock.t, dt: this.clock.dt },
      fields: this.fields,
      random: createSeededRandom,
      resources: this.resources,
    };
  }

  load(composition: CompositionFile, presets: Preset[] = [], mode: "live" | "offline" | "scored" = "live"): void {
    if (composition.format !== "composition") {
      throw new Error(`Expected a composition file, received ${composition.format}`);
    }
    if (composition.version !== 1) {
      throw new Error(`Unsupported composition version: ${composition.version}`);
    }
    const targetIds = new Set<string>();
    for (const element of composition.elements) {
      if (targetIds.has(element.id)) {
        throw new Error(`Duplicate composition target id: ${element.id}`);
      }
      targetIds.add(element.id);
      for (const layer of element.layers ?? []) {
        if (targetIds.has(layer.id)) {
          throw new Error(`Duplicate composition target id: ${layer.id}`);
        }
        targetIds.add(layer.id);
        const layerDefinition = this.registry.get(layer.definition);
        if (!layerDefinition) {
          throw new Error(`Missing definition: ${layer.definition}`);
        }
        if ("members" in layerDefinition || layerDefinition.role !== "shadingLayer") {
          throw new Error(`Definition "${layer.definition}" is not a shading layer`);
        }
      }
    }
    const effectConfigs = (composition.effects ?? []).filter((effect) => effect.enabled !== false);
    for (const effect of composition.effects ?? []) {
      if (targetIds.has(effect.id)) throw new Error(`Duplicate composition target id: ${effect.id}`);
      targetIds.add(effect.id);
      if (effect.mix !== undefined && (!Number.isFinite(effect.mix) || effect.mix < 0 || effect.mix > 1)) {
        throw new Error(`Effect "${effect.id}" mix must be between 0 and 1`);
      }
      const definition = this.registry.require(effect.definition);
      if ("members" in definition || definition.role !== "effect") {
        throw new Error(`Definition "${effect.definition}" is not an effect`);
      }
      if (effect.enabled !== false && mode !== "live" && definition.deterministic === false) {
        throw new Error(`Effect "${effect.id}" is non-deterministic and cannot be used for ${mode} rendering`);
      }
    }
    let cameraRigCount = 0;
    for (const rig of composition.rigs ?? []) {
      if (targetIds.has(rig.id)) throw new Error(`Duplicate composition target id: ${rig.id}`);
      targetIds.add(rig.id);
      const definition = this.registry.require(rig.definition);
      if ("members" in definition || definition.role !== "rig") {
        throw new Error(`Definition "${rig.definition}" is not a rig`);
      }
      if ((definition.rigKind ?? "camera") === "camera") {
        cameraRigCount += 1;
        if (cameraRigCount > 1) {
          throw new Error("Only one rig may control the camera at a time");
        }
      }
    }

    this.dispose();

    try {
      this.ctx.mode = mode;
      const ordered = this.resolveElementOrder(composition);
      for (const element of ordered) {
        const definition = this.registry.require(element.definition);
        const preset = findPreset(definition, element.preset, presets);
        const params = resolveParams({
          schema: definition.schema as Schema,
          preset: preset?.params,
          element: element.params as Record<string, unknown>,
        });
        const seedParam = typeof params.seed === "number" ? params.seed : 1;
        const resolvedSeed = resolveSeed(composition.seed, seedParam);
        this.createElement(
          element.id,
          definition,
          params,
          resolvedSeed,
          element.layers ?? [],
          presets,
          element.transform,
        );
      }
      for (const effect of effectConfigs) this.createEffect(effect, presets);
      for (const rig of composition.rigs ?? []) {
        const definition = this.registry.require(rig.definition);
        if ("members" in definition || definition.role !== "rig") throw new Error(`Definition "${rig.definition}" is not a rig`);
        for (const requirement of definition.requires ?? []) {
          if (!requirement.optional && !this.fields.get(requirement.capability)) {
            throw new Error(`Rig "${rig.id}" requires ${requirement.capability}`);
          }
        }
        const params = resolveParams({
          schema: definition.schema as Schema,
          preset: findPreset(definition, rig.preset, presets)?.params,
          element: rig.params,
        });
        const instance = definition.create(this.ctx, params);
        if (instance.root instanceof THREE.Object3D) {
          this.scene.add(instance.root);
        }
        this.rigs.push({ id: rig.id, definition, params, instance });
      }
      if (mode === "live") {
        for (const binding of composition.bindings ?? []) {
          this.createLiveBinding(binding);
        }
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  get deterministic(): boolean {
    return this.effects.every((effect) => effect.definition.deterministic !== false);
  }

  render(): void {
    if (!(this.renderer instanceof THREE.WebGLRenderer)) {
      throw new Error("Rendering requires a WebGLRenderer");
    }
    if (this.effects.length === 0) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.effectStack ??= new EffectStack(
      this.renderer,
      this.scene,
      this.camera,
      this.effects.map((effect) => ({ passes: effect.instance.passes, mix: effect.mix })),
    );
    this.effectStack.render(this.clock.t, this.clock.dt);
  }

  setEffectParams(id: string, changed: Record<string, unknown>): void {
    this.scoreState = undefined;
    const effect = this.effects.find((candidate) => candidate.id === id);
    if (!effect) throw new Error(`No loaded effect: ${id}`);
    const uniformOnly = Object.keys(changed).every((key) => {
      const descriptor = effect.definition.schema[key];
      return descriptor && "effect" in descriptor && descriptor.effect === "uniform";
    });
    if (!uniformOnly) throw new Error(`Effect "${id}" requires a composition reload for non-uniform changes`);
    effect.instance.setParams(changed);
    Object.assign(effect.params, changed);
  }

  private createEffect(config: CompositionEffect, presets: Preset[]): void {
    const definition = this.registry.require(config.definition);
    if ("members" in definition || definition.role !== "effect") {
      throw new Error(`Definition "${config.definition}" is not an effect`);
    }
    const params = resolveParams({
      schema: definition.schema as Schema,
      preset: findPreset(definition, config.preset, presets)?.params,
      element: config.params,
    });
    const instance = definition.create(this.ctx, params);
    if (instance.passes.length === 0) {
      instance.dispose();
      throw new Error(`Effect "${config.id}" must provide at least one pass`);
    }
    if (definition.deterministic !== false && instance.passes.some((pass) => pass.feedback)) {
      instance.dispose();
      throw new Error(`Effect "${config.id}" uses feedback and must declare deterministic: false`);
    }
    this.effects.push({ id: config.id, definition, params, instance, mix: config.mix ?? 1 });
  }

  update(): void {
    this.ctx.time.t = this.clock.t;
    this.ctx.time.dt = this.clock.dt;
    if (!this.scoreState && this.bindings.length > 0) {
      this.applyLiveBindings();
    }
    for (const element of this.loaded.values()) {
      for (const member of element.members) {
        member.instance.update?.(this.clock.dt, this.ctx);
      }
      for (const layer of element.layers) {
        layer.instance.update?.(this.clock.dt, this.ctx);
      }
    }
    this.updateRig();
  }

  private createLiveBinding(binding: ModulatorBinding): void {
    const modDef = this.registry.require(binding.modulator.definition);
    if ("members" in modDef || modDef.role !== "modulator") {
      throw new Error(`Definition "${binding.modulator.definition}" is not a modulator`);
    }
    const modParams = resolveParams({
      schema: modDef.schema as Schema,
      element: binding.modulator.params,
    });

    let entryId = "";
    let parameter = "";
    let kind: LoadedBinding["kind"] | undefined;
    let descriptor: AutomatableDescriptor | undefined;
    const isModTarget = (desc: ParamDescriptor | undefined): desc is AutomatableDescriptor =>
      Boolean(desc && (desc.type === "number" || desc.type === "integer" || desc.type === "seed" || desc.type === "vector"));

    if (binding.target.startsWith("stageCamera.")) {
      const desc = STAGE_CAMERA_TARGETS[binding.target];
      if (!desc) throw new Error(`Unknown modulation target: ${binding.target}`);
      entryId = "__stageCamera__";
      parameter = binding.target.slice("stageCamera.".length);
      kind = "stageCamera";
      descriptor = desc;
    } else {
      const sep = binding.target.lastIndexOf(".");
      if (sep <= 0) throw new Error(`Unknown modulation target: ${binding.target}`);
      entryId = binding.target.slice(0, sep);
      parameter = binding.target.slice(sep + 1);
      const element = this.loaded.get(entryId);
      if (element) {
        const desc = (element.definition.schema as Schema)[parameter];
        if (isModTarget(desc)) {
          kind = "element";
          descriptor = desc;
        }
      }
      if (!kind) {
        for (const el of this.loaded.values()) {
          const layer = el.layers.find((l) => l.id === entryId);
          if (layer) {
            const desc = (layer.definition.schema as Schema)[parameter];
            if (isModTarget(desc)) {
              kind = "layer";
              descriptor = desc;
            }
            break;
          }
        }
      }
      if (!kind) {
        const effect = this.effects.find((e) => e.id === entryId);
        if (effect) {
          const desc = (effect.definition.schema as Schema)[parameter];
          if (isModTarget(desc)) {
            kind = "effect";
            descriptor = desc;
          }
        }
      }
      if (!kind) {
        const rig = this.rigs.find((r) => r.id === entryId);
        if (rig) {
          const desc = (rig.definition.schema as Schema)[parameter];
          if (isModTarget(desc)) {
            kind = "rig";
            descriptor = desc;
          }
        }
      }
    }

    if (!kind || !descriptor) {
      throw new Error(`Unknown or non-numeric modulation target: ${binding.target}`);
    }
    const instance = modDef.create(this.ctx, modParams);
    this.bindings.push({
      target: binding.target,
      entryId,
      parameter,
      kind,
      descriptor,
      instance,
      range: binding.range ? [...binding.range] as [number, number] : undefined,
    });
  }

  private applyLiveBindings(): void {
    for (const binding of this.bindings) {
      const raw = binding.instance.value(this.clock.t);
      let value: number | number[];
      if (binding.descriptor.type === "vector") {
        const size = binding.descriptor.size;
        const parts = typeof raw === "number" ? Array.from({ length: size }, () => raw) : raw;
        if (!Array.isArray(parts) || parts.length !== size || !parts.every((v) => typeof v === "number" && Number.isFinite(v))) {
          continue;
        }
        value = binding.range
          ? parts.map((v) => binding.range![0] + (binding.range![1] - binding.range![0]) * v)
          : parts;
      } else {
        if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
        let scalar = binding.range
          ? binding.range[0] + (binding.range[1] - binding.range[0]) * raw
          : raw;
        if ("min" in binding.descriptor && binding.descriptor.min !== undefined) {
          scalar = Math.max(binding.descriptor.min, scalar);
        }
        if ("max" in binding.descriptor && binding.descriptor.max !== undefined) {
          scalar = Math.min(binding.descriptor.max, scalar);
        }
        if (binding.descriptor.type === "integer" || binding.descriptor.type === "seed") {
          scalar = Math.round(scalar);
        }
        value = scalar;
      }

      if (binding.kind === "element") {
        const element = this.loaded.get(binding.entryId);
        if (!element) continue;
        element.params[binding.parameter] = value;
        if (binding.descriptor.effect === "uniform") {
          for (const member of element.members) member.instance.setParams({ [binding.parameter]: value });
        }
      } else if (binding.kind === "layer") {
        for (const element of this.loaded.values()) {
          const layer = element.layers.find((l) => l.id === binding.entryId);
          if (!layer) continue;
          layer.params[binding.parameter] = value;
          if (binding.descriptor.effect === "uniform") {
            layer.instance.setParams({ [binding.parameter]: value });
          }
          break;
        }
      } else if (binding.kind === "effect") {
        const effect = this.effects.find((e) => e.id === binding.entryId);
        if (!effect) continue;
        effect.params[binding.parameter] = value;
        if (binding.descriptor.effect === "uniform") {
          effect.instance.setParams({ [binding.parameter]: value });
        }
      } else if (binding.kind === "rig") {
        const rig = this.rigs.find((r) => r.id === binding.entryId);
        if (!rig || this.rigPaused) continue;
        rig.params[binding.parameter] = value;
        rig.instance.setParams?.({ [binding.parameter]: value });
      } else if (binding.kind === "stageCamera" && typeof value === "number") {
        if (this.camera instanceof THREE.PerspectiveCamera) {
          if (binding.parameter === "fov" && value > 0 && value < 180) {
            this.camera.fov = value;
            this.camera.updateProjectionMatrix();
          } else if (binding.parameter === "near" && value > 0 && value < this.camera.far) {
            this.camera.near = value;
            this.camera.updateProjectionMatrix();
          } else if (binding.parameter === "far" && value > this.camera.near) {
            this.camera.far = value;
            this.camera.updateProjectionMatrix();
          } else if (binding.parameter === "zoom" && value > 0) {
            this.camera.zoom = value;
            this.camera.updateProjectionMatrix();
          }
        }
        if (!this.rigPaused && !this.rigs.length) {
          if (binding.parameter === "position.x") this.camera.position.x = value;
          else if (binding.parameter === "position.y") this.camera.position.y = value;
          else if (binding.parameter === "position.z") this.camera.position.z = value;
        }
      }
    }
  }

  captureCheckpoint(maxBytes: number): RuntimeCheckpoint | undefined {
    if (!this.scoreState) return undefined;
    if (this.rigs.some((rig) => rig.definition.checkpointStateless === false)) return undefined;
    if (this.effects.some((effect) => effect.definition.deterministic === false)) return undefined;
    const simulations: RuntimeCheckpoint["simulations"] = [];
    let bytes = 0;
    for (const element of this.loaded.values()) {
      if (element.layers.some((layer) => layer.definition.checkpointStateless === false)) return undefined;
      for (const [member, entry] of element.members.entries()) {
        if (entry.kind === "simulation") {
          const instance = entry.instance as SimulationInstance<Record<string, unknown>>;
          const state = instance.checkpoint();
          if (!(state instanceof Uint8Array)) throw new Error(`Simulation "${element.id}" returned an invalid checkpoint`);
          bytes += state.byteLength;
          if (bytes > maxBytes) return undefined;
          simulations.push({ id: element.id, member, state: state.slice() });
        } else if (entry.definition.checkpointStateless !== true) return undefined;
      }
    }
    if (!simulations.length) return undefined;
    return { time: this.clock.t, dt: this.clock.dt, simulations, bytes };
  }

  restoreCheckpoint(evaluator: ScoreEvaluator, checkpoint: RuntimeCheckpoint): string[] {
    this.dispose();
    this.resetRigTarget();
    this.clock.set(checkpoint.time, checkpoint.dt);
    this.ctx.time.t = checkpoint.time;
    this.ctx.time.dt = checkpoint.dt;
    const warnings = this.applyScore(evaluator, checkpoint.time);
    const snapshots = new Map(checkpoint.simulations.map((item) => [`${item.id}:${item.member}`, item.state]));
    let restored = 0;
    for (const element of this.loaded.values()) {
      if (element.layers.some((layer) => layer.definition.checkpointStateless === false)) {
        throw new Error("Checkpoint no longer matches the composition");
      }
      for (const [index, entry] of element.members.entries()) {
        if (entry.kind === "simulation") {
          const state = snapshots.get(`${element.id}:${index}`);
          if (!state) throw new Error(`Missing checkpoint for simulation "${element.id}"`);
          (entry.instance as SimulationInstance<Record<string, unknown>>).restore(state.slice());
          restored += 1;
        } else {
          if (entry.definition.checkpointStateless !== true) throw new Error("Checkpoint no longer matches the composition");
          entry.instance.update?.(checkpoint.dt, this.ctx);
        }
      }
    }
    if (
      restored !== checkpoint.simulations.length
      || this.rigs.some((rig) => rig.definition.checkpointStateless === false)
      || this.effects.some((effect) => effect.definition.deterministic === false)
    ) {
      throw new Error("Checkpoint no longer matches the composition");
    }
    this.updateRig();
    return warnings;
  }

  updateRig(): void {
    this.ctx.time.t = this.clock.t;
    this.ctx.time.dt = this.clock.dt;
    for (const rig of this.rigs) {
      const isCameraRig = (rig.definition.rigKind ?? "camera") === "camera";
      if (isCameraRig && this.rigPaused) continue;
      rig.instance.update?.(this.clock.dt, this.ctx);
      if (isCameraRig) {
        const target = rig.instance.cameraTarget?.();
        if (target) this.lastCameraRigTarget = target;
      }
    }
  }

  get hasRig(): boolean {
    return this.rigs.length > 0;
  }

  get hasCameraRig(): boolean {
    return this.rigs.some((rig) => (rig.definition.rigKind ?? "camera") === "camera");
  }

  get cameraRigTarget(): [number, number, number] | undefined {
    return this.lastCameraRigTarget;
  }

  get scoreCameraTarget(): [number, number, number] | undefined {
    return this.lastScoreCameraTarget;
  }

  resetRigTarget(): void {
    this.lastCameraRigTarget = undefined;
    this.lastScoreCameraTarget = undefined;
  }

  setCameraRigTarget(target: [number, number, number]): boolean {
    let handled = false;
    for (const rig of this.rigs) {
      if (rig.instance.setCameraTarget) {
        rig.instance.setCameraTarget(target);
        this.lastCameraRigTarget = rig.instance.cameraTarget?.() ?? [...target];
        handled = true;
      }
    }
    return handled;
  }

  getRenderableElementIds(): string[] {
    const ids: string[] = [];
    for (const [id, element] of this.loaded) {
      if (element.container && element.roots.length > 0) ids.push(id);
    }
    return ids;
  }

  getFieldCapabilities(): string[] {
    return this.fields.listCapabilities();
  }

  getField(capability: string): SampledField | undefined {
    return this.fields.get(capability);
  }

  getElementContainer(id: string): THREE.Group | undefined {
    return this.loaded.get(id)?.container;
  }

  getElementIdForObject(object: THREE.Object3D | null): string | undefined {
    let current: THREE.Object3D | null = object;
    while (current) {
      const elementId = current.userData?.elementId;
      if (typeof elementId === "string" && this.loaded.has(elementId)) {
        return elementId;
      }
      current = current.parent;
    }
    return undefined;
  }

  getElementWorldCenter(id: string): [number, number, number] | undefined {
    const element = this.loaded.get(id);
    if (!element?.container) return undefined;
    element.container.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(element.container);
    if (!bounds.isEmpty()) {
      const center = bounds.getCenter(new THREE.Vector3());
      return [center.x, center.y, center.z];
    }
    const position = element.container.getWorldPosition(new THREE.Vector3());
    return [position.x, position.y, position.z];
  }

  setRigParams(id: string, changed: Record<string, unknown>): void {
    this.scoreState = undefined;
    const rig = this.rigs.find((candidate) => candidate.id === id);
    if (!rig) throw new Error(`No loaded rig: ${id}`);
    const params = { ...rig.params, ...changed };
    if (rig.instance.setParams) rig.instance.setParams(changed);
    else {
      const instance = rig.definition.create(this.ctx, params);
      if (rig.instance.root instanceof THREE.Object3D) rig.instance.root.removeFromParent();
      rig.instance.dispose();
      if (instance.root instanceof THREE.Object3D) this.scene.add(instance.root);
      rig.instance = instance;
    }
    rig.params = params;
  }

  applyScore(evaluator: ScoreEvaluator, t: number): string[] {
    evaluator.assertCompatible(this.registry, this.ctx);
    const { composition, warnings } = evaluator.evaluate(t);
    const presets = evaluator.presets;
    const previous = this.scoreState;
    const structural = (value: CompositionFile) => {
      const copy = structuredClone(value);
      delete copy.camera;
      for (const element of copy.elements) {
        delete element.params;
        for (const layer of element.layers ?? []) delete layer.params;
      }
      for (const effect of copy.effects ?? []) delete effect.params;
      for (const rig of copy.rigs ?? []) delete rig.params;
      return JSON.stringify(copy);
    };
    const configs = (value: CompositionFile) => [
      ...value.elements.flatMap((element) => [element, ...(element.layers ?? [])]),
      ...(value.effects ?? []),
      ...(value.rigs ?? []),
    ];
    const presetKey = JSON.stringify(presets);
    let reload = !previous || previous.evaluator !== evaluator || previous.presets !== presetKey
      || structural(previous.composition) !== structural(composition);
    const changes = new Map<string, Record<string, unknown>>();
    if (!reload && previous) {
      const oldEntries = new Map(configs(previous.composition).map((entry) => [entry.id, entry]));
      for (const entry of configs(composition)) {
        const old = oldEntries.get(entry.id);
        if (!old) { reload = true; break; }
        const before = old.params ?? {};
        const after = entry.params ?? {};
        if (Object.keys(before).some((key) => !(key in after))) { reload = true; break; }
        const changed: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(after)) {
          if (JSON.stringify(value) !== JSON.stringify(before[key])) changed[key] = value;
        }
        if (Object.keys(changed).length) changes.set(entry.id, changed);
      }
      for (const effect of composition.effects ?? []) {
        const changed = changes.get(effect.id);
        if (!changed || effect.enabled === false) continue;
        const definition = this.registry.require(effect.definition);
        if (Object.keys(changed).some((key) => {
          const descriptor = (definition.schema as Schema)[key];
          return !descriptor || !("effect" in descriptor) || descriptor.effect !== "uniform";
        })) reload = true;
      }
    }
    this.scoreState = undefined;
    if (reload) {
      const preserved: Array<{ id: string; member: number; definition: string; state: Uint8Array }> = [];
      if (previous?.evaluator === evaluator) {
        for (const config of composition.elements) {
          const element = this.loaded.get(config.id);
          if (!element || element.definition.id !== config.definition) continue;
          const params = resolveParams({
            schema: element.definition.schema as Schema,
            preset: findPreset(element.definition, config.preset, presets)?.params,
            element: config.params,
          });
          const seed = resolveSeed(composition.seed, typeof params.seed === "number" ? params.seed : 1);
          const compatible = seed === element.resolvedSeed
            && Object.entries(element.definition.schema as Schema).every(([key, descriptor]) =>
              descriptor.type !== "group" && descriptor.effect === "uniform"
              || JSON.stringify(params[key]) === JSON.stringify(element.params[key]));
          if (!compatible) continue;
          for (const [member, entry] of element.members.entries()) {
            if (entry.kind === "simulation") {
              const instance = entry.instance as SimulationInstance<Record<string, unknown>>;
              preserved.push({ id: element.id, member, definition: entry.definition.id, state: instance.checkpoint().slice() });
            }
          }
        }
      }
      this.load(composition, presets, "scored");
      for (const saved of preserved) {
        const entry = this.loaded.get(saved.id)?.members[saved.member];
        if (!entry || entry.kind !== "simulation" || entry.definition.id !== saved.definition) {
          throw new Error(`Could not restore simulation "${saved.id}" after score change`);
        }
        (entry.instance as SimulationInstance<Record<string, unknown>>).restore(saved.state);
      }
    } else {
      for (const elementConfig of composition.elements) {
        const element = this.loaded.get(elementConfig.id);
        if (!element) throw new Error(`No loaded element: ${elementConfig.id}`);
        const elementChanges = changes.get(element.id);
        let rebuild = false;
        if (elementChanges) {
          Object.assign(element.params, elementChanges);
          rebuild = Object.keys(elementChanges).some((key) => {
            const descriptor = (element.definition.schema as Schema)[key];
            return !descriptor || !("effect" in descriptor) || descriptor.effect !== "uniform";
          });
          if ("seed" in elementChanges) {
            const seed = element.params.seed;
            element.resolvedSeed = resolveSeed(composition.seed, typeof seed === "number" ? seed : 1);
          }
        }
        for (const layer of element.layers) {
          const changed = changes.get(layer.id);
          if (!changed) continue;
          Object.assign(layer.params, changed);
          layer.config.params = { ...layer.config.params, ...changed };
          if (Object.keys(changed).some((key) => {
            const descriptor = layer.definition.schema[key];
            return !descriptor || !("effect" in descriptor) || descriptor.effect !== "uniform";
          })) rebuild = true;
        }
        if (rebuild) {
          this.rebuildElement(element);
        } else {
          if (elementChanges) for (const member of element.members) member.instance.setParams(elementChanges);
          for (const layer of element.layers) {
            const changed = changes.get(layer.id);
            if (changed) layer.instance.setParams(changed);
          }
        }
      }
      for (const effect of this.effects) {
        const changed = changes.get(effect.id);
        if (changed) {
          effect.instance.setParams(changed);
          Object.assign(effect.params, changed);
        }
      }
      for (const rig of this.rigs) {
        const changed = changes.get(rig.id);
        if (changed) this.setRigParams(rig.id, changed);
      }
    }
    this.applyScoreCamera(composition);
    this.scoreState = { evaluator, composition: structuredClone(composition), presets: presetKey };
    return warnings;
  }

  private applyScoreCamera(composition: CompositionFile): void {
    const camConfig = composition.camera;
    this.lastScoreCameraTarget = undefined;
    if (!camConfig) return;
    if (this.camera instanceof THREE.PerspectiveCamera) {
      let projectionChanged = false;
      if (camConfig.fov !== undefined) { this.camera.fov = camConfig.fov; projectionChanged = true; }
      if (camConfig.near !== undefined) { this.camera.near = camConfig.near; projectionChanged = true; }
      if (camConfig.far !== undefined) { this.camera.far = camConfig.far; projectionChanged = true; }
      if (camConfig.zoom !== undefined) { this.camera.zoom = camConfig.zoom; projectionChanged = true; }
      if (projectionChanged) this.camera.updateProjectionMatrix();
    }
    if (!this.rigPaused && !this.rigs.length) {
      if (camConfig.position) {
        this.camera.position.set(camConfig.position[0], camConfig.position[1], camConfig.position[2]);
      }
      if (camConfig.lookAt?.mode !== "none" && camConfig.lookAt?.point) {
        const point = camConfig.lookAt.point;
        this.camera.lookAt(point[0], point[1], point[2]);
        this.lastScoreCameraTarget = [point[0], point[1], point[2]];
      }
    }
  }

  setElementParams(id: string, changed: Record<string, unknown>): void {
    this.scoreState = undefined;
    const element = this.loaded.get(id);
    if (!element) throw new Error(`No loaded element: ${id}`);
    Object.assign(element.params, changed);
    const uniformOnly = Object.entries(changed).every(([key]) => {
      const descriptor = (element.definition.schema as Record<string, unknown>)[key];
      return descriptor && typeof descriptor === "object"
        && "effect" in descriptor
        && descriptor.effect === "uniform";
    });
    if (uniformOnly) {
      for (const member of element.members) {
        member.instance.setParams(changed);
      }
      return;
    }
    this.rebuildElement(element);
  }

  setElementTransform(id: string, changed: ElementTransformInput): void {
    this.scoreState = undefined;
    const element = this.loaded.get(id);
    if (!element) throw new Error(`No loaded element: ${id}`);
    element.transform = resolveElementTransform({ ...element.transform, ...changed });
    this.applyElementTransform(element);
  }

  setLayerParams(id: string, changed: Record<string, unknown>): void {
    this.scoreState = undefined;
    for (const element of this.loaded.values()) {
      const layer = element.layers.find((candidate) => candidate.id === id);
      if (!layer) continue;
      Object.assign(layer.params, changed);
      const uniformOnly = Object.entries(changed).every(([key]) => {
        const descriptor = (layer.definition.schema as Record<string, unknown>)[key];
        return descriptor && typeof descriptor === "object"
          && "effect" in descriptor
          && descriptor.effect === "uniform";
      });
      if (uniformOnly) {
        layer.instance.setParams(changed);
        layer.config.params = { ...layer.config.params, ...changed };
      } else {
        layer.config.params = { ...layer.config.params, ...changed };
        this.rebuildElement(element);
      }
      return;
    }
    throw new Error(`No loaded layer: ${id}`);
  }

  dispose(): void {
    this.scoreState = undefined;
    for (const binding of this.bindings.reverse()) binding.instance.dispose();
    this.bindings.length = 0;
    for (const rig of this.rigs.reverse()) {
      if (rig.instance.root instanceof THREE.Object3D) rig.instance.root.removeFromParent();
      rig.instance.dispose();
    }
    this.rigs.length = 0;
    this.effectStack?.dispose();
    this.effectStack = undefined;
    for (const effect of this.effects.reverse()) effect.instance.dispose();
    this.effects.length = 0;
    for (const element of this.loaded.values()) {
      for (const layer of [...element.layers].reverse()) layer.instance.dispose();
      for (const member of [...element.members].reverse()) member.instance.dispose();
      for (const root of element.roots) root.removeFromParent();
      if (element.container) this.scene.remove(element.container);
    }
    this.loaded.clear();
    this.fields.clear();
    this.resources.dispose();
  }

  private resolveElementOrder(composition: CompositionFile): CompositionElement[] {
    const result: CompositionElement[] = [];
    const remaining = [...composition.elements];
    const pending = new Set(remaining.map((element) => element.id));
    const providers = new Set<string>();

    for (const element of remaining) {
      const definition = this.registry.get(element.definition);
      if (definition) {
        for (const capability of definition.provides ?? []) providers.add(capability);
      }
    }

    while (remaining.length) {
      let progress = false;
      for (let index = 0; index < remaining.length; index += 1) {
        const element = remaining[index];
        if (!this.registry.get(element.definition)) {
          throw new Error(`Missing generator definition: ${element.definition}`);
        }
        const requirements = this.requirementsFor(element);
        const missingHard = requirements.filter(
          (requirement) => !requirement.optional && !providers.has(requirement.capability),
        );
        if (missingHard.length) {
          throw new Error(
            `${missingHard[0].source} requires ${missingHard.map((item) => item.capability).join(", ")}`,
          );
        }
        const unmetProviders = requirements
          .filter((requirement) => {
            const providerElements = composition.elements.filter((candidate) => {
              const candidateDefinition = this.registry.get(candidate.definition);
              return candidateDefinition?.provides?.includes(requirement.capability);
            });
            return providerElements.some((candidate) => pending.has(candidate.id));
          });
        if (unmetProviders.length) continue;
        result.push(element);
        remaining.splice(index, 1);
        pending.delete(element.id);
        progress = true;
        break;
      }
      if (!progress) {
        throw new Error("Unable to resolve element provider dependencies");
      }
    }
    return result;
  }

  private requirementsFor(
    element: CompositionElement,
  ): Array<{ capability: string; optional?: boolean; source: string }> {
    const definition = this.registry.get(element.definition);
    if (!definition) {
      throw new Error(`Missing generator definition: ${element.definition}`);
    }
    const requirements = (definition.requires ?? []).map((requirement) => ({
      ...requirement,
      source: `Element "${element.id}"`,
    }));
    for (const layer of element.layers ?? []) {
      const layerDefinition = this.registry.get(layer.definition);
      if (!layerDefinition) {
        throw new Error(`Missing definition: ${layer.definition}`);
      }
      if ("members" in layerDefinition || layerDefinition.role !== "shadingLayer") {
        throw new Error(`Definition "${layer.definition}" is not a shading layer`);
      }
      for (const requirement of layerDefinition.requires ?? []) {
        requirements.push({
          ...requirement,
          source: `Layer "${layer.id}" on element "${element.id}"`,
        });
      }
    }
    return requirements;
  }

  private createElement(
    id: string,
    definition: RegisteredDefinition,
    params: Record<string, unknown>,
    resolvedSeed: number,
    layerConfigs: CompositionLayer[],
    presets: Preset[],
    transformInput?: ElementTransformInput,
  ): void {
    const loaded: LoadedElement = {
      id,
      definition,
      params,
      resolvedSeed,
      layerConfigs,
      layers: [],
      members: [],
      roots: [],
      transform: resolveElementTransform(transformInput),
      presets,
    };

    if ("members" in definition) {
      this.createBundleMembers(loaded, definition as BundleDefinition, params);
    } else if (definition.role === "field") {
      const field = definition.create(this.ctx, params);
      loaded.members.push({ kind: "field", definition, instance: field });
      this.fields.set(definition.provides?.[0] ?? definition.id, field);
    } else if (definition.role === "generator") {
      const data = definition.generate(params, resolvedSeed, {
        random: createSeededRandom,
        fields: this.fields,
      });
      const instance = definition.create(data, this.ctx, params);
      loaded.members.push({ kind: "generator", definition, instance });
      this.addElementRoot(loaded, instance.root as THREE.Object3D);
    } else if (definition.role === "simulation") {
      const instance = definition.create(this.ctx, params, resolvedSeed);
      loaded.members.push({ kind: "simulation", definition, instance });
      this.addElementRoot(loaded, instance.root as THREE.Object3D);
    }
    this.createLayers(loaded);
    this.loaded.set(id, loaded);
  }

  private createBundleMembers(
    loaded: LoadedElement,
    bundle: BundleDefinition,
    params: Record<string, unknown>,
  ): void {
    for (const member of bundle.members) {
      if (member.role === "field") {
        const field = member.create(this.ctx, params);
        loaded.members.push({ kind: "field", definition: member, instance: field });
        for (const capability of member.provides ?? []) this.fields.set(capability, field);
      }
    }
    for (const member of bundle.members) {
      if (member.role === "generator") {
        const data = member.generate(params, loaded.resolvedSeed, {
          random: createSeededRandom,
          fields: this.fields,
        });
        const instance = member.create(data, this.ctx, params);
        loaded.members.push({ kind: "generator", definition: member, instance });
        this.addElementRoot(loaded, instance.root as THREE.Object3D);
      }
    }
    for (const member of bundle.members) {
      if (member.role === "simulation") {
        const instance = member.create(this.ctx, params, loaded.resolvedSeed);
        loaded.members.push({ kind: "simulation", definition: member, instance });
        this.addElementRoot(loaded, instance.root as THREE.Object3D);
      }
    }
  }

  private rebuildElement(element: LoadedElement): void {
    for (const layer of [...element.layers].reverse()) layer.instance.dispose();
    element.layers.length = 0;
    for (const member of [...element.members].reverse()) member.instance.dispose();
    element.container?.clear();
    element.members.length = 0;
    element.roots.length = 0;
    this.createElementContent(element);
    this.createLayers(element);
  }

  private ensureElementContainer(element: LoadedElement): THREE.Group {
    if (!element.container) {
      const container = new THREE.Group();
      container.name = element.id;
      container.userData.elementId = element.id;
      container.userData.definition = element.definition.id;
      this.scene.add(container);
      element.container = container;
      this.applyElementTransform(element);
    }
    return element.container;
  }

  private addElementRoot(element: LoadedElement, root: THREE.Object3D): void {
    this.ensureElementContainer(element).add(root);
    element.roots.push(root);
  }

  private applyElementTransform(element: LoadedElement): void {
    const container = element.container;
    if (!container) return;
    const { position, rotation, scale } = element.transform;
    container.position.set(position[0], position[1], position[2]);
    container.rotation.set(
      THREE.MathUtils.degToRad(rotation[0]),
      THREE.MathUtils.degToRad(rotation[1]),
      THREE.MathUtils.degToRad(rotation[2]),
    );
    container.scale.set(scale[0], scale[1], scale[2]);
    container.updateMatrix();
  }

  private createLayers(element: LoadedElement): void {
    if (element.layerConfigs.length === 0) return;
    if (element.roots.length === 0) {
      throw new Error(`Element "${element.id}" has shading layers but no material-bearing root`);
    }

    const attachments: AttachedShadingLayer[] = [];
    for (const config of element.layerConfigs) {
      const definition = this.registry.require(config.definition);
      if ("members" in definition || definition.role !== "shadingLayer") {
        throw new Error(`Definition "${config.definition}" is not a shading layer`);
      }
      const preset = findPreset(definition, config.preset, element.presets);
      const params = resolveParams({
        schema: definition.schema as Schema,
        preset: preset?.params,
        element: config.params as Record<string, unknown>,
      });
      const instance = definition.create(this.ctx, params);
      const loadedLayer: LoadedLayer = {
        id: config.id,
        config,
        definition: definition as unknown as ShadingLayerDefinition<Record<string, unknown>>,
        params,
        instance: instance as unknown as ShadingLayerInstance<Record<string, unknown>>,
      };
      element.layers.push(loadedLayer);
      attachments.push({
        definition: loadedLayer.definition,
        instance: loadedLayer.instance,
      });
    }

    for (const root of element.roots) {
      let hasMesh = false;
      root.traverse((object) => {
        if ((object as THREE.Mesh).isMesh) hasMesh = true;
      });
      if (!hasMesh) {
        throw new Error(
          `Element "${element.id}" has shading layers but its root contains no mesh`,
        );
      }
      attachShadingLayers(root, attachments);
    }
  }

  private createElementContent(element: LoadedElement): void {
    if ("members" in element.definition) {
      this.createBundleMembers(
        element,
        element.definition as BundleDefinition,
        element.params,
      );
    } else if (element.definition.role === "field") {
      const field = element.definition.create(this.ctx, element.params);
      element.members.push({ kind: "field", definition: element.definition, instance: field });
      this.fields.set(element.definition.provides?.[0] ?? element.definition.id, field);
    } else if (element.definition.role === "generator") {
      const data = element.definition.generate(element.params, element.resolvedSeed, {
        random: createSeededRandom,
        fields: this.fields,
      });
      const instance = element.definition.create(data, this.ctx, element.params);
      element.members.push({ kind: "generator", definition: element.definition, instance });
      this.addElementRoot(element, instance.root as THREE.Object3D);
    } else if (element.definition.role === "simulation") {
      const instance = element.definition.create(this.ctx, element.params, element.resolvedSeed);
      element.members.push({ kind: "simulation", definition: element.definition, instance });
      this.addElementRoot(element, instance.root as THREE.Object3D);
    }
  }
}
