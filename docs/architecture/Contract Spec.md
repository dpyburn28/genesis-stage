# Contract Specification

> **Status:** frozen at API version 1. The runtime rejects other definition versions. Future breaking contract changes require a new API version and appropriate saved-file migrations.

## Principles

- **Small.** Every addition must justify itself against a real generator.
- **Data first.** Everything that can be a plain serializable object is one.
- **Declarative.** A package describes itself. The runtime does the wiring.
- **Roles, not inheritance.**

## Definition envelope

Every package exports one or more definitions through `defineGenerator`, `defineSimulation`, `defineField`, `defineModulator`, `defineEffect`, `defineRig` or `defineShadingLayer`, or wraps several role members in `defineBundle`. Definitions share this envelope.

```ts
interface DefinitionBase<P> {
  id: string               // stable and permanent; see the naming rule below
  apiVersion: number       // contract version this was written against
  title: string
  version: string          // the package's own semver
  schema: Schema<P>        // parameters
  presets?: Preset<P>[]    // shipped presets; params match a preset file
  provides?: Capability[]  // e.g. ["field.height"]; omit if it provides nothing
  requires?: Requirement[] // e.g. [{ capability: "field.wind", optional: true }]; omit if it needs nothing
  checkpointStateless?: boolean // opt in only if the reconstruction rule below is satisfied
  assets?: Record<string, string> // runtime-loaded model assets, keyed by a local name; see "Model assets"
}

type Schema<P> = { [K in keyof P]: ParamDescriptor }
interface Preset<P> { id: string; title: string; params: Partial<P> }
type Capability = string                 // namespaced, e.g. "field.wind"
interface Requirement { capability: Capability; optional?: boolean }
```

**Naming rule.** Ids are permanent, so they follow one rule from the start: a generator's id is bare (`grass`, `tree`, `terrain`); every other role prefixes its role (`field.wind`, `effect.bloom`, `mod.lfo`, `rig.orbit`, `layer.frost`). A package that plays several roles declares one id per role; dune terrain is both `terrain` and `field.height`. Capability names live in the namespace of the role that provides them.

## Package bundles

Some packages are one thing in the composition but several things in the runtime. The sun is a visible disk (`sun`) and the global direction/colour/intensity (`field.sun`). Dune terrain is a visible mesh (`terrain`) and `field.height`. Splitting them into two elements would duplicate parameters, seeds and panel entries; resolving one and not the other leaves consumers unreachable.

A bundle is a package-level collection with **one id, one schema, one resolved seed and one preset set**, containing two or more role members that share the resolved parameters.

```ts
interface BundleDefinition<P> {
  id: string                    // the element definition id, e.g. "sun" or "terrain"
  apiVersion: number
  title: string
  version: string
  schema: Schema<P>             // one shared schema; members receive the same params
  presets?: Preset<P>[]
  members: Array<
    GeneratorDefinition<P, unknown> |
    FieldDefinition<P, unknown> |
    EffectDefinition<P> |
    // other role definitions may join later
    DefinitionBase<P>
  >
  provides?: Capability[]       // aggregated from members, for resolution
  requires?: Requirement[]      // aggregated from members, for resolution
}
```

A composition element references the bundle id (`"definition": "sun"`). The runtime instantiates every member, creates fields before generators so `generate` can see them, exposes each member's capabilities, fans `setParams` out to all members, and disposes all of them together. Targets remain `<elementId>.<param>` and address the bundle's shared schema. A preset whose target is the bundle applies to all members.

A bundle is not a new role. It is a packaging decision for a package that genuinely needs more than one role to make one element useful.

## Element transform

Every composition element may carry a generic `transform` with `position`, `rotation` (Euler XYZ, degrees) and `scale`. It is runtime-owned: it is not part of a generator's schema, presets or parameter targets, and a definition cannot declare or override it. The runtime places each renderable element's roots under one container group and applies the transform there, so changing a transform does not regenerate the element.

The transform affects rendered roots only. It does not transform sampled fields or world-space placement inside a generator; authors should not assume that moving a terrain-dependent element keeps it conformed to the ground. Variation overrides and score automation of element transforms are planned extensions with `<id>.transform.<component>` target paths.

## Audio source foundation

`AudioSource` is a separate, device-independent PCM interface; it is not yet a registered definition role. It exposes a fixed positive sample rate and channel count, whether its output is deterministic, asynchronous `readFrames(startFrame, frameCount)`, and `dispose()`. Frame positions and counts are non-negative safe integers on the source's sample timeline. Reads return one `Float32Array` per channel, each with exactly `frameCount` normalized samples, padding with silence outside the source's content. Invalid requests and unavailable data must fail explicitly. Deterministic sources must return the same samples for the same frame range and inputs regardless of read or seek order. A non-deterministic live source must not be treated as reproducible offline input.

