# Architecture Decision Records

> **Status:** Current (apiVersion 1).

Each record has a status: **Accepted**, **Proposed** (leaning, not locked), or **Open** (undecided). Add new records at the end, and supersede instead of editing history.

## ADR-001: Project vocabulary

**Status:** Accepted

**Context.** The obvious names collide with existing terms: module (ES and npm modules), scene (`THREE.Scene`), instance (GPU instancing), engine (overpromises), patch (means a whole configuration in synth culture).

**Decision.** Use generator, composition, element, stage, variation (as overrides), score, performance and take. Add field, modulator, effect, rig and shading layer as roles. The glossary is the source of truth.

**Consequences.** Code, files and docs use the same words. A new term is added to the glossary before it appears in code.

## ADR-002: Monorepo of packages with a thin contract

**Status:** Accepted

**Context.** Generators should be usable alone and in the studio, and new ones should be easy to add. A single package with folders is simpler, but gives weaker boundaries and no independent use.

**Decision.** One monorepo (pnpm workspaces), one package per generator, field and so on, plus contract, runtime, panel and studio. Dependencies point toward the contract only. Three.js is a peer dependency with a pinned range.

**Consequences.** More tooling, but real independence and enforced boundaries. A lint rule forbids forbidden imports. Packages can be extracted later.

## ADR-003: Roles, not a type hierarchy

**Status:** Accepted

**Context.** Terrain is both a field and a generator. A gust might be both a simulation and a field contribution.

**Decision.** Things declare roles plus what they provide and require. There is no shared base class.

**Consequences.** Flexible, and new roles can be added without disturbing old ones. The runtime has to resolve capabilities, which is more work than a fixed list.

## ADR-004: Separate generation from rendering

**Status:** Accepted

**Context.** The tree algorithm should be testable, seedable and reusable, and should not need a GPU.

**Decision.** Every generator has a pure `generate(params, seed)` step returning plain data and a separate render step. The `effect` field on parameters says which step a change touches.

**Consequences.** Unit tests run in Node. Appearance-only parameters never trigger regeneration. Authors need a slightly more structured approach than a single class.

## ADR-005: Shared world through fields

**Status:** Accepted

**Context.** Grass needs wind, trees and grass need ground. Direct imports between packages would couple everything.

**Decision.** Generators read shared services through capabilities (`field.wind`, `field.height`). Fields expose a CPU sampler and an optional shader chunk. Generators never import each other.

**Consequences.** Any new generator immediately works with any field. A lint rule enforces it. Some cross-generator effects (a tree shading nearby grass) need a field to carry the information.

## ADR-006: Owned clock and determinism

**Status:** Accepted

**Context.** Performances must be scrubbable, loopable and reproducible, and offline rendering needs a fixed timestep.

**Decision.** All time comes from the performance clock. Randomness comes from the seeded random in the context (`ctx.random`) or in generate services (`services.random`), built from the resolved seed. Generation and update code may not call `Date.now`, `performance.now` or `Math.random`.

**Consequences.** Same seed and score give the same frames. Stateful simulations are deferred until they can be replayed or checkpointed.

## ADR-007: Layered parameters, variations as overrides

**Status:** Accepted

**Context.** There are presets at two levels and live automation on top. Full copies would drift from their originals.

**Decision.** Resolve values in order: automation, variation override, element value, preset, schema default. Variations store only differences from a base composition.

**Consequences.** Editing the base flows into variations. Missing override targets must be handled gracefully (see file format spec).

## ADR-008: Web app first, Chromium only, desktop optional

**Status:** Accepted

**Context.** The tool is for one person. Three.js is web-native. File System Access and WebCodecs work in Chrome. Long, high-resolution renders are the main weakness.

**Decision.** Build as a web app run locally, target Chromium, put storage and recording behind `ProjectStore` and `Recorder` interfaces, and keep the core DOM-free. The user subsequently chose to add an Electron shell before deciding whether native ffmpeg is necessary.

**Consequences.** Fast iteration, no cross-browser burden. The experimental macOS shell reuses the studio and browser project's validation and take-writer semantics over a narrow, isolated native filesystem bridge. The browser remains supported. The existing offline encoder is still used; the user confirmed offline export works in the packaged app. Desktop builds are unsigned and not notarized. Symlinks within project paths are rejected; as with other path-based filesystem code, concurrent external replacement of directories is not an atomic security boundary.

## ADR-009: Delay splitting into separate repositories

