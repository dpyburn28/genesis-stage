# Generator Author Guide

> **Status:** Current (apiVersion 1).

A note on the name: this was once called the "module author guide". Per the glossary, "module" is retired, so this is the generator author guide. It also covers fields, modulators, effects and shading layers, which follow the same pattern.

## Who this is for and what you will end up with

This guide is for whoever writes a new generator, which will usually be you in six months with no memory of the details. Follow it and you end up with a package that:

- runs inside the studio and on its own
- has a parameter panel without any UI code
- can be saved, preset, varied and automated
- reproduces the same result from the same seed
- cleans up after itself

A generator that follows this guide needs no changes to the runtime or another generator. A host must register the definition; the current studio has a static registration list rather than plugin discovery. Scores and automation are planned for M8, and the current studio only loads saved project presets for grass.

## The mental model in one minute

- A generator describes itself with a definition: an id, a parameter schema, what it provides and requires.
- It has two steps. **Generate** turns parameters and a seed into plain data. **Create** turns that data into Three.js objects.
- It reads the world through fields in the context. It never imports another package.
- It never reads the clock or random numbers directly. It uses `ctx.time` and seeded randomness (`services.random(seed)` in `generate`, `ctx.random(seed)` afterwards).
- It cleans up in `dispose()`.

If you remember only these five things, you will write a correct generator.

## Step 0: Decide what you are building

Answer these before writing code.

1. **Which roles does it play?** A visible thing is a generator. A function of space and time that others sample is a field. Something that only drives values is a modulator. A whole-image operation is an effect. A small shader modification attached to a material is a shading layer. If it is more than one, plan the roles explicitly. If one composition element needs all of them, export a bundle with one schema and one seed (`sun` + `field.sun`).
2. **What does it provide?** Anything others might want to read, such as a height function or a density map. Name the capability, for example `field.height`.
3. **What does it require?** Anything it needs from the world. Mark each requirement hard or optional. Prefer optional with a sensible fallback.
4. **Is any of it stateful?** If the result depends on stepping through time, stop and read the section on state below before going further.

## Step 1: Create the package

Create a workspace package with this minimal layout; there is no generator template yet:

```text
packages/generator-pebbles/
  package.json
  src/
    index.ts          the only public export
    generate.ts       pure: params + seed -> data
    index.test.ts     Node generation and lifecycle tests
  tsconfig.json
```

For a package in this npm workspace, use the installed contract version and the runtime's supported Three.js range:

```json
{
  "name": "@gen-stage/generator-my-shape",
  "version": "0.1.0",
  "type": "module",
  "private": true,
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "dependencies": { "@gen-stage/contract": "0.1.0" },
  "devDependencies": { "@gen-stage/runtime": "0.1.0" },
  "peerDependencies": { "three": ">=0.180.0 <0.188.0" }
}
```

`@gen-stage/runtime` is a development dependency only when testing with a host; the generator's implementation imports only the contract and `three`. Use this workspace `tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "rootDir": "src", "outDir": "dist", "composite": true },
  "include": ["src"]
}
```

Only what `index.ts` exports is public. Everything else is free to change without notice.

## A minimal definition

This complete example shows the exact envelope and schema shape. The schema is a map keyed by parameter name, not an array of descriptors. `defineGenerator` checks the definition against the typed contract.

```ts
import * as THREE from "three";
import { defineGenerator } from "@gen-stage/contract";

type Params = { seed: number; size: number; color: string };
type Data = { size: number };