The asynchronous interface permits asset-backed sources to prepare data without depending on an audio device; a real-time output must buffer ahead rather than awaiting reads in an audio callback. Source registration, playback, mixing, analysis and concrete sources are not implemented yet.

## Parameter schema

A schema is a map from parameter name to a descriptor. It is the single source for the panel, validation, presets and automation targets.

```ts
type ParamDescriptor =
  | { type: "number"; default: number; min?: number; max?: number; step?: number; unit?: string }
  | { type: "integer"; default: number; min?: number; max?: number }
  | { type: "boolean"; default: boolean }
  | { type: "enum"; default: string; options: string[] }
  | { type: "color"; default: string }          // "#rrggbb"
  | { type: "vector"; default: number[]; size: 2 | 3 | 4 }
  | { type: "seed"; default: number }
  | { type: "curve"; default: CurveData }       // for ranges over age, height, etc.
  | { type: "group"; children: Schema }         // visual grouping and nesting

// shared fields on every descriptor; `effect` is required
interface ParamMeta {
  label?: string
  description?: string
  effect: "regenerate" | "uniform" | "rebuild" // what changing it costs
  automatable?: boolean                         // default true for uniform params
}
```

`CurveData` is a plain array of keys, serializable like every other parameter value; its exact shape is fixed in M1. `Schema` is always a concrete map, never free-form, because it is the source for the panel, presets and automation targets.

The `effect` field matters. `regenerate` reruns the generation step. `rebuild` recreates the render objects. `uniform` only updates a value and is the one safe to automate every frame.

Automation is not restricted to `uniform` parameters: a score may legitimately target something like `oak.age` and drive regeneration, and scrubbing must still work. The runtime is responsible for coalescing those changes; an author marks `automatable: false` only when a value truly cannot be driven over time.

## Generator

```ts
interface GeneratorDefinition<P, D = unknown> extends DefinitionBase<P> {
  role: "generator"
  // Pure. No Three.js, no DOM, no clock, no unseeded randomness.
  // `seed` is the resolved seed, not raw params.seed; see "Seed resolution".
  generate(params: P, seed: number, services: GenerateServices): D
  // Builds render objects from data. Owns what it creates.
  // `assets` is the definition-scoped bag supplied when `assets` is declared.
  create(data: D, ctx: Context, params: P, assets?: Assets): GeneratorInstance<P>
}

interface GeneratorInstance<P> {
  root: THREE.Object3D                       // added to the stage by the runtime
  update?(dt: number, ctx: Context): void   // optional, keep light
  setParams(changed: Partial<P>): void       // uniform-level changes
  dispose(): void                            // frees geometry, materials, textures
}
```

The runtime decides when to call `generate` again based on the `effect` field of the parameters that changed.

## Model assets

An imported 3D model is a generator, not a new role, and it ships as its own package (one bespoke generator per model) rather than a universal asset picker. Loading a `.glb`/`.gltf` is asynchronous, so the runtime gains an asset preload phase that mirrors field resolution:

```ts
interface LoadedAsset {
  scene: unknown        // parsed THREE.Object3D; clone it per element
  animations: unknown[] // THREE.AnimationClip[]
  materials: string[]   // material names present in the file
  dispose(): void
}
interface Assets {
  require(name: string): LoadedAsset // throws if not preloaded
  has(name: string): boolean
}
```

A definition declares `assets: { model: <url> }`. Before `load`, the host calls `CompositionRuntime.preloadDefinitions(definitions)` or `preloadAssets(composition)`. The runtime parses each asset with `GLTFLoader` (never inside the definition package, preserving the import boundary) and passes a definition-scoped `Assets` bag to `create`; names are scoped per definition, so two packages may both use `model`. The cache outlives composition reloads (score playback and cue reconstruction reuse it) and is freed with `disposeAssets()`; `dispose()` deliberately leaves it intact. Missing preloads fail loudly at `require`.

`generate` stays pure and never reads the model bytes. `create` clones the scene (`SkeletonUtils.clone`) so instances do not share a skeleton, and clones materials it changes so shading is per element; geometry and textures stay owned by the shared asset. Animate deterministically by sampling an absolute time (for example `euclideanModulo(ctx.time.t * speed + offset, clip.duration)`) and evaluating the mixer at zero delta, rather than integrating `mixer.update(dt)`, so scrubbing and offline/scored rendering remain reproducible. DRACO/KTX2 decoding, multi-clip blending and morph-target control are future work. See ADR-025.

## Simulation

The additive API-v1 simulation role creates a persistent instance using the resolved seed:

```ts
interface SimulationDefinition<P> extends DefinitionBase<P> {
  role: "simulation"
  create(ctx: Context, params: P, seed: number): SimulationInstance<P>
}
interface SimulationInstance<P> {
  root: THREE.Object3D
  update(dt: number, ctx: Context): void
  setParams(changed: Partial<P>): void
  checkpoint(): Uint8Array
  restore(state: Uint8Array): void
  dispose(): void
}
```

Snapshots must contain all evolving state, including random state, and restore the render objects as well as future evolution. `createSeededRandom` supplies `save()` and `restore()` for this purpose; `ctx.random` retains the smaller existing `Random` interface. Do not retain or mutate a returned checkpoint buffer. Uniform changes preserve state; regenerate/rebuild changes create a new simulation. Compatible simulation state is preserved across unrelated score-driven composition reloads.

`checkpointStateless: true` is an explicit promise that recreating a non-simulation member from its parameters and updating it once at the checkpoint time reproduces its state and output, independently of prior updates. Do not set it for history-dependent fields, generators or bundles' members. Checkpointing is conservative: active effects, layers, rigs or any non-simulation member without that promise force replay from the beginning. `ctx.mode` is optional for existing callers; the runtime sets `live`, `scored`, or `offline`.

## Seed resolution

A composition has a seed, and an element may declare a `seed` parameter. Rather than let the two diverge, the runtime combines them and passes the result as `generate`'s `seed` argument. That argument is the only seed a generator uses: pass it to `services.random(seed)` and never read `params.seed` for randomness.

The `seed` parameter still exists because it is editable, visible in the panel and stored in files. It pins one element; the composition seed re-rolls everything that uses randomness. Takes record the composition seed, so a take reproduces from the resolved values alone.

## Field

```ts
interface FieldDefinition<P, S> extends DefinitionBase<P> {
  role: "field"
  create(ctx: Context, params: P): FieldInstance<P, S>
}

interface FieldInstance<P, S> {
  sample(x: number, y: number, z: number, t: number): S   // CPU sampler
  shader?: ShaderChunk                                     // GPU face (optional)
  update?(dt: number, ctx: Context): void
  setParams(changed: Partial<P>): void
  dispose(): void
}
```

Every `create` receives the resolved params so an instance can build its initial state; later changes arrive through `setParams`. A field exposes its sampler and shader chunk under the capability name it provides, such as `field.wind`. Consumers receive them through `ctx.fields`.

A field may be **global or constant**: `field.sun` returns a direction/colour/intensity that does not depend on position, and a height field may be sampled at any point. The sampler signature still takes position and time, so consumers do not need a second interface. A global field is still a field; it is not a singleton or an import.

## Modulator

```ts
interface ModulatorDefinition<P> extends DefinitionBase<P> {
  role: "modulator"
  create(ctx: Context, params: P): { value(t: number): number | number[]; dispose(): void }
}
```

A modulator's output is bound to a target by the composition (`<id>.<param>` plus an optional range). It must be a pure function of time. The score evaluator currently accepts scalar outputs for numeric, integer and seed targets; vector outputs and binding curves remain future work. See the file format specification for range mapping and conflict rules. Parameter evaluation supports arbitrary times, but frame-accurate scrubbing also requires reconstructing stateful generator animation.

## Effect

```ts
interface EffectDefinition<P> extends DefinitionBase<P> {
  role: "effect"
  deterministic?: boolean        // default true; false if it reads previous frames
  create(ctx: Context, params: P): EffectInstance<P>
}
interface EffectPass {
  fragmentShader: string
  uniforms?: Record<string, { value: number | boolean | number[] }>
  feedback?: boolean
}
interface EffectInstance<P> {
  passes: EffectPass[]
  setParams(changed: Partial<P>): void
  dispose(): void
}
```

Each pass supplies GLSL defining `vec4 gsEffect(vec2 uv)`. The runtime supplies `gsInput` (current pass input), `gsHistory` (previous output of that feedback pass), `gsTime`, `gsResolution`, `gsMix`, and `gsOriginal` (input to the whole effect on its final pass). These names are reserved; other uniforms are declared in the shader and supplied as mutable `{ value }` bindings. Passes execute in array order and effects in composition order. Processing is linear, with output color-space conversion after the stack. The optional composition `mix` defaults to 1 and blends the whole effect with its input; `enabled: false` skips it. Effect `setParams` handles uniform changes; non-uniform changes require a composition reload.

Feedback uses the current input for the first frame and resets on resize or composition reload. A feedback pass requires `deterministic: false`. Non-deterministic effects are live-only and rejected in offline/scored runtime modes (ADR-017). See [`effects.ts`](../../apps/studio/src/effects.ts) for working examples.

## Shading layer

