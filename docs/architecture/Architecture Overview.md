# Architecture Overview

> **Status:** Current (apiVersion 1).

## Shape of the system

The system has three kinds of package. A contract package defines what things look like. Generator and field packages implement the contract. A runtime and a studio load those packages and run them. Dependencies point one way only.

```text
contract  <--  generators (grass, tree, ...)
contract  <--  fields (wind, terrain, ...)
contract  <--  effects, modulators, rigs, layers, simulations
contract  <--  runtime  <--  panel  <--  studio
                  ^
                  |
       generator demos use runtime + panel
```

Rules that follow from this picture:

- A generator imports the contract and Three.js (as a peer dependency). It never imports the runtime, the panel, the studio or another generator.
- The runtime imports the contract. It does not import any specific generator.
- The studio loads generators through registration, never by name.
- A generator's demo is the runtime plus the panel plus that generator. It is not a fork of the studio.

## Packages

| Package | Responsibility |
| --- | --- |
| `contract` | Definition helpers, parameter schema, role interfaces, `apiVersion`, file format types and migrations |
| `runtime` | Stage, performance clock, composition loader, field resolution, effect stack, recorder interface |
| `panel` | Parameter UI generated from schemas |
| `studio` | Full application: compositions, variations, scores, preset library, recording workflow |
| `generator-*` | One generator each (grass, tree, scatter...), with logic, renderer, schema, presets, demo, tests |
| `field-*` | One field each (wind, terrain, density...) |
| `effect-*`, `modulator-*`, `rig-*` | Added as the matching roles are needed |

A package may export a **bundle**: several role members that one composition element activates together. `sun` exports a visible sun generator and a `field.sun`; `terrain` exports a visible dune generator and `field.height`. A bundle has one schema and one resolved seed, so the panel, presets and targets stay single (ADR-016).

## Roles

A package declares the roles it plays, what it provides and what it requires. Roles are capabilities, not base classes. Terrain is a field and a generator. A gust may be a simulation that contributes to the wind field.

| Role | Produces | Reads from |
| --- | --- | --- |
| Generator | Visible objects | Fields |
| Field | A sampled function of position and time | Other fields (optionally) |
| Modulator | Values over time | Anything exposing a value |
| Effect | A change to the final image | Parameters, fields |
| Rig | Camera and lighting behavior | Fields, modulators |
| Simulation | Evolving state | Fields (optional; replayable, checkpointed) |

## Inside a generator: generate, then render

Every generator separates two steps.

1. **Generate.** A pure function from parameters and seed to plain data (for a tree: nodes, branches, radii). No Three.js, no DOM, no clock. It can be tested and run anywhere.
2. **Render.** Turns that data into Three.js objects, attaches shading layers, and wires uniforms. Owns and disposes its GPU resources.

Parameters that change the data trigger regeneration. Parameters that only change appearance update uniforms and never regenerate. The schema marks which is which.

## How a frame runs

1. The performance clock advances (live: from real time, offline: by a fixed step).
2. Modulators and score automation write to parameters.
3. Fields update (for example the wind field's time uniform).
4. Each element's `update(dt, ctx)` runs. For GPU-driven generators this is nearly empty.
5. The effect stack renders the frame.
6. If recording, the recorder captures the frame.

Nothing outside the clock may read wall-clock time or unseeded randomness.

## How parameter values resolve

For any parameter, the value is the first of these that exists, highest priority first:

1. Live automation (modulator or score)
2. Variation override
3. Element value (set in the composition)
4. Generator preset (if the element references one)
5. Schema default

Every layer is plain data. Changing a lower layer flows up through everything above it unless it is overridden.

The seed resolves separately. The runtime combines the composition seed with the element's `seed` parameter and passes the result as `generate`'s `seed` argument. Generators use that argument, not `params.seed`, so changing the composition seed re-rolls every element that uses randomness.

## Fields and shaders

A field exposes two faces: a CPU sampler for placement and logic, and an optional shader chunk for use on the GPU. A generator that needs wind asks the context for the wind capability, receives the sampler and the chunk, and includes the chunk in its shading layer. It never imports the wind package.

Shading layers attach to materials at named hooks. Effects form an ordered stack. Both use the same parameter schema, so they get the panel, presets, serialization and automation without extra work. The layer interface is implementation-independent; ADR-010 chooses GLSL injection as the first backend, with TSL possible later. See [ADR-010](Architecture%20Decisions%20Record.md#adr-010-shader-authoring-approach-glsl-injection-or-tsl).

## Capability resolution

When a composition loads, the runtime reads the `provides` and `requires` of each element's definition, orders initialization so providers come first, and fails with a clear message if a hard requirement is missing. Optional requirements degrade gracefully (grass without terrain sits at height zero). A package that plays several roles exports a bundle; a terrain bundle can supply `field.height` while also acting as a visible generator. The runtime creates the bundle's fields before its generators and matches capabilities against all registered members. One element still has one id, one schema and one seed.

## Storage and export behind interfaces

The runtime never touches the filesystem or encoder directly. It talks to two interfaces.

- **`ProjectStore`:** reads and writes presets, compositions, variations, scores and takes. The web version uses the File System Access API against a project folder. A desktop shell could swap in Node file access.
- **`Recorder`:** captures frames. Live capture uses `captureStream` and `MediaRecorder`. Offline rendering uses a fixed-step WebCodecs path (frame-hash checked for scored renders); native ffmpeg under a desktop shell remains an optional later implementation of the same interface.

## What stays DOM-free

The contract, the generation step of every generator, the clock, parameter resolution and file migrations contain no DOM or browser-only code. They run in Node for tests and keep the desktop option open.
