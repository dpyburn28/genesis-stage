export type ParamEffect = "regenerate" | "uniform" | "rebuild";
export { assertScoreFile } from "./score";
export type { ScoreFile, ScoreTrack, ScoreKey, ScoreCue, ScoreInterpolation, ModulatorBinding } from "./score";
import type { ModulatorBinding, ScoreFile } from "./score";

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
  create(data: D, ctx: Context, params: P): GeneratorInstance<P>;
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

export function defineGenerator<P, D = unknown>(
  definition: GeneratorDefinition<P, D>,
): GeneratorDefinition<P, D> {
  validateDefinition(definition);
  return definition;
}

export function defineField<P, S = unknown>(
  definition: FieldDefinition<P, S>,
): FieldDefinition<P, S> {
  validateDefinition(definition);
  return definition;
}

export function defineSimulation<P>(definition: SimulationDefinition<P>): SimulationDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineModulator<P>(
  definition: ModulatorDefinition<P>,
): ModulatorDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineEffect<P>(definition: EffectDefinition<P>): EffectDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineShadingLayer<P>(
  definition: ShadingLayerDefinition<P>,
): ShadingLayerDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineRig<P>(definition: RigDefinition<P>): RigDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineBundle<P>(
  definition: BundleDefinition<P>,
): BundleDefinition<P> {
  if (!definition.id || !definition.members.length) {
    throw new Error("A bundle needs an id and at least one member");
  }
  if (definition.members.length < 2) {
    throw new Error(`Bundle "${definition.id}" must contain at least two role members`);
  }
  return {
    ...definition,
    provides: definition.provides ?? aggregateProvides(definition.members),
    requires: definition.requires ?? aggregateRequirements(definition.members),
  };
}

function aggregateProvides(
  members: Array<{ provides?: Capability[] }>,
): Capability[] {
  return [...new Set(members.flatMap((member) => member.provides ?? []))];
}

function aggregateRequirements(
  members: Array<{ requires?: Requirement[] }>,
): Requirement[] {
  return [...new Map(
    members
      .flatMap((member) => member.requires ?? [])
      .map((requirement) => [requirement.capability, requirement]),
  ).values()];
}

function validateDefinition(definition: DefinitionBase): void {
  if (!definition.id) throw new Error("A definition needs an id");
  if (!Number.isInteger(definition.apiVersion)) throw new Error(`"${definition.id}" needs an apiVersion`);
  if (!definition.title) throw new Error(`"${definition.id}" needs a title`);
  if (!definition.version) throw new Error(`"${definition.id}" needs a version`);
  if (!definition.schema) throw new Error(`"${definition.id}" needs a parameter schema`);
}

export function schemaDefaults<P extends Record<string, unknown>>(schema: Schema<P>): P {
  const result: Record<string, unknown> = {};
  for (const [key, descriptor] of Object.entries(schema)) {
    if (descriptor.type === "group") {
      result[key] = schemaDefaults(descriptor.children as Schema);
    } else {
      result[key] = structuredClone(descriptor.default);
    }
  }
  return result as P;
}

export function resolveParams<P extends Record<string, unknown>>(options: {
  schema: Schema<P>;
  preset?: Partial<P>;
  element?: Partial<P>;
  variation?: Partial<P>;
  automation?: Partial<P>;
}): P {
  const resolved = schemaDefaults(options.schema);
  Object.assign(resolved, options.preset);
  Object.assign(resolved, options.element);
  Object.assign(resolved, options.variation);
  Object.assign(resolved, options.automation);
  return resolved;
}

export function resolveSeed(compositionSeed: number, elementSeed: number): number {
  let value = (compositionSeed >>> 0) ^ 0x9e3779b9;
  value = Math.imul(value ^ (elementSeed >>> 0), 0x85ebca6b);
  value ^= value >>> 13;
  return (value >>> 0) || 1;
}

export function createSeededRandom(seed: number): CheckpointRandom {
  let state = seed >>> 0;
  return {
    next(): number {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 0x100000000;
    },
    save: () => state >>> 0,
    restore(value: number): void {
      if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new Error("Invalid random state");
      state = value >>> 0;
    },
  };
}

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