```ts
interface ShadingLayerDefinition<P> extends DefinitionBase<P> {
  role: "shadingLayer"
  hook: "vertex" | "baseColor" | "normal" | "emissive" | "output"
  blend?: "replace" | "add" | "multiply" | "mix"
  // Implementation is opaque. ADR-010 chooses a GLSL backend first; a TSL backend
  // may be added later without changing this definition or saved files.
  create(ctx: Context, params: P): LayerInstance<P>
}
```

A layer receives its host's parameters and the fields it declares, and contributes shader source/functions plus uniform bindings at the declared hook. It does not reach into the host material directly or expose a shader graph.

## Rig

A rig controls the camera, lights or both. Its definition follows the common envelope with `role: "rig"` and `create(ctx, params)`. The instance has optional `update(dt, ctx)`, optional `setParams(changed)`, optional `cameraTarget()` returning a three-number world-space target, and `dispose()`. The latter two methods are additive API-v1 extensions: a rig without `setParams` is recreated when parameters change. A rig with `setParams` must handle every changed parameter. Creation and disposal must not change the camera pose; `update` owns that. `cameraTarget` lets interactive controls begin from the rig's target.

The runtime creates rigs after elements and their fields, updates them after elements, and disposes them on reload. Required fields must exist. At most one rig may be active; multiple rigs are rejected rather than competing for camera or light ownership. `rigPaused` suppresses rig updates but survives composition reloads and score reconstruction; changing it does not stop scene simulation. A rig intended for scores must produce the same pose for the same absolute `ctx.time.t` and evaluated parameters, including after reconstruction.

The `rig.orbit` definition positions a Three.js camera around its target. Its angle is `2π × (phase + speed × t)`, with phase in cycles and speed in cycles per second; radius is horizontal distance and height is relative to the target. An automated speed changes this formula directly, rather than integrating speed over time, so changing speed can change the instantaneous angle. In the studio, manual camera input pauses the rig until **Resume camera rig**.

## Generate services

`generate` has no context, because it may run in Node or a worker. It receives the same two things it legitimately needs, in a smaller object.

```ts
interface GenerateServices {
  random(seed: number): Random   // seeded; the only allowed randomness in generate
  fields: Fields                 // resolved samplers, same lookup as Context.fields
}

interface Random {
  next(): number                 // [0, 1)
}

interface Fields {
  get<S>(capability: string): { sample(x: number, y: number, z: number, t: number): S; shader?: ShaderChunk } | undefined
}
```

A field listed as a required capability is present; a missing optional field returns `undefined`. `services.fields.get` and `ctx.fields.get` deliberately have the same shape, so generation and rendering read the world the same way.

## Context

The context is the only object a generator receives from the outside world.

```ts
interface Context {
  renderer: THREE.WebGLRenderer
  camera: THREE.Camera
  time: { t: number; dt: number }      // from the performance clock, never wall-clock
  fields: Fields                       // capability name to sampler and shader chunk
  random(seed: number): Random         // seeded generator, the only allowed randomness
  resources: ResourceTracker           // register things to dispose
}
```

## Lifecycle

1. **Register.** The definition, or every member of a bundle, is added to the registry.
2. **Resolve.** Requirements are matched to providers. Hard failures stop here. Bundle members are ordered so fields exist before the generators that read them.
3. **Generate.** `generate(params, seed, services)` produces data. Every generator member of a bundle receives the same resolved seed.
4. **Create.** `create(data, ctx, params)` returns an instance, whose `root` is added to the stage. Bundle members are created in dependency order.
5. **Update.** Each frame, `update` is called if present. A bundle's elements update as one element.
6. **Change.** `setParams` for uniform changes. Regenerate or rebuild for others; the bundle fans the change out to all members that use the parameter.
7. **Dispose.** `dispose()` frees everything. A bundle disposes every member it created. Tests verify no leaks.

## Rules every package must follow

- No imports from the runtime, studio, panel or other packages (except the contract and three as a peer dependency).
- No `Date.now()`, `performance.now()` or `Math.random()` anywhere in generation or update.
- Randomness comes only from the resolved `seed` argument or the seeded random built from it (`services.random` in `generate`, `ctx.random` afterwards). Never read `params.seed` directly.
- Everything created is disposed in `dispose()`.
- Parameters are serializable plain data.
- Stateful effects set `deterministic: false` and are excluded from offline/scored rendering.
- A bundle shares one schema and one resolved seed across its members; it does not create a second composition element.
- Declares `apiVersion`. An unsupported version is refused with a clear message.

## Open items

Multi-instance sharing of generated data, the final GLSL layer helper API (ADR-010 chooses the backend, not the API), simulation checkpointing, and how a generator exposes named sub-targets for automation. The Simulation role is reserved but gets no definition helper until a stateful thing can be replayed or checkpointed (see the non-goals).
