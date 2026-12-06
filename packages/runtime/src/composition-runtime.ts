import * as THREE from "three";
import {
  createSeededRandom,
  type BundleDefinition,
  type CompositionElement,
  type CompositionEffect,
  type CompositionFile,
  type CompositionLayer,
  type Context,
  type ElementTransformInput,
  type Preset,
  type RegisteredDefinition,
  type SampledField,
} from "@gen-stage/contract";
import { RuntimeResourceTracker } from "./resources";
import { PerformanceClock } from "./clock";
import { RuntimeFields } from "./fields";
import { RuntimeAssets, type AssetLoader } from "./assets";
import { DefinitionRegistry } from "./registry";
import { ScoreEvaluator } from "./score";
import type {
  CompositionRuntimeState,
  LoadedElement,
  LoadedEffect,
  LoadedRig,
  RuntimeCheckpoint,
  RuntimeScoreState,
} from "./internals";
import type { EffectStack } from "./effects";
import { loadComposition, updateRuntime, disposeRuntime } from "./lifecycle";
import { renderEffectStack, setEffectParams as setRuntimeEffectParams, createEffect as createRuntimeEffect } from "./effect-instances";
import {
  createLiveBinding as createRuntimeLiveBinding,
  applyLiveBindings as applyRuntimeLiveBindings,
} from "./bindings";
import {
  captureCheckpoint as captureRuntimeCheckpoint,
  restoreCheckpoint as restoreRuntimeCheckpoint,
} from "./checkpoint";
import {
  updateRig as updateRuntimeRig,
  resetRigTarget as resetRuntimeRigTarget,
  setCameraRigTarget as setRuntimeCameraRigTarget,
  setRigParams as setRuntimeRigParams,
} from "./rig";
import { applyScore as applyRuntimeScore } from "./scoring";
import {
  setElementParams as setRuntimeElementParams,
  setElementTransform as setRuntimeElementTransform,
  setLayerParams as setRuntimeLayerParams,
  resolveElementOrder as resolveRuntimeElementOrder,
  createElement as createRuntimeElement,
  createBundleMembers as createRuntimeBundleMembers,
  rebuildElement as rebuildRuntimeElement,
  ensureElementContainer as ensureRuntimeElementContainer,
  addElementRoot as addRuntimeElementRoot,
  applyElementTransform as applyRuntimeElementTransform,
  createLayers as createRuntimeLayers,
  createElementContent as createRuntimeElementContent,
} from "./runtime-elements";

export class CompositionRuntime implements CompositionRuntimeState {
  readonly clock = new PerformanceClock();
  readonly fields = new RuntimeFields();
  readonly assets: RuntimeAssets;
  readonly resources = new RuntimeResourceTracker();
  readonly ctx: Context;
  readonly loaded = new Map<string, LoadedElement>();
  readonly effects: LoadedEffect[] = [];
  readonly rigs: LoadedRig[] = [];
  readonly bindings = [];
  lastCameraRigTarget?: [number, number, number];
  lastScoreCameraTarget?: [number, number, number];
  rigPaused = false;
  effectStack?: EffectStack;
  scoreState?: RuntimeScoreState;
  readonly registry: DefinitionRegistry;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly renderer: Context["renderer"];

  constructor(
    registry: DefinitionRegistry,
    scene: THREE.Scene,
    camera: THREE.Camera,
    renderer: Context["renderer"],
    assetLoader?: AssetLoader,
  ) {
    this.registry = registry;
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.assets = new RuntimeAssets(assetLoader);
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
    loadComposition(this, composition, presets, mode);
  }

  /** Preloads the assets declared by a set of definitions. Await before `load`. */
  async preloadDefinitions(definitions: RegisteredDefinition[]): Promise<void> {
    await this.assets.preloadDefinitions(definitions);
  }

