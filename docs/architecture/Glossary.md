# Glossary

> **Status:** Current (apiVersion 1).

The settled vocabulary. Where a term replaces a more obvious one, the reason is given, because the reason is what keeps the word from drifting back.

## The things that make a scene

**Generator.** A unit that procedurally produces something visible: grass, a tree, scattered flowers. Defined once, with a parameter schema, presets, generation logic and a renderer. *Replaces "module", which collides with ES modules and npm modules.*

**Field.** A function of position and time that describes the world and is sampled by others: wind, terrain height, density, sun direction. Fields can expose both CPU samplers and shader functions. Generators read from fields and never from each other.

**Global field.** A field whose value does not depend on position, such as `field.sun` (direction, colour, intensity). It still uses the sampler interface, so consumers do not need a singleton or a direct import.

**Modulator.** A source of values over time that drives parameters and produces nothing visible: LFOs, noise, audio analysis, MIDI input, score tracks. Borrowed from synthesis.

**Effect.** A post-processing operation on the rendered image: bloom, grain, color grade, depth of field. Effects form an ordered effect stack on the stage.

**Deterministic effect.** An effect whose output depends only on its parameters and the current frame, such as dither. It is the default. A **non-deterministic effect** reads previous frames or other unrepeatable state, such as datamosh; it is live-only and excluded from offline/scored rendering (ADR-017).

**Rig.** Anything that frames or lights the scene, such as camera movement, cuts and lighting setups. The camera is treated as a performer, not a global.

**Simulation.** A role for anything with persistent state that evolves over time, such as boids, fluid or interactive grass. Stateful things threaten scrubbing and deterministic rendering, so they must be replayable from a seed or checkpoint. Deferred past v1.

**Role.** A capability a thing declares, not a type it inherits from. Terrain is both a field and a generator. A wind gust may be a simulation that feeds the wind field. Things state which roles they play, what they provide and what they require.

**Shading layer.** A small piece of shader logic that modifies a material at a defined hook, stacked with others (base color, snow, wet sheen, wind sway). Has parameters and a blend mode. *Replaces the overloaded "shader" and "material".*

**Hook.** A defined point in the material pipeline where a shading layer may act: vertex displacement, base color, normal, emissive, final output.

## Putting things together

**Element.** A generator placed in a composition, with its own parameters. *Replaces "instance", which is ambiguous with GPU instancing.*

**Composition.** The arrangement of elements, fields, effects and rigs that makes up one piece. *Replaces "scene", which collides with `THREE.Scene`.* Internally the stage still owns a Three.js scene.

**Stage.** The runtime environment that hosts a composition: renderer, camera, clock, resize handling and render loop. *Replaces "engine", which overpromises.*

**Studio.** The full application for composing, tuning, saving and recording. Built from the same reusable layers as everything else.

**Runtime.** The reusable layer that runs a stage, clock, fields and effect stack, with no editing UI.

**Panel.** The parameter user interface, generated automatically from schemas.

## Data and control

**Parameter.** A named, typed, serializable value that controls a generator, effect, shading layer or modulator. Uniforms are parameters.

**Schema.** The declaration of a thing's parameters: types, ranges, defaults and grouping. It is the source of the panel, presets, serialization and automation targets.

**Seed.** The value that makes generation deterministic. Same parameters and same seed give the same result. The *effective* seed is the composition seed combined with an element's `seed` parameter; it is what `generate` receives, and generators use it rather than the parameter.

**Preset.** A named parameter set for one generator, effect or layer, such as "old oak" or "windswept meadow". Always qualified by what it belongs to: generator preset, effect preset.

**Variation.** A named set of overrides applied to a base composition: changed parameters, swapped presets, toggled elements. Edits to the base flow into its variations. *Not called a "patch", which in synth culture means a whole configuration.*

**Override.** A change to a value layered over a lower layer. Values resolve in order: schema default, preset, element, variation, live automation.

**Target.** A reference of the form `<id>.<param>` used by variations, bindings and scores to reach one entry in a composition. `.enabled` and `.preset` are reserved keys, not parameters.

## Time and performance

**Performance.** A variation played over time.

**Score.** The pre-authored plan for a performance: tracks of automation and cues. *Replaces "timeline", which sounds like an editor widget.*

**Cue.** A discrete event at a point in the score, such as switching a variation or triggering a gust.

**Automation.** A parameter changing over time according to the score or a modulator.

**Take.** One recording of a performance, live or offline.

**Performance clock.** The clock the project owns. All time derives from it, never from wall-clock time, so playback can be paused, scrubbed, looped and rendered deterministically.

## Architecture

**Definition.** The serializable description a package exports for one role: id, `apiVersion`, title, version, schema, presets, and what it provides and requires. The registry holds definitions.

**Bundle.** A package-level collection of role definitions that one composition element activates together, sharing one schema and one resolved seed. The sun bundle is `sun` + `field.sun`; the terrain bundle is `terrain` + `field.height`. A bundle is a packaging shape, not a role (ADR-016).

**Capability.** A namespaced name for something the world offers or a package needs, such as `field.wind` or `field.height`. Requirement resolution matches needs to providers, so a generator never imports the provider.

**Contract.** The small, strictly versioned package that defines what a generator, field, modulator, effect or rig must look like.

**apiVersion.** The contract version a package declares that it targets, so the studio can accept, adapt or refuse it.

**Pass.** An internal render-pipeline step. Used inside the runtime only. Effect is the public term, and one effect may compile to several passes.

**Migration.** A function that upgrades a saved file from an older format version. Every format carries a version field.

**Project folder.** The directory on disk where presets, compositions, variations, scores and takes are saved.

## Not separate terms

**Scatterer.** A generator that places things using fields (flowers on terrain by a density field). It is a usage pattern, not a role.

**Atmosphere.** Sky, sun and time of day. A mix of a field and a generator, not a role of its own.