**Status:** Accepted

**Context.** Independence is wanted, but each contract change would otherwise require coordinated updates across repositories.

**Decision.** Keep everything in the monorepo. Extract a generator into its own repository only after the v1 port (grass, tree, wind, sun, dune terrain and effects) has proven and frozen the contract. Use `git filter-repo` to preserve history.

**Consequences.** Packages are already independently versioned and publishable, so extraction is mechanical later.

## ADR-010: Shader authoring approach (GLSL injection or TSL)

**Status:** Accepted

**Context.** Shading layers and effects need a mechanism. GLSL chunk injection (`onBeforeCompile`, or a library like three-custom-shader-material) is documented and works now. TSL composes natively and is portable to WebGPU, but is younger. M0 read both source projects: every existing shader is GLSL, including the grass wind chunk, dune material, skies and effects.

**Decision.** Option (c): keep `ShadingLayerDefinition` implementation-agnostic and build the first backend on GLSL injection. The contract exposes hooks, blend modes and parameters, not a shader graph. A TSL backend can be added later behind the same definition without changing saved files.

**Consequences.** The port can reuse the existing GLSL logic and get visual parity first. The layer authoring surface must be small enough that a second backend is possible: a layer provides shader source/functions and uniform bindings, not direct material internals. The implementation detail stays out of the file format.

**Decide by.** Before the first shading layer is shared between two generators. M0 satisfies this: the grass sway layer is the first, and it must not leak GLSL into the contract.

## ADR-011: Build the effect stack on an existing library

**Status:** Superseded by ADR-020

**Context.** The postprocessing library merges compatible effects into one pass for performance. A hand-rolled composer would be simpler to control but slower and more work.

**Decision (proposed).** Build the effect stack on postprocessing, behind the Effect contract so it can be replaced.

**Consequences.** Less code and better performance, at the cost of a dependency that must be kept compatible with the pinned Three.js range.

## ADR-012: Recording path

**Status:** Accepted for the silent offline encoding path; see ADR-022

**Context.** Live capture is quick but depends on GPU speed. Offline rendering at a fixed timestep is frame-perfect but needs an encoder. WebCodecs has limited container support, ffmpeg.wasm is slow, and native ffmpeg needs a desktop shell.

**Decision.** v1 ships live capture. For M8 offline rendering, use Chromium WebCodecs VP9 and Mediabunny streaming WebM with a silent Opus track, subject to the limitations in ADR-022.

**Scope.** The target is 1920×1080, 60 fps, WebM/VP9 + Opus, 30–180 s (ADR-018). Studio scored export is implemented; the M8 end-to-end determinism gate remains open.

## ADR-013: When the contract freezes

**Status:** Accepted (post-M5 gate)

**Context.** Freezing early risks locking in mistakes. Freezing late risks never stabilizing.

**Decision.** Keep the contract at `apiVersion 0` through M6. Freeze in M7 only after grass, tree, wind, sun and dune terrain have exercised their roles, a representative deterministic and non-deterministic effect path has validated the effect contract, ADR-011 is resolved, and the runtime enforces supported API versions. Then bump to version 1 and require strict versioning with migrations. Full dither and datamosh ports remain in M8.

**Consequences.** Early churn is expected and accepted. File format versions are tracked from the start, so saved work is protected even while the contract changes.

## ADR-014: Resolve the seed before generation

**Status:** Accepted

**Context.** A composition has a seed, an element may declare a `seed` parameter, and the contract passes a `seed` argument to `generate`. Without a rule, generators would read `params.seed`, or the two values would diverge and a take would not reproduce.

**Decision.** The runtime combines the composition seed with the element's `seed` parameter and passes the result as `generate`'s `seed` argument. That argument, through `services.random`, is the only source of randomness in generation. `params.seed` is the stored, editable value and is not read directly in code.

**Consequences.** Changing the composition seed re-rolls every element that uses randomness, while an element's seed parameter can still pin it. Takes record the composition seed. Determinism tests compare against the resolved seed.

## ADR-015: Address every targetable entry by id

**Status:** Accepted

**Context.** Elements have ids so variations, bindings and scores can target them. Effects, rigs and shading layers did not, so the format had no valid way to write an override such as `bloom.enabled`.

**Decision.** Every entry that can be targeted carries an `id` unique within the composition: elements, effects, rigs and layers. A target is `<id>.<param>`. `.enabled` and `.preset` are reserved keys, and the separate `toggles` map is dropped in favour of `<id>.enabled`.

