import type { ModulatorBinding, ScoreFile } from "./score";

export type ParamEffect = "regenerate" | "uniform" | "rebuild";

export const CONTRACT_API_VERSION = 1;

export interface ParamMeta {
  label?: string;
  description?: string;
  effect: ParamEffect;
  automatable?: boolean;
}

export type ParamDescriptor =
  | ({ type: "number"; default: number; min?: number; max?: number; step?: number; unit?: string } & ParamMeta)
  | ({ type: "integer"; default: number; min?: number; max?: number } & ParamMeta)
  | ({ type: "boolean"; default: boolean } & ParamMeta)
  | ({ type: "enum"; default: string; options: string[] } & ParamMeta)
  | ({ type: "color"; default: string } & ParamMeta)
  | ({ type: "vector"; default: number[]; size: 2 | 3 | 4 } & ParamMeta)
  | ({ type: "seed"; default: number } & ParamMeta)
  | ({ type: "curve"; default: unknown[] } & ParamMeta)
  | { type: "group"; label?: string; description?: string; children: Schema };

export type Schema<P = Record<string, unknown>> = {
  [K in keyof P]: ParamDescriptor;
};

export interface Preset<P = Record<string, unknown>> {
  id: string;
  title: string;
  params: Partial<P>;
}

export interface PresetFile<P = Record<string, unknown>> {
  format: "preset";
  version: 2;
  id: string;
  title: string;
  target: { definition: string; apiVersion: number };
  params: Partial<P>;
  created?: string;
  modified?: string;
  [key: string]: unknown;
}

export interface ProjectFile {
  format: "project";
  version: 1;
  id: string;
  title: string;
  contractApiRange?: string;
  [key: string]: unknown;
}

export type Capability = string;

export interface Requirement {
  capability: Capability;
  optional?: boolean;
}

export interface DefinitionBase<P = Record<string, unknown>> {
  id: string;
  apiVersion: number;
  title: string;
  version: string;
  schema: Schema<P>;
  presets?: Preset<P>[];
  provides?: Capability[];
  requires?: Requirement[];
  checkpointStateless?: boolean;
  /**
   * Assets this definition needs before it can be created, keyed by a local name.
   * Values are runtime-resolvable URLs. The runtime loads and parses them during
   * its async preload phase and passes a scoped `Assets` bag to `create`.
   */
  assets?: Record<string, string>;
}

/** A parsed model asset the runtime loaded for a definition. */
export interface LoadedAsset {
  /** Parsed scene root. Typed as unknown here; the runtime supplies a THREE.Object3D. */
  scene: unknown;
  /** Animation clips. Typed as unknown here; the runtime supplies THREE.AnimationClip[]. */
  animations: unknown[];
  /** Material names present in the asset. */
  materials: string[];
  /** Frees the geometries, materials and textures owned by this asset. */
  dispose(): void;
}

/**
 * Assets available to one definition's `create`. Names are scoped to the
 * definition, so two packages may both use the name "model".
 */
export interface Assets {
  require(name: string): LoadedAsset;
  has(name: string): boolean;
}

export interface Random {
  next(): number;
}

export interface CheckpointRandom extends Random {
  save(): number;
  restore(state: number): void;
}

export interface ShaderChunk {
  name: string;
  source: string;
  /** GLSL entry function defined by this chunk, when it exposes a callable. */
  entry?: string;
  uniforms?: Record<string, unknown>;
}

export interface FieldMetadata {
  revision?: number;
  [key: string]: unknown;
}

export interface SampledField<S = unknown> {
  sample(x: number, y: number, z: number, t: number): S;
  shader?: ShaderChunk;
  metadata?: Readonly<FieldMetadata>;
}

export interface Fields {
  get<S>(capability: string): SampledField<S> | undefined;
}

export interface GenerateServices {
  random(seed: number): Random;
  fields: Fields;
}

export interface GeneratorInstance<P> {
  root: unknown;
  update?(dt: number, ctx: Context): void;
  setParams(changed: Partial<P>): void;
  dispose(): void;
}

export interface Context {
  renderer: unknown;
  camera: unknown;
  mode?: "live" | "offline" | "scored";
  time: { t: number; dt: number };
  fields: Fields;
  random(seed: number): Random;
  resources: ResourceTracker;
}