  /** Preloads the assets referenced by a composition's elements and rigs. */
  async preloadAssets(composition: CompositionFile): Promise<void> {
    const definitions = new Set<RegisteredDefinition>();
    for (const element of composition.elements) {
      const definition = this.registry.get(element.definition);
      if (definition) definitions.add(definition);
    }
    for (const rig of composition.rigs ?? []) {
      const definition = this.registry.get(rig.definition);
      if (definition) definitions.add(definition);
    }
    await this.assets.preloadDefinitions(definitions);
  }

  /** Frees parsed model assets. Not called by `dispose()` so reloads keep their cache. */
  disposeAssets(): void {
    this.assets.dispose();
  }

  get deterministic(): boolean {
    return this.effects.every((effect) => effect.definition.deterministic !== false);
  }

  render(): void {
    renderEffectStack(this);
  }

  setEffectParams(id: string, changed: Record<string, unknown>): void {
    setRuntimeEffectParams(this, id, changed);
  }

  createEffect(config: CompositionEffect, presets: Preset[]): void {
    createRuntimeEffect(this, config, presets);
  }

  update(): void {
    updateRuntime(this);
  }

  createLiveBinding(binding: import("@gen-stage/contract").ModulatorBinding): void {
    createRuntimeLiveBinding(this, binding);
  }

  applyLiveBindings(): void {
    applyRuntimeLiveBindings(this);
  }

  captureCheckpoint(maxBytes: number): RuntimeCheckpoint | undefined {
    return captureRuntimeCheckpoint(this, maxBytes);
  }

  restoreCheckpoint(evaluator: ScoreEvaluator, checkpoint: RuntimeCheckpoint): string[] {
    return restoreRuntimeCheckpoint(this, evaluator, checkpoint);
  }

  updateRig(): void {
    updateRuntimeRig(this);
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
    resetRuntimeRigTarget(this);
  }

  setCameraRigTarget(target: [number, number, number]): boolean {
    return setRuntimeCameraRigTarget(this, target);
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
    setRuntimeRigParams(this, id, changed);
  }

  applyScore(evaluator: ScoreEvaluator, t: number): string[] {
    return applyRuntimeScore(this, evaluator, t);
  }

  setElementParams(id: string, changed: Record<string, unknown>): void {
    setRuntimeElementParams(this, id, changed);
  }

  setElementTransform(id: string, changed: ElementTransformInput): void {
    setRuntimeElementTransform(this, id, changed);
  }

  setLayerParams(id: string, changed: Record<string, unknown>): void {
    setRuntimeLayerParams(this, id, changed);
  }

  dispose(): void {
    disposeRuntime(this);
  }

  resolveElementOrder(composition: CompositionFile): CompositionElement[] {
    return resolveRuntimeElementOrder(this, composition);
  }

  createElement(
    id: string,
    definition: RegisteredDefinition,
    params: Record<string, unknown>,
    resolvedSeed: number,
    layerConfigs: CompositionLayer[],
    presets: Preset[],
    transformInput?: ElementTransformInput,
  ): void {
    createRuntimeElement(this, id, definition, params, resolvedSeed, layerConfigs, presets, transformInput);
  }

  createBundleMembers(loaded: LoadedElement, bundle: BundleDefinition, params: Record<string, unknown>): void {
    createRuntimeBundleMembers(this, loaded, bundle, params);
  }

  rebuildElement(element: LoadedElement): void {
    rebuildRuntimeElement(this, element);
  }

  ensureElementContainer(element: LoadedElement): THREE.Group {
    return ensureRuntimeElementContainer(this, element);
  }

  addElementRoot(element: LoadedElement, root: THREE.Object3D): void {
    addRuntimeElementRoot(this, element, root);
  }

  applyElementTransform(element: LoadedElement): void {
    applyRuntimeElementTransform(this, element);
  }

  createLayers(element: LoadedElement): void {
    createRuntimeLayers(this, element);
  }

  createElementContent(element: LoadedElement): void {
    createRuntimeElementContent(this, element);
  }
}