**Consequences.** Targets are uniform and readable in saved files. Effects and rigs need ids when added. Two instances of the same definition are addressed independently.

## ADR-016: One element can activate a multi-role bundle

**Status:** Accepted

**Context.** Two audited packages play two roles that must stay in sync. The sun is a visible disk (`sun` generator) and the canonical direction/colour/intensity (`field.sun`). Dune terrain is a visible mesh (`terrain` generator) and `field.height`. The old contract says a package registers one definition per role, but a composition element references one definition. Activating the sun therefore creates the disk and leaves `field.sun` unresolved, and the scene has to push sun data into consumers by hand. The same problem appears for terrain.

**Decision.** Add a bundle definition. A bundle has one id, one schema, one resolved seed and one preset set, and contains two or more role members that share the resolved parameters. A composition element references the bundle id; the runtime instantiates all members, exposes each member's capabilities, creates fields before generators, and disposes all of them together. Targets remain `<elementId>.<param>` and address the bundle's shared schema. The bundle id is the element definition id; member ids keep their role naming (`sun` and `field.sun`, `terrain` and `field.height`).

**Consequences.** One element can light the scene and provide the lighting field without a second seed or a push API. The runtime gains a small amount of ordering logic. Bundle schemas must be one shared shape, so role-specific parameters are merged and irrelevant parameters are ignored by the member that does not use them. Presets target the bundle once. The file format does not need a new key: `definition` may name a bundle.

## ADR-017: Stateful effects declare non-determinism

**Status:** Accepted

**Context.** Dither is a pure function of the current image. Datamosh feeds the previous frame back into the current frame through ping-pong render targets and advances from the live frame sequence. Under the determinism rule, the two cannot be treated as equivalent. Hiding the difference would let a composition claim reproducibility it does not have.

**Decision.** `EffectDefinition` gains `deterministic?: boolean`, default `true`. An effect that reads previous frames or other non-reproducible state must set `deterministic: false`. The runtime marks the composition as non-reproducible, warns in the studio, and refuses to use a non-deterministic effect in offline or scored rendering. Live takes may include it. The datamosh effect sets `deterministic: false`; dither stays `true`.

**Consequences.** Datamosh is explicitly live-only in v1. Offline rendering remains honest. A future replay/checkpoint implementation for datamosh would need a separate decision and a fixed-step contract; the flag alone does not make it deterministic.

## ADR-018: Target output for v1

**Status:** Accepted

**Context.** Recording strategy depends on resolution, frame rate, length and container. The old experiments used `CCapture` at up to 1920×1080, and the project targets Chromium on a capable desktop. The take example already uses `.webm` at 1920×1080 and 60 fps.

**Decision.** v1 records **1920×1080, 60 fps, WebM with VP9 video and Opus audio, takes of 30–180 seconds**. Live `MediaRecorder` capture is the v1 path. The `Recorder` interface remains open for an offline implementation; the target output is fixed so tests and reference captures share one shape.

**Consequences.** A single reference machine can be benchmarked at a known load. Longer or higher-resolution takes are not a v1 promise. Offline rendering, when added, must produce the same output shape or declare a different profile in the take record.

## ADR-019: Sand particles are deferred past v1

**Status:** Accepted

**Context.** The desert scene's sand is 5,500 CPU particles advanced by wall-clock frame deltas and `Math.random()` launches, with persistent state. It depends on the live wind system and dune height. Porting it as a generator would break the determinism rule; porting it as a simulation needs fixed-step replay or checkpointing, which the non-goals defer. The dunes, sky, sun and wind already carry the desert's visual identity.

**Decision.** Do not port the original `SandParticles` simulation in v1. v1 desert = dune terrain, desert sky, sun, wind and effects. A stateless GPU lookalike may be added later as a visual approximation. The original stateful version may be ported as a simulation only after the simulation role has a replay/checkpoint design.

**Consequences.** The desert ships without the sand haze and saltation layer. The capture reference still includes sand, so parity for the desert is agreed at the terrain/sky/sun/wind level, not the particle level. This is recorded in the audit and risk register.

## ADR-020: Effect composition backend

**Status:** Accepted; resolves ADR-011

**Context.** M7 needs to exercise ordinary image effects and previous-frame feedback without exposing a third-party composer's objects to effect authors.