export const myShape = defineGenerator<Params, Data>({
  id: "my-shape",
  apiVersion: 1,
  title: "My shape",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 1, effect: "regenerate" },
    size: { type: "number", default: 1, min: 0.1, max: 5, effect: "regenerate" },
    color: { type: "color", default: "#cc8844", effect: "uniform" },
  },
  generate(params, seed, services) {
    const random = services.random(seed);
    return { size: params.size * (0.8 + random.next() * 0.4) };
  },
  create(data, _ctx, params) {
    const geometry = new THREE.BoxGeometry(data.size, data.size, data.size);
    const material = new THREE.MeshBasicMaterial({ color: params.color });
    const root = new THREE.Mesh(geometry, material);
    return {
      root,
      setParams(changed) {
        if (changed.color !== undefined) material.color.set(changed.color);
      },
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  },
});
```

`setParams` receives a partial set of changed values, not the complete parameter object. If an instance needs per-frame work, it can also return `update(dt, ctx)`, where `dt` is seconds and `ctx.time` is `{ t, dt }`, both in seconds.

## Step 2: Write the schema first

The schema is the most important decision, because it becomes the panel, the preset format and the automation targets. Write it before any logic.

For every parameter decide:

- **Name.** Stable. Renaming a parameter later breaks saved files, so choose carefully.
- **Type, range and default.** The default should produce something good looking, because new elements start there.
- **Cost tag (`effect`).** This is the field that decides what happens when the value changes:
  - `regenerate`: the data must be recomputed (counts, shape, seed).
  - `rebuild`: render objects must be recreated (segment counts, geometry resolution).
  - `uniform`: a value update only (color, strength, speed).
- **Whether it can be automated.** Only cheap parameters should be.

Guidelines:

- Prefer fewer, meaningful parameters over many technical ones. Aim for controls you would actually play with.
- Group related parameters with `group`.
- Use real units where possible (meters, radians, seconds), and put the unit in the descriptor.
- Every generator that has any randomness has a seed parameter. The parameter is the editable, stored seed; the value the generator actually uses arrives as the second argument to `generate`, already combined with the composition seed.
- Keep appearance parameters separate from structure parameters, so tuning the look never triggers regeneration.

## Step 3: Write generate (pure)

`generate(params, seed, services)` returns plain data. `seed` is the resolved seed: the composition seed combined with the element's `seed` parameter. Treat it as the only seed — pass it to `services.random(seed)` and never read `params.seed` for randomness.

`services.random(seed)` returns a seeded `Random` object; call its `next()` method to obtain numbers in `[0, 1)`. It is not itself a function. `services.fields` provides the optional field lookup described below.

Rules:

- No Three.js imports. No DOM. No clock. No `Math.random`. Use `services.random(seed)` for all randomness, with the `seed` argument, not the parameter.
- Return a plain object that could be serialized: arrays, typed arrays, numbers.
- Same inputs must give identical output. Test this.
- If you need the ground height or other fields during generation, they come through `services`, not by import.

Why it matters: this is the part that can be unit tested in Node, run in a worker, cached, and compared across versions.

## Step 4: Write create (render)

`create(data, ctx, params)` builds Three.js objects and returns an instance. `params` are the resolved values at creation time; later changes arrive through `setParams`.

Rules:

- Expose a single `root: THREE.Object3D`. The runtime adds it to the stage.
- Register every geometry, material and texture you create with `ctx.resources`, or dispose of them yourself in `dispose()`.
- Use instancing for large counts. Put per-frame animation in shaders, driven by uniforms, so `update` does almost nothing.
- For an owned `THREE.InstancedMesh`, call its `dispose()` as well as disposing its geometry and material.
- `setParams` handles only uniform changes. The runtime currently handles both `regenerate` and `rebuild` by calling `generate` and `create` again.
- Read time from `ctx.time`. Never create your own clock.

## Step 5: Use the world through fields

Declare what you need in the definition, then use it in the context.

```ts
requires: [
  { capability: "field.height", optional: true },
  { capability: "field.wind",   optional: true },
]
```

Then in code:

```ts
const height = ctx.fields.get<number>("field.height")   // may be undefined
const y = height ? height.sample(x, 0, z, 0) : 0
```

Inside `generate`, the same lookup is `services.fields.get("field.height")`; the sampler and the fallback are identical.

Rules:

- Always handle an optional field being missing. The element should still work, looking plainer.
- Use a hard requirement only if the generator is meaningless without it.
- To read a field on the GPU, include the field's shader chunk in your shading layer. Do not copy its code.

## Step 6: Add shading layers (if you need them)

A shading layer is a small shader modification at a defined hook (vertex, base color, normal, emissive, output).

- Give each layer its own schema, so its parameters are tunable and automatable like anything else.
- Pick the narrowest hook that does the job.
- Keep layers independent of the generator when possible, so they can be reused on other elements.
- GLSL injection is the first backend (ADR-010). Layers supply a shader entry, source, includes and uniform bindings through `ShadingLayerInstance.shader`. The host must support the chosen hook; the current contract does not provide a complete generic layer-authoring helper.

## Step 7: Presets

For a production generator, provide useful presets in the definition's `presets` array and test their values. Store only values that differ from defaults. The small contract-validation example below deliberately has no presets.

## Step 8: Build the demo

`DefinitionRegistry`, `CompositionRuntime`, and `Stage` are exported by `@gen-stage/runtime`, not by the contract. In a separate browser host, use an existing canvas and the definition above:

```ts
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { myShape } from "@gen-stage/generator-my-shape";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
if (!canvas) throw new Error("Missing stage canvas");
const registry = new DefinitionRegistry();
registry.register(myShape);
const stage = new Stage(canvas, [1920, 1080]);
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);
runtime.load({
  format: "composition", version: 1, id: "my-demo", title: "My demo", seed: 7,
  stage: { size: [1920, 1080], fps: 60, background: "#111827" },
  elements: [{ id: "shape", definition: "my-shape" }],
});
stage.start(runtime.clock, () => runtime.update(), () => runtime.render());
runtime.setElementParams("shape", { color: "#44aaff" });