export const IDENTITY_ELEMENT_TRANSFORM: Readonly<ElementTransform> = {
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

export function resolveElementTransform(input?: ElementTransformInput): ElementTransform {
  return {
    position: [...(input?.position ?? IDENTITY_ELEMENT_TRANSFORM.position)] as Vec3,
    rotation: [...(input?.rotation ?? IDENTITY_ELEMENT_TRANSFORM.rotation)] as Vec3,
    scale: [...(input?.scale ?? IDENTITY_ELEMENT_TRANSFORM.scale)] as Vec3,
  };
}

/** Serialize only the components that differ from the identity transform. */
export function compactElementTransform(value: ElementTransform): ElementTransformInput | undefined {
  const result: ElementTransformInput = {};
  if (!sameVector(value.position, IDENTITY_ELEMENT_TRANSFORM.position)) {
    result.position = [...value.position] as Vec3;
  }
  if (!sameVector(value.rotation, IDENTITY_ELEMENT_TRANSFORM.rotation)) {
    result.rotation = [...value.rotation] as Vec3;
  }
  if (!sameVector(value.scale, IDENTITY_ELEMENT_TRANSFORM.scale)) {
    result.scale = [...value.scale] as Vec3;
  }
  return Object.keys(result).length ? result : undefined;
}

function sameVector(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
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

export const DEFAULT_COMPOSITION_CAMERA: Readonly<ResolvedCompositionCamera> = {
  position: [317, 450, 374],
  rotation: [0, 0, 0],
  lookAt: { mode: "point", point: [0, 220, 0], elementId: "" },
  fov: 60,
  near: 0.1,
  far: 10000,
  zoom: 1,
  constraints: {
    minDistance: 2,
    maxDistance: 10000,
    minPolarAngle: 0,
    maxPolarAngle: 180,
    limitAzimuth: false,
    minAzimuthAngle: -180,
    maxAzimuthAngle: 180,
    enableDamping: true,
    dampingFactor: 0.08,
    enablePan: true,
    enableZoom: true,
    enableRotate: true,
  },
};

export function resolveCompositionCamera(input?: CompositionCamera): ResolvedCompositionCamera {
  return {
    position: [...(input?.position ?? DEFAULT_COMPOSITION_CAMERA.position)] as Vec3,
    rotation: [...(input?.rotation ?? DEFAULT_COMPOSITION_CAMERA.rotation)] as Vec3,
    lookAt: {
      mode: input?.lookAt?.mode ?? DEFAULT_COMPOSITION_CAMERA.lookAt.mode,
      point: [...(input?.lookAt?.point ?? DEFAULT_COMPOSITION_CAMERA.lookAt.point)] as Vec3,
      elementId: input?.lookAt?.elementId ?? DEFAULT_COMPOSITION_CAMERA.lookAt.elementId,
    },
    fov: input?.fov ?? DEFAULT_COMPOSITION_CAMERA.fov,
    near: input?.near ?? DEFAULT_COMPOSITION_CAMERA.near,
    far: input?.far ?? DEFAULT_COMPOSITION_CAMERA.far,
    zoom: input?.zoom ?? DEFAULT_COMPOSITION_CAMERA.zoom,
    constraints: {
      ...DEFAULT_COMPOSITION_CAMERA.constraints,
      ...input?.constraints,
    },
  };
}

export function compactCompositionCamera(value: ResolvedCompositionCamera): CompositionCamera | undefined {
  const result: CompositionCamera = {};
  if (!sameVector(value.position, DEFAULT_COMPOSITION_CAMERA.position)) {
    result.position = [...value.position] as Vec3;
  }
  if (!sameVector(value.rotation, DEFAULT_COMPOSITION_CAMERA.rotation)) {
    result.rotation = [...value.rotation] as Vec3;
  }
  const lookAt: Partial<CompositionCameraLookAt> = {};
  if (value.lookAt.mode !== DEFAULT_COMPOSITION_CAMERA.lookAt.mode) {
    lookAt.mode = value.lookAt.mode;
  }
  if (!sameVector(value.lookAt.point, DEFAULT_COMPOSITION_CAMERA.lookAt.point)) {
    lookAt.point = [...value.lookAt.point] as Vec3;
  }
  if (value.lookAt.elementId !== DEFAULT_COMPOSITION_CAMERA.lookAt.elementId) {
    lookAt.elementId = value.lookAt.elementId;
  }
  if (Object.keys(lookAt).length) {
    result.lookAt = { mode: value.lookAt.mode, ...lookAt };
  }
  if (value.fov !== DEFAULT_COMPOSITION_CAMERA.fov) result.fov = value.fov;
  if (value.near !== DEFAULT_COMPOSITION_CAMERA.near) result.near = value.near;
  if (value.far !== DEFAULT_COMPOSITION_CAMERA.far) result.far = value.far;
  if (value.zoom !== DEFAULT_COMPOSITION_CAMERA.zoom) result.zoom = value.zoom;

  const constraints: CompositionCameraConstraints = {};
  for (const key of Object.keys(DEFAULT_COMPOSITION_CAMERA.constraints) as Array<keyof CompositionCameraConstraints>) {
    if (value.constraints[key] !== DEFAULT_COMPOSITION_CAMERA.constraints[key]) {
      (constraints as Record<string, unknown>)[key] = value.constraints[key];
    }
  }
  if (Object.keys(constraints).length) result.constraints = constraints;
  return Object.keys(result).length ? result : undefined;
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

export function resolveVariation(
  base: CompositionFile,
  variation: VariationFile,
  schemaForDefinition?: (definition: string) => Schema | undefined,
): VariationResolution {
  const composition = structuredClone(base);
  const warnings: string[] = [];
  const targets = new Map<string, {
    definition: string;
    entry: { id: string; preset?: string; params?: Record<string, unknown> };
    kind: "element" | "layer" | "effect" | "rig";
  }>();

  for (const element of composition.elements) {
    targets.set(element.id, { definition: element.definition, entry: element, kind: "element" });
    for (const layer of element.layers ?? []) {
      targets.set(layer.id, { definition: layer.definition, entry: layer, kind: "layer" });
    }
  }
  for (const effect of composition.effects ?? []) {
    targets.set(effect.id, { definition: effect.definition, entry: effect, kind: "effect" });
  }
  for (const rig of composition.rigs ?? []) {
    targets.set(rig.id, { definition: rig.definition, entry: rig, kind: "rig" });
  }

  const disabled = new Set<string>();
  for (const [targetPath, value] of Object.entries(variation.overrides)) {
    const separator = targetPath.lastIndexOf(".");
    if (separator <= 0 || separator === targetPath.length - 1) {
      warnings.push(`Unknown variation target "${targetPath}"`);
      continue;
    }

    const targetId = targetPath.slice(0, separator);
    const parameter = targetPath.slice(separator + 1);
    const target = targets.get(targetId);
    if (!target) {
      warnings.push(`Unknown variation target "${targetPath}"`);
      continue;
    }

    if (parameter === "enabled") {
      if (typeof value !== "boolean") {
        warnings.push(`Variation target "${targetPath}" must be boolean`);
      } else if (!value) {
        disabled.add(targetId);
      } else if (target.kind === "effect") {
        const effect = composition.effects?.find((candidate) => candidate.id === targetId);
        if (effect) effect.enabled = true;
      }
      continue;
    }
    if (parameter === "preset") {
      if (typeof value !== "string") {
        warnings.push(`Variation target "${targetPath}" must be a preset id`);
      } else {
        target.entry.preset = value;
      }
      continue;
    }

    const schema = schemaForDefinition?.(target.definition);
    if (schema && !(parameter in schema)) {
      warnings.push(`Unknown parameter in variation target "${targetPath}"`);
    }
    target.entry.params = { ...target.entry.params, [parameter]: value };
  }

  composition.elements = composition.elements
    .filter((element) => !disabled.has(element.id))
    .map((element) => ({
      ...element,
      layers: element.layers?.filter((layer) => !disabled.has(layer.id)),
    }));
  if (composition.effects) {
    composition.effects = composition.effects.filter((effect) => !disabled.has(effect.id));
  }
  if (composition.rigs) {
    composition.rigs = composition.rigs.filter((rig) => !disabled.has(rig.id));
  }

  return { composition, warnings };
}

export function migrateFile<T extends { format: string; version: number }>(
  file: T,
  targetVersion: number,
): T & { version: number } {
  if (file.version > targetVersion) {
    throw new Error(
      `File format ${file.format} version ${file.version} is newer than this runtime supports`,
    );
  }
  const migrated = { ...file };
  for (let version = file.version; version < targetVersion; version += 1) {
    const migration = migrations[`${file.format}:v${version}->v${version + 1}`];
    if (!migration) {
      throw new Error(`Missing migration for ${file.format} v${version} -> v${version + 1}`);
    }
    Object.assign(migrated, migration(migrated));
  }
  return { ...migrated, version: targetVersion };
}

type Migration = (file: Record<string, unknown>) => Record<string, unknown>;
const compatibleV0PresetTargets = new Set([
  "cube", "field.wind", "field.height", "terrain", "field.sun", "sun",
  "sky-temperate", "sky-desert", "sky-atmosphere", "scatter", "grass", "layer.wind-sway", "tree",
]);

const migrations: Record<string, Migration> = {
  "take:v1->v2": (file) => {
    if (file.mode !== "live") throw new Error("Cannot migrate a take with an invalid v1 mode");
    return file;
  },
  "preset:v1->v2": (file) => {
    const target = file.target;
    if (!target || typeof target !== "object" || Array.isArray(target)) {
      throw new Error("Preset migration requires a target definition and API version");
    }
    const entry = target as Record<string, unknown>;
    if (typeof entry.definition !== "string" || !Number.isInteger(entry.apiVersion)) {
      throw new Error("Preset migration requires a target definition and API version");
    }
    if (entry.apiVersion === 0 && compatibleV0PresetTargets.has(entry.definition)) {
      return { ...file, target: { ...entry, apiVersion: CONTRACT_API_VERSION } };
    }
    if (entry.apiVersion === CONTRACT_API_VERSION) return file;
    throw new Error(`Cannot migrate preset target "${entry.definition}" from apiVersion ${entry.apiVersion}`);
  },
};
