import * as THREE from "three";
import type { EffectStack } from "./effects";
import type { ScoreEvaluator } from "./score";
import type { PerformanceClock } from "./clock";
import type { RuntimeFields } from "./fields";
import type { RuntimeAssets } from "./assets";
import type { DefinitionRegistry } from "./registry";
import type { RuntimeResourceTracker } from "./resources";
import type {
  BundleDefinition,
  CompositionElement,
  CompositionEffect,
  CompositionFile,
  CompositionLayer,
  Context,
  EffectDefinition,
  EffectInstance,
  ElementTransform,
  ElementTransformInput,
  FieldInstance,
  GeneratorInstance,
  ParamDescriptor,
  Preset,
  RegisteredDefinition,
  RigDefinition,
  RigInstance,
  RoleDefinition,
  ShadingLayerDefinition,
  ShadingLayerInstance,
  SimulationInstance,
} from "@gen-stage/contract";

export interface LoadedLayer {
  id: string;
  config: CompositionLayer;
  definition: ShadingLayerDefinition<Record<string, unknown>>;
  params: Record<string, unknown>;
  instance: ShadingLayerInstance<Record<string, unknown>>;
}

export interface LoadedElement {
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

export interface LoadedEffect {
  id: string;
  definition: EffectDefinition<Record<string, unknown>>;
  params: Record<string, unknown>;
  mix: number;
  instance: EffectInstance<Record<string, unknown>>;
}

export interface LoadedRig {
  id: string;
  definition: RigDefinition<Record<string, unknown>>;
  params: Record<string, unknown>;
  instance: RigInstance<Record<string, unknown>>;
}

export type NumericDescriptor = Extract<ParamDescriptor, { type: "number" | "integer" | "seed" }>;
export type AutomatableDescriptor = NumericDescriptor | Extract<ParamDescriptor, { type: "vector" }>;

export interface LoadedBinding {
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

export interface RuntimeScoreState {
  evaluator: ScoreEvaluator;
  composition: CompositionFile;
  presets: string;
}

export interface CompositionRuntimeState {
  readonly clock: PerformanceClock;
  readonly fields: RuntimeFields;
  readonly assets: RuntimeAssets;
  readonly resources: RuntimeResourceTracker;
  readonly ctx: Context;
  readonly loaded: Map<string, LoadedElement>;
  readonly effects: LoadedEffect[];
  readonly rigs: LoadedRig[];
  readonly bindings: LoadedBinding[];
  lastCameraRigTarget?: [number, number, number];
  lastScoreCameraTarget?: [number, number, number];
  rigPaused: boolean;
  effectStack?: EffectStack;
  scoreState?: RuntimeScoreState;
  readonly registry: DefinitionRegistry;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly renderer: Context["renderer"];

  render(): void;
  setEffectParams(id: string, changed: Record<string, unknown>): void;
  createEffect(config: CompositionEffect, presets: Preset[]): void;
  update(): void;
  load(composition: CompositionFile, presets?: Preset[], mode?: "live" | "offline" | "scored"): void;
  applyLiveBindings(): void;
  resetRigTarget(): void;
  updateRig(): void;
  setRigParams(id: string, changed: Record<string, unknown>): void;
  applyScore(evaluator: ScoreEvaluator, t: number): string[];
  setElementParams(id: string, changed: Record<string, unknown>): void;
  setElementTransform(id: string, changed: ElementTransformInput): void;
  setLayerParams(id: string, changed: Record<string, unknown>): void;
  dispose(): void;
  resolveElementOrder(composition: CompositionFile): CompositionElement[];
  createElement(
    id: string,
    definition: RegisteredDefinition,
    params: Record<string, unknown>,
    resolvedSeed: number,
    layerConfigs: CompositionLayer[],
    presets: Preset[],
    transformInput?: ElementTransformInput,
  ): void;
  createBundleMembers(loaded: LoadedElement, bundle: BundleDefinition, params: Record<string, unknown>): void;
  rebuildElement(element: LoadedElement): void;
  ensureElementContainer(element: LoadedElement): THREE.Group;
  addElementRoot(element: LoadedElement, root: THREE.Object3D): void;
  applyElementTransform(element: LoadedElement): void;
  createLayers(element: LoadedElement): void;
  createElementContent(element: LoadedElement): void;
}