// When the host closes:
// stage.stop(); runtime.dispose(); stage.dispose();
```

`registry.get(id)` returns a definition or `undefined`; `registry.require(id)` throws if missing. Registration is host configuration; the generator itself must not import or modify the runtime. The pebbles package tests this without changing the studio.

The demo is also a visual regression test: keep a reference capture or a fixed-seed screenshot to compare against.

## Step 9: Tests

Required tests:

- **Determinism.** Same params and seed give identical data. Different seeds give different data.
- **Schema.** Test defaults and any presets against the intended ranges; the current contract does not automatically validate parameter values.
- **Pure generation.** The `generate` step runs in Node with no browser globals.
- **Dispose.** Create, add, dispose, and verify owned geometry, materials and textures are disposed.
- **Optional fields.** The generator works with each optional field absent.
- **Preset migration.** If you changed a parameter name or meaning, a test loads an old preset and checks the result.

For a package inside this workspace, run `npm test -- packages/generator-my-shape/src/index.test.ts`. For a separate trial directory outside the workspace, run the workspace's Vitest binary with that directory as `--root`; a test path outside the default root is not discovered by the workspace test command.

## Step 10: Documentation

A short README with:

- one paragraph on what it makes
- the roles it plays, what it provides and requires
- a parameter table (generated from the schema where possible)
- one runnable example (the demo)
- known limits, such as maximum counts and performance expectations

Document non-obvious choices and exported author-facing APIs.

## Step 11: Register and verify in the studio

Export the definition from `index.ts`. A host can register it with `registry.register(pebbles)`; to expose it in the current studio, add that registration and its picker entry. Open the studio and check:

- it appears in the generator list with its title
- the panel shows every parameter with correct ranges
- changing each parameter does the right thing and costs what its tag says
- for grass, saving a project preset and reloading it works; other generators currently use shipped presets
- it coexists with another generator in the same composition

No generator-specific runtime or panel code should be needed. Host registration is still manual.

## Worked example: a pebbles generator

A complete working example is [`generator-pebbles`](../../packages/generator-pebbles/src/index.ts), with its pure [`generate.ts`](../../packages/generator-pebbles/src/generate.ts) and [tests](../../packages/generator-pebbles/src/index.test.ts). It uses the layout and steps above: `services.random(seed)`, an optional height field, an instanced mesh, explicit disposal, and API version 1. Run `npm test -- packages/generator-pebbles/src/index.test.ts`.

The example and guide were developed together. An independent [Orbit Dots](../../packages/generator-orbit-dots/src/index.ts) trial exposed gaps that were added to the guide. The same trial author then built [Sprout Patch](../../packages/generator-sprout-patch/src/index.ts) using the revised guide without consulting implementation source or runtime introspection. It passed type-checking and runtime tests, and a browser test rendered it and verified a live color change. The author retained context from the initial trial, so this was not a blind trial. Both trial generators are now available in the studio's **Guide trial** scene.

## Special cases

**Stateful generators and simulations.** If the output at time t depends on stepping from earlier times, scrubbing and deterministic rendering break. Options, in order of preference:

1. Redefine the behavior so the state at time t is a pure function of t and the seed (a closed-form or noise-based approach).
2. Make it a deterministic replay: regenerate from the seed up to t, with caching.
3. Add checkpoints at intervals, so scrubbing restores the nearest checkpoint.

Do not ship a stateful generator without one of these. A simulation role is deferred past v1 for this reason.

**Stateful effects.** The same rule applies to effects, but an effect has a narrower escape hatch: set `deterministic: false` and declare it live-only. Datamosh is the example. It may be used in a live take and must be refused by offline/scored rendering. Do not use the flag to hide a stateful generator; it belongs on effects only.

**Performance-heavy generation.** `generate` is pure, so it can move to a worker later without changing the contract. Write it so that it could: no closure over unserializable objects, and typed arrays for large outputs.

**Model generators (imported assets).** An imported, rigged `.glb`/`.gltf` is still a generator, but **one package per model** — do not build a universal "pick an asset" element. Declare `assets: { model: <url> }`; `generate` stays pure (it selects clips and materials by name, which you hardcode); `create` receives the preloaded asset through its optional fourth argument (`assets.require("model")`), clones it with `SkeletonUtils.clone`, and drives an `AnimationMixer`. The host must preload first (`preloadDefinitions` / `preloadAssets`); the studio preloads each composition when it loads and a definition's assets when it is added. Sample animation by absolute time (`euclideanModulo(t * speed + offset, duration)` then evaluate at zero delta), never by integrating `mixer.update(dt)`, or scrubbing and offline rendering break. Clone the materials you change and dispose those clones; leave geometry and textures with the shared asset. See ADR-025 and [`generator-default-man`](../../packages/generator-default-man/src/index.ts).

**Multiple roles in one element.** Use `defineBundle` when one composition element must provide both a visible thing and a field, such as `sun` + `field.sun` or `terrain` + `field.height`. A bundle has one schema, one resolved seed and one preset set. The runtime creates field members before generator members and disposes all of them together. Do not split the pair into two elements unless the user should be able to place them separately.

**Multiple objects per element.** Put them under one root group. The runtime owns the root, you own its children.

**Fields you provide.** Implement both the CPU sampler and, if useful, the shader chunk from the same underlying function or constants, and test that they agree numerically.

## Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Importing another generator or the studio | Breaks independence, fails lint | Use a field or request a new capability |
| `Math.random()`, `Date.now()`, `performance.now()` | Breaks determinism and recording | `ctx.random`, `ctx.time` |
| Reading `params.seed` for randomness | The composition seed stops mattering and takes stop reproducing | Use the `seed` argument with `services.random` |
| Doing everything in `create` | Cannot test, cannot reuse | Move logic into `generate` |
| Cost tag missing or wrong | Every slider drag regenerates, or changes do nothing | Tag every parameter honestly |
| Forgetting `dispose` | GPU memory leaks when switching scenes | Track resources, run the dispose test |
| Hard requirement on a field that could be optional | Element fails to load on a bare stage | Make it optional with a fallback |
| Renaming a parameter casually | Old presets and compositions break | Keep the name, or ship a migration |
| Copying wind or noise code into the generator | Two versions drift apart | Use the field's shader chunk |
| Large counts updated on the CPU each frame | Frame rate collapse | Move animation into the shader |
| Per-generator UI code | Defeats the panel | Improve the schema or the panel instead |

## Versioning your generator

- Bump the package version (semver) when behavior changes.
- Declare the `apiVersion` you were written against.
- A change to parameter names, meanings or ranges that would alter existing saved results is a breaking change and needs a migration for presets.
- Adding a new parameter with a default that preserves old results is not breaking.
- Record why in a short note in the README changelog.

## When the guide does not fit

If a generator needs something the contract does not offer, do not work around it. Write it in the pain-point log with the generator, the need and what you did instead. Those entries decide the changes made before the contract freeze.