**Decision.** Use `postprocessing` for pass scheduling and render targets behind the effect contract. Authors return ordered GLSL pass descriptors and live uniforms; the runtime handles the scene input, whole-effect mix, feedback buffers, output color conversion, and disposal. A feedback pass must declare its effect non-deterministic. History starts from the current input and resets when the stack is rebuilt or resized. The slice does not implement datamosh or dither; those remain in M8.

**Consequences.** This implementation schedules individual passes; it does not currently merge effects into a single optimized pass. Processing uses 8-bit intermediate buffers, so HDR parity is not guaranteed. The dependency is pinned and its Three.js peer range constrains the runtime to `>=0.180.0 <0.188.0`. A future backend must preserve the contract or introduce a versioned change.

## ADR-021: Freeze the API v1 contract

**Status:** Accepted

**Context.** M7 exercised generators, fields, bundles, shading layers, and deterministic and live-only effects. The registry enforces the supported API version, and preset migration covers known compatible shipped v0 targets.

**Decision.** Freeze the implemented contract at `apiVersion 1`. Breaking changes require an API version bump and the relevant saved-file migrations. Unknown custom v0 preset targets are not assumed compatible and require an explicit migration. Full dither, datamosh, scores and offline recording remain M8 work.

**Consequences.** Existing version 1 definitions have a stable contract boundary. The independent authoring test was iterative, not blind, and the verified project contained no user-saved preset files; these limits are recorded in the roadmap rather than treated as broader compatibility evidence.

## ADR-022: Offline recording candidate

**Status:** Accepted for the silent offline encoding path; studio scored export implemented

**Context.** ADR-012 originally left the offline encoder open. A standalone, headless Chrome prototype used WebCodecs and Mediabunny 1.66.2 to interleave VP9 video and silent Opus audio into files streamed to origin-private storage. These were synthetic canvas frames, not the application stage or scored frames.

**Evidence.**
- Mediabunny's ordinary Opus encoding padded the end: its reported durations were 30.013 and 180.013 seconds, while Chrome reported 30.020 and 180.020 seconds. Shortening the input masked the duration but left audio short, so it is not a fix. A separate FFmpeg WebAssembly experiment added Opus end-discard metadata, but Chrome's one-second decode was still 24 samples short.
- For the current **silent-only** output, the runtime now has an internal helper that supplies a pre-encoded 20 ms silent Opus packet repeatedly, with zero pre-skip. This avoids encoder priming and end padding without discarding input audio. It accepts only durations divisible by 20 ms, including all currently offered whole-second take durations; unsupported durations fail explicitly. This is not a solution for recorded or generated non-silent audio.
- A new prototype used that helper with Mediabunny's encoded-packet source and streamed 30- and 180-second 1920×1080 files to origin-private storage. Chrome and Mediabunny reported exact durations of 30 and 180 seconds. Chrome decoded exactly 1,440,000 and 8,640,000 audio samples respectively, with maximum absolute sample value about 2.1e-34; an independent FFmpeg decode produced the same sample counts and zero-valued 16-bit PCM.
- The new files contained 1,800 and 10,800 video packets. FFprobe independently checked every packet: timestamps were within 0.334 ms of the intended frame time, reflecting WebM's millisecond time base. Chrome played both files through their exact ends.
- A previous prototype using the same streaming target simulated cancellation and an injected write failure after data had been written, and removed the partial files. Cancellation closed rather than aborted Mediabunny's writable, so a production design must avoid overwriting an existing take and explicitly handle cleanup failures. These scenarios have not yet been retested through a production recorder.
- During the corrected long encodes, sampled JavaScript heap peaked at about 14 MB and 26 MB. Summed Chrome process-tree RSS peaked at about 1.07 GB and 1.10 GB including inspection; shared pages may be counted more than once. Chrome ran headless with GPU disabled, so neither figure establishes production GPU memory use or performance.

**Implementation.** `encodeSilentWebM` connects WebCodecs, Mediabunny and the silent-track helper to a caller-supplied fixed-step frame renderer. `BrowserProjectStore.createTakeWriter` supplies a seekable, backpressured stream and keeps its file writable uncommitted until successful finalization; cancellation and errors abort it and remove the placeholder. Generated UUID names and an existence check protect against ordinary name collisions, but the browser API does not provide an atomic create-if-absent operation across independent writers. `recordScore` connects the encoder to fixed-step score playback; the studio suppresses live updates and rendering, locks camera interaction, and restores the previous preview position paused. The offline path is separate from the existing Blob-based live `Recorder`. Take v2 records capture score inputs and camera parameters; if record creation fails after video commit, the video is retained and its path reported. Unit tests cover orchestration, writer operations, cancellation and surfaced cleanup errors with test doubles.