export interface AudioSource {
  readonly sampleRate: number;
  readonly channelCount: number;
  readonly deterministic: boolean;
  readFrames(startFrame: number, frameCount: number): Promise<Float32Array[]>;
  dispose(): void | Promise<void>;
}

export interface ResourceTracker {
  track<T>(resource: T): T;
  dispose(): void;
}

export interface GeneratorDefinition<P, D = unknown> extends DefinitionBase<P> {
  role: "generator";
  generate(params: P, seed: number, services: GenerateServices): D;
  create(data: D, ctx: Context, params: P, assets?: Assets): GeneratorInstance<P>;
}

export interface SimulationInstance<P> {
  root: unknown;
  update(dt: number, ctx: Context): void;
  setParams(changed: Partial<P>): void;
  checkpoint(): Uint8Array;
  restore(state: Uint8Array): void;
  dispose(): void;
}

export interface SimulationDefinition<P> extends DefinitionBase<P> {
  role: "simulation";
  create(ctx: Context, params: P, seed: number): SimulationInstance<P>;
}

export interface FieldInstance<P, S> {
  sample(x: number, y: number, z: number, t: number): S;
  shader?: ShaderChunk;
  metadata?: Readonly<FieldMetadata>;
  update?(dt: number, ctx: Context): void;
  setParams(changed: Partial<P>): void;
  dispose(): void;
}

export interface FieldDefinition<P, S = unknown> extends DefinitionBase<P> {
  role: "field";
  create(ctx: Context, params: P): FieldInstance<P, S>;
}

export interface ModulatorDefinition<P> extends DefinitionBase<P> {
  role: "modulator";
  create(ctx: Context, params: P): { value(t: number): number | number[]; dispose(): void };
}

export interface EffectPass {
  fragmentShader: string;
  uniforms?: Record<string, { value: number | boolean | number[] }>;
  feedback?: boolean;
}

export interface EffectInstance<P> {
  passes: EffectPass[];
  setParams(changed: Partial<P>): void;
  dispose(): void;
}

export interface EffectDefinition<P> extends DefinitionBase<P> {
  role: "effect";
  deterministic?: boolean;
  create(ctx: Context, params: P): EffectInstance<P>;
}

export interface ShadingLayerShader {
  /** GLSL entry function called by the backend at the declared hook. */
  entry: string;
  /** Entry function and any layer-local declarations. */
  source: string;
  /** Shared chunks such as field shader chunks. The backend includes each name once. */
  includes?: ShaderChunk[];
  /** Live uniform bindings, merged into the host material by the backend. */
  uniforms?: Record<string, unknown>;
}

export interface ShadingLayerInstance<P> {
  shader?: ShadingLayerShader;
  update?(dt: number, ctx: Context): void;
  setParams(changed: Partial<P>): void;
  dispose(): void;
}

export interface ShadingLayerDefinition<P> extends DefinitionBase<P> {
  role: "shadingLayer";
  hook: "vertex" | "baseColor" | "normal" | "emissive" | "output";
  blend?: "replace" | "add" | "multiply" | "mix";
  create(ctx: Context, params: P): ShadingLayerInstance<P>;
}

/** Neutral hook tokens; each backend turns them into its own shader markers. */
export const layerHookTokens = {
  vertex: "GS_LAYER_VERTEX",
  baseColor: "GS_LAYER_BASE_COLOR",
  normal: "GS_LAYER_NORMAL",
  emissive: "GS_LAYER_EMISSIVE",
  output: "GS_LAYER_OUTPUT",
} as const;

export interface RigDefinition<P> extends DefinitionBase<P> {
  role: "rig";
  rigKind?: "camera" | "lighting";
  create(ctx: Context, params: P): RigInstance<P>;
}

export interface RigInstance<P> {
  root?: unknown;
  update?(dt: number, ctx: Context): void;
  setParams?(changed: Partial<P>): void;
  cameraTarget?(): [number, number, number];
  setCameraTarget?(target: [number, number, number]): void;
  dispose(): void;
}

export type RoleDefinition<P = unknown> =
  | GeneratorDefinition<P, unknown>
  | FieldDefinition<P, unknown>
  | ModulatorDefinition<P>
  | EffectDefinition<P>
  | ShadingLayerDefinition<P>
  | RigDefinition<P>
  | SimulationDefinition<P>;