**Native-folder validation.** The user opened a dedicated project folder in Chrome and ran a separate test page using the integrated encoder, project writer, application `Stage` and `CompositionRuntime`, and cube generator. Both 30- and 180-second files were written to the selected folder; canceling a third run removed its partial file. Independent FFprobe inspection confirmed VP9 at 1920×1080, 1,800 and 10,800 video packets with maximum timestamp error below 0.334 ms, and durations of exactly 30 and 180 seconds. FFmpeg decoded exactly 1,440,000 and 8,640,000 silent Opus samples. The user confirmed both files played and could be sought near their ends in Chrome. This tested a simple unscored composition, not the studio recording workflow.

**Recording gate validation.** On an Apple M2, Chrome reported an ANGLE Metal renderer. A 180-second native-folder run of the simple stage finished in about 46 seconds; independent inspection again found 10,800 correctly timed VP9 packets and 8,640,000 decoded silent Opus samples. Sampled JavaScript heap peaked at 37.8 MB. Across the sampling interval, summed Chrome process-tree RSS peaked at 1,250 MiB, GPU-process RSS at 116 MiB, and the GPU process's mapped `IOAccelerator (graphics)` resident memory at 25 MiB. These are observational measurements, not exclusive recording costs: the process tree included other Chrome activity, shared memory can be counted more than once, and mapped graphics memory is not total GPU allocation. macOS reported that its GPU-process memory inspection was incomplete.

An invalid write sent through the real browser file stream surfaced a `TypeError` and removed its partial take. Separately, a real 24 MiB test volume ran out of space after 6,132 frames; Chrome surfaced `QuotaExceededError`, and the partial take was removed and its space reclaimed. The full test suite, boundary lint, TypeScript build and Vite production build passed.

**Studio integration validation.** Browser runs using a project-folder picker shim backed by origin-private storage exported 30- and 180-second scores with an animated parameter. FFprobe found 1,800 and 10,800 VP9 frames at 1920×1080/60 fps, with maximum timestamp error below 0.334 ms and exact durations; FFmpeg decoded 1,440,000 and 8,640,000 silent stereo Opus sample frames. Each run saved a matching v2 take record; the 30-second run restored a paused 0.5-second preview. A canceled run removed its partial take, and camera and timeline controls were locked during export. These were not native-folder studio exports.

**Native-folder studio validation.** The user opened a dedicated project folder in Chrome and exported 30- and 180-second scores from the studio, with an animated parameter and dither enable/disable cues. The user confirmed both videos played and could be sought near the end, and that canceling another export restored the paused 0.5-second preview. The folder contained only the two completed video/record pairs after cancellation. Independent FFprobe inspection found 1,800 and 10,800 VP9 packets at 1920×1080/60 fps, exact 30- and 180-second durations, and maximum timestamp error below 0.334 ms. FFmpeg decoded 1,440,000 and 8,640,000 silent stereo Opus sample frames. Both v2 records matched their video paths and contained the intended score and composition snapshots.

**Scored frame-hash validation.** A browser harness ran the actual score playback, stage, dither effect, offline encoder and project writer twice for a 30-second 1080p60 score. It hashed every uncompressed WebGL frame before VP9 encoding: all 1,800 hashes matched across runs, with 1,788 distinct hashes. The scene used the stateful rotating cube, an animated speed track and two effect-enable cues between frame boundaries. Ten scrubbed frames, including frames around both cues, matched the corresponding export frames. Both runs used the same browser and graphics environment; this is not a cross-machine pixel identity guarantee or a native-folder studio UI test.

**Remaining application work.** Non-silent Opus would need a separate priming and end-trimming solution.

**Limitations.** The VS Code integrated browser reported Opus encoding support but could not decode Opus for Mediabunny's encoder calibration; standalone Chrome succeeded. Chrome remains the supported browser, and encoder or decoder failures must be surfaced rather than silently changing the output profile.

## ADR-023: Checkpointed simulations and sand

**Status:** Accepted; extends ADR-019

**Context.** Stateful sand needs seeded randomness and replayable history rather than the original wall-clock and unseeded updates. API v1 is frozen for existing definitions.

**Decision.** Add a simulation role without changing existing v1 definitions or file formats. Simulations snapshot their own state, including RNG state. Scored playback replays fixed frame steps split at cue times and caches bounded, disposable in-memory checkpoints only when every other active member explicitly promises checkpoint-safe reconstruction. Effects, layers and rigs currently prevent checkpoint capture; replay from zero remains the fallback. Preserve compatible simulations across unrelated score-driven reloads.

The sand simulation approximates the original saltation, creep and avalanche with the same default 3,000/2,000/500 particles, optional terrain and wind fields, and soft point sprites. A 16×16 nearest-cell wind grid reduces CPU sampling, so this is not an exact physics port. Scored updates subdivide to approximately 60 Hz. Live updates cap one elapsed interval at 0.1 seconds to avoid unbounded catch-up, so live motion after a stall can lag wall time. Desert with sand is a separate demo; the original desert remains available.

**Consequences.** Seeking can avoid replaying the entire history but has a 32-entry, 32 MiB simulation-state budget and may fall back to replay. Determinism depends on participating definitions honoring their contracts; cross-device pixel identity and visual parity with the original are not guaranteed.

## ADR-024: Audio foundation

**Status:** In progress

**Decision.** Define a device-independent, asynchronous PCM source interface separately from visual generator roles. A transport can drive an existing `PerformanceClock` for play, pause, seek and bounded advancement; callers must coordinate ownership of that clock. The project store can read binary assets, and the desktop bridge transfers file bytes without decoding them as text.

**Consequences.** Existing definitions and file formats remain unchanged. The transport is not yet connected to score playback or an audio device, and there are no audio generators, mixer, analysis, audio metadata or non-silent encoding yet. Desktop reads currently buffer the entire file in memory. Those integrations and their timing and memory requirements remain to be validated.

## ADR-025: Imported model assets and deterministic animation

**Status:** Accepted; additive to apiVersion 1

**Context.** A 3D model is not like a procedural generator: it is an asynchronously loaded binary asset that carries skinned meshes (an armature), animation clips and materials. The contract is synchronous (`loadComposition` → `generate` → `create` without awaiting), and the file format has no asset concept. Importing models also touches two Non-Goals (an asset pipeline and imported-model editing), so the change needs an explicit decision rather than drift. The first case is a Mixamo humanoid with a 67-joint armature, one material and one near-static clip.

**Decision.** Support imported, rigged models as **one bespoke generator package per model**, not a universal "pick an asset" element. Add an additive asset layer instead of a new role:

- `DefinitionBase.assets?: Record<string, string>` declares the assets a definition needs, keyed by a local name.
- `GeneratorDefinition.create` gains an optional fourth `assets?: Assets` argument, scoped to that definition so two packages may both use the name `model`.
- New contract types `LoadedAsset` (parsed scene, animation clips, material names, `dispose`) and `Assets` (`require`, `has`).
- The runtime owns an async `RuntimeAssets` cache: `preloadDefinitions` / `preloadAssets` load and parse `.glb`/`.gltf` with `GLTFLoader` (never inside a definition package, so the import boundary holds) and hand a scoped bag to `create`. The cache outlives composition reloads and is freed by `disposeAssets()`; `dispose()` leaves it intact so score playback reset does not drop models the next `load` needs.
- Animation is sampled at an **absolute** time (`euclideanModulo(t * speed + offset, duration)`) rather than integrated with `mixer.update(dt)`, so scrubbing and offline/scored rendering stay deterministic.

**Consequences.** No `apiVersion` bump: existing definitions are unaffected because the new field and argument are optional. A host that loads a composition containing a model must preload first; the studio preloads each composition when it loads (and a definition's assets when it is added), which covers live, scored and offline paths without loading every model at boot. Instances clone the model (`SkeletonUtils.clone`) and its materials, disposing the cloned materials but not the shared geometry/textures, so several elements can share one load. A later `assets/` project-folder override for user-swappable skins is additive. DRACO/KTX2 decoders, multi-clip blending and morph-target control remain future work. A model authored with `alphaMode` BLEND and `doubleSided` makes `GLTFLoader` disable depth writes and render back faces, which shows a solid character's torso through its arms and its mouth through its head; each generator normalizes its own material (opaque, single-sided, depth-writing) rather than the runtime forcing a global policy. Non-Goals now treat importing a static model as a scoped exception, not a general asset pipeline or model editor.