export interface BundleDefinition<P = unknown> {
  id: string;
  apiVersion: number;
  title: string;
  version: string;
  schema: Schema<P>;
  presets?: Preset<P>[];
  members: RoleDefinition<P>[];
  provides?: Capability[];
  requires?: Requirement[];
}

export type RegisteredDefinition = RoleDefinition<unknown> | BundleDefinition<unknown>;

export interface CompositionLayer {
  id: string;
  definition: string;
  preset?: string;
  params?: Record<string, unknown>;
}

export type Vec3 = [number, number, number];

/** Editable element transform. Rotation is Euler XYZ in degrees. */
export interface ElementTransformInput {
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
}

/** Resolved element transform with every component present. */
export interface ElementTransform {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

export interface CompositionElement {
  id: string;
  definition: string;
  preset?: string;
  params?: Record<string, unknown>;
  layers?: CompositionLayer[];
  /** Generic runtime-owned placement, separate from definition parameters. */
  transform?: ElementTransformInput;
}

export interface CompositionEffect {
  id: string;
  definition: string;
  preset?: string;
  params?: Record<string, unknown>;
  enabled?: boolean;
  mix?: number;
}

export interface CompositionCameraLookAt {
  mode: "point" | "element" | "none";
  point?: Vec3;
  elementId?: string;
}

export interface CompositionCameraConstraints {
  minDistance?: number;
  maxDistance?: number;
  minPolarAngle?: number;
  maxPolarAngle?: number;
  limitAzimuth?: boolean;
  minAzimuthAngle?: number;
  maxAzimuthAngle?: number;
  enableDamping?: boolean;
  dampingFactor?: number;
  enablePan?: boolean;
  enableZoom?: boolean;
  enableRotate?: boolean;
}

export interface CompositionCamera {
  position?: Vec3;
  rotation?: Vec3;
  lookAt?: CompositionCameraLookAt;
  fov?: number;
  near?: number;
  far?: number;
  zoom?: number;
  constraints?: CompositionCameraConstraints;
}

export interface ResolvedCompositionCamera {
  position: Vec3;
  rotation: Vec3;
  lookAt: {
    mode: "point" | "element" | "none";
    point: Vec3;
    elementId: string;
  };
  fov: number;
  near: number;
  far: number;
  zoom: number;
  constraints: Required<CompositionCameraConstraints>;
}


export interface CompositionFile {
  format: "composition";
  version: number;
  id: string;
  title: string;
  created?: string;
  modified?: string;
  seed: number;
  stage: { size: [number, number]; fps: number; background: string };
  camera?: CompositionCamera;
  elements: CompositionElement[];
  effects?: CompositionEffect[];
  rigs?: Array<{ id: string; definition: string; preset?: string; params?: Record<string, unknown> }>;
  bindings?: ModulatorBinding[];
  [key: string]: unknown;
}

export interface VariationFile {
  format: "variation";
  version: 1;
  id: string;
  title: string;
  base: { composition: string };
  overrides: Record<string, unknown>;
  created?: string;
  modified?: string;
  [key: string]: unknown;
}

export interface TakeFile {
  format: "take";
  version: 1;
  id: string;
  performance: {
    composition: string;
    variation?: string;
    score?: string;
  };
  seed: number;
  mode: "live";
  deterministic?: boolean;
  output: {
    file: string;
    size: [number, number];
    fps: number;
    mimeType: string;
  };
  environment: {
    packages: Record<string, string>;
    three: string;
  };
  created?: string;
  modified?: string;
  [key: string]: unknown;
}

export interface OfflineTakeFile {
  format: "take";
  version: 2;
  id: string;
  performance: { composition: string; variation?: string; score: string };
  seed: number;
  mode: "offline";
  deterministic: true;
  output: { file: string; size: [number, number]; fps: number; mimeType: string; duration: number };
  environment: { packages: Record<string, string>; three: string };
  inputs: {
    composition: CompositionFile;
    score: ScoreFile;
    variations: VariationFile[];
    presets: PresetFile[];
  };
  camera: {
    rigPaused?: boolean;
    position: [number, number, number];
    quaternion: [number, number, number, number];
    up: [number, number, number];
    fov: number;
    aspect: number;
    near: number;
    far: number;
    zoom: number;
  };
  created?: string;
  modified?: string;
  [key: string]: unknown;
}

export interface VariationResolution {
  composition: CompositionFile;
  warnings: string[];
}
