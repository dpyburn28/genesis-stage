# Roadmap with Milestones

> **Status:** In progress.

## How to read this

Each milestone ends in something you can run and show. Milestones are ordered by what they prove, not by what is most fun. Sizes are relative effort: **S** is a few sessions, **M** a few weeks of part-time work, **L** more than that. There are no calendar dates, because a solo project's pace varies, and false dates cause more harm than help.

Generator and package ideas are collected separately in [Generator Ideas.md](Generator%20Ideas.md).

## Sequence at a glance

| # | Milestone | Proves | Size |
| --- | --- | --- | --- |
| M0 | Foundations and audit | The ideas fit the real code | M |
| M1 | Skeleton and contract v0 | The contract can run something | M |
| M2 | Fields: wind, dune terrain, sun | Shared world and bundles work | M |
| M3 | Grass | Generators plus shading layers plus fields | M |
| M4 | Panel and presets | Tuning feels like playing | M |
| M5 | Tree | Generate-then-render split, a second generator | M |
| M6 | Studio v1 and recording | The full loop: compose, tune, save, record | L |
| M7 | Contract freeze | Stability can begin | S |
| M8 | Score, effects, offline render | Performances are first-class | L |
| M9 | Extraction and extras | Independence | M |

## M0: Foundations and audit

**Work.** Finish the manifesto, glossary, non-goals and architecture documents. Audit the actual port targets from `To-Port/Three-World` (wind, grass, dune terrain, sand, sun, both skies, dither, datamosh) and `To-Port/parametric-tree` (tree only). Record reference captures. Decide the target output. Resolve the shader-authoring and datamosh questions.

**Demo.** [`M0 Findings.md`](../records/M0%20Findings.md): the one-page summary of what was expected, what was real, what changed and the port map.

**Exit criteria.** Every target has a role mapping and a port plan. Cross-cutting findings are listed. Reference captures exist. The target output is fixed at 1080p60 WebM (ADR-018). Decisions are recorded for ADR-010 option C, multi-role bundles, deterministic effects/datamosh, sand deferral and dropped grass proximity.

## M1: Skeleton and contract v0

**Work.** Create the monorepo with contract, runtime and an examples area. Set up TypeScript, Vite, tests, and the lint rule for import boundaries. Implement the performance clock, the stage (renderer, camera, loop, resize) and the registry. Define `defineGenerator`, the parameter schema, and the context. Build one trivial generator (a rotating cube) to prove the contract.

**Demo.** A page that registers the cube generator, places it as an element from a composition JSON file, and renders it. Changing a parameter in the file changes the result.

**Exit criteria.** A generator written against the contract runs in the runtime with no knowledge of it. Boundary lint fails if violated. Dispose is tested.

## M2: Fields: wind and terrain

**Work.** Add the field role, capability resolution (`provides` and `requires`) and the field context. Implement the bundle runtime. Build `field-wind` with a CPU sampler and a GLSL chunk, and verify they agree numerically. Port the dune terrain as a `terrain` + `field.height` bundle. Build the `sun` + `field.sun` bundle and prove one element can provide both a disk and a global field.

**Demo.** A dune terrain lit by a sun, with a test generator (even a scatter of cubes) that sits on the height field and tilts with the wind, each unaware of the others.

**Exit criteria.** A missing required field fails clearly. An optional field degrades gracefully. CPU and GPU samples match. One bundle element creates and disposes all members, and grass/tree can read `field.height` without importing the terrain.

## M3: Grass

**Work.** Port grass with the generate-then-render split, seeded generation, instancing, and a sway shading layer that uses the wind chunk. Implement the minimal GLSL layer backend chosen by ADR-010. Read optional `field.height` so blades sit on the dune surface. Drop the proximity field, interaction map and colliders.

**Demo.** A grass field on dune terrain moving in wind, controlled from a config file, with at least three presets.

**Exit criteria.** Parity with the reference capture. Same seed gives the same field. Wind changes affect grass without grass importing wind. Frame rate meets your target at the intended blade count. The layer stays independent of the GLSL backend at the contract boundary.

## M4: Panel and presets

**Work.** Build panel to generate controls from schemas. Implement `ProjectStore` over the File System Access API with a project folder. Implement generator presets and element-level saving. Add the file format version field and the migration runner from day one, even with only version 1.

**Demo.** Open the project folder, tune grass live, save it as a preset, reload, and load it back. Edit a file by hand and see it apply.

**Exit criteria.** The same panel works for grass, wind and terrain without per-generator UI code. A migration test exists with a saved v1 fixture. Unknown keys survive a save.

## M5: Tree

**Work.** Port the tree: pure `generate` returning nodes, branches, roots, birth/death and species data; a separate mesher; seeded growth; no module globals. Keep age as a view over the birth/death skeleton, not a re-simulation. Add optional `field.height`, `field.wind` and `field.sun`. Port only the tree: not parametric-tree's ground, rocks, grass, forest, 2D view or studio UI. If generation is slow, introduce a worker behind the same interface.

**Demo.** A composition with dune terrain, wind, sun, grass and a tree, all tuned through the same panel.

**Exit criteria.** The tree generation unit tests run in Node. Scrubbing age back and forth is stable without re-simulating. The fixed-seed age-180 composition is visually checked against the mature reference for silhouette, branch taper, roots and leaf scale. Two generators coexist with no coupling. The 24k-node cap and compressed growth horizon are documented as deliberate limits. This is the first real test of whether the contract is right: record every place it felt wrong.

## M6: Studio v1 and recording

**Work.** Build the studio shell: composition editing (add, remove, reorder elements), variations as overrides, composition and variation files, and a clean stage view without UI. Add stage camera orbit, pan, zoom, reset, and scene/tree framing controls. Port the temperate and desert skies with a continuous spherical cloud field that avoids seams, pole pinching and horizon singularities; compose the v1 desert without sand particles. Implement live recording through the `Recorder` interface and write take records at 1080p60 WebM.

**Demo.** Compose a scene, navigate and frame it with the stage camera, make two variations, play one, record a take, and have the take record point back to everything needed to reproduce it. The desert uses dunes, sky, sun and wind; the absence of sand is deliberate.

**Exit criteria.** The full loop works end to end. A composition saved today opens after a restart and after a code change. Stage camera orbit, pan, zoom, reset, and scene/tree framing work. Both skies render without cloud seams or pole pinching, and desert cloud controls visibly affect coverage. Recording a take does not change what is rendered.

**Status: Complete.** Browser smoke testing covered composition add/remove/reorder and save/reopen, two variations with parameter and enabled-state overrides, clean view and Escape restoration, and a full 30-second 1080p60 VP9/Opus recording with a take record. The project-folder test shim persisted data across reloads; the user subsequently confirmed the native picker and project save/reopen in Chrome.

## M7: Contract freeze

**Work.** Review every place the contract hurt during M3 to M6. Before freezing, resolve ADR-011 and add a small effect vertical slice that exercises effect creation, pass ordering, parameter updates, disposal, and deterministic/non-deterministic handling. The full dither and datamosh ports remain in M8. Make the final breaking changes, enforce supported `apiVersion` compatibility, write any required file-format migration, and document the contract. Bump `apiVersion` to 1 only after the effect slice passes. Write the generator author guide, using a new small generator (scatter, for example) as the test: if it can be written from the guide without touching other code, the contract is ready.

**Exit criteria.** A new generator is built from the guide alone. The effect slice proves the frozen interface against both deterministic and non-deterministic effects. The runtime clearly rejects unsupported API versions. All existing files migrate cleanly. The decision records are updated.

**Status: Complete.** API v1 is enforced and frozen; ADR-020 resolves ADR-011 and ADR-021 records the freeze. The effect slice covers ordered shader passes, mixing, feedback, lifecycle and live-only restrictions. Known shipped v0 preset targets migrate to v2 in memory, and the studio can load saved grass presets. Unknown custom v0 targets are rejected rather than silently migrated.

Verification: the full source test suite, boundary lint and production build pass. An independent author trial identified guide gaps; after the guide was revised, the same author built a different generator using the guide without consulting implementation source or runtime introspection. Type-checking, runtime lifecycle tests and browser rendering with a live color update passed. The author retained context from the first trial, so the final trial was not blind. The user confirmed the effects work in the browser; browser GPU checks cover identity color parity, ordered multi-pass mixing, feedback, resize reset and return to direct rendering. A project-store shim exercised legacy grass preset loading, backup and reopening; the user's previously selected project and its composition and take files were checked without modifying them. That project contained no saved presets. A 30-second effects take made through the studio using a project-store shim played in Chrome, with 1080p VP9 video and Opus audio; an additional decoded color test confirmed the effect output appeared in the recording.

## M8: Score, effects, offline render

**Work.** Add modulators and the score format. Complete the effect stack using the approach validated in M7. Port dither as a deterministic effect and datamosh as a live-only, `deterministic: false` effect. Implement an offline `Recorder` with a fixed timestep at the 1080p60 output profile.

**Demo.** A scored performance that renders frame-identically on two runs. A separate live take demonstrates datamosh, clearly marked non-deterministic.

**Exit criteria.** Determinism verified by comparing frame hashes across runs. Scrubbing to any time gives the right frame. Offline/scored rendering refuses non-deterministic effects with a clear message.

**Status: Complete.** Dither and live-only datamosh are available through the studio effect picker. Versioned scores, scalar modulator bindings, an LFO, fixed-step studio playback, replay-based scrubbing and silent offline score export are implemented. Encoding, native-folder studio validation and matching scored frame hashes are recorded in ADR-022.

The user recorded a separate live datamosh take to a native project folder in Chrome and confirmed visible trails in playback. Its v1 take record marks it `mode: "live"` and `deterministic: false`; FFprobe identified 1080p VP9 and stereo Opus. A studio browser test using an origin-private project-folder shim rejected datamosh both when enabled initially and when enabled briefly between frame boundaries by a cue. Cue-driven scrubbing and offline export displayed the non-deterministic-effect error, and the failed export left no take files.

Closeout verification: all 120 tests, boundary lint, TypeScript build and Vite production build passed; the studio entrypoint also passed a separate strict type-check. The Vite build reported its existing large-chunk warning. Frame hashes matched across all 1,800 frames of two representative scored runs on the same browser and graphics configuration; ten sampled scrubs matched, including frames around cues. These checks do not prove pixel identity across machines or exhaustively test every possible seek time. Studio score authoring and non-silent audio are future work.

## M9: Extraction and extras

**Work.** Extract a mature generator into its own repository with history. Add a rig, then simulations with checkpointing if wanted, starting with the deferred sand particles. Optional: desktop shell, if offline rendering needs native encoding.

**Exit criteria.** An extracted generator still builds, tests and runs its demo on its own.

**Status: Complete.** The tree generator has been extracted into a fresh local repository with a bundled contract snapshot and an initial commit. At the user's choice, the earlier prototype repository and its history were not included; the Gen-Stage workspace has no Git history to preserve. A clean clone installed its own dependencies, passed 22 tests and built independently. Its browser demo rendered the tree and responded to age and species changes.

The first rig is a deterministic orbit camera with studio controls, score automation and explicit manual pause/resume. The runtime rejects competing rigs. Focused tests cover lifecycle, automation, reconstruction, conflicts and offline camera behavior. Browser checks exercised studio pause/resume and repeated score seeks, and exported 30-second active- and paused-rig scores to a temporary browser-private project; both restored the preview camera and recorded the rig state in take metadata. The test scene was empty, so these checks do not establish frame-identical rendered scene pixels. Simulations and the desktop shell remain optional.

**Follow-up: simulations and sand.** The simulation role and bounded checkpoint replay are implemented (ADR-023), with a separate Desert with sand demo, sand controls, and a Sand study score. Tests compare seeded particle state and checkpoint seeks against replay from zero, including fractional times and effect cues. The integrated browser rendered the default 5,500-particle desert, exercised playback and scrubbing, and matched 361 uncompressed 320×180 frame hashes across two fixed-step runs plus seven sampled seeks on the same graphics setup. A separate 30-second sand score export produced 1,800 frames; Mediabunny read the temporary file as 30 seconds, 1920×1080 VP9 with Opus audio. The integrated browser did not play that file, and it was not a native-folder studio export. These checks do not establish cross-device pixel identity or original visual parity.

**Follow-up: score authoring.** The studio can create and edit project scores, tracks, keys and cues in an integrated bottom workspace; drafts re-evaluate the viewport live at the playhead and autosave once the score has been saved. Validation, save/reopen, preservation of unknown nested fields, scrubbing, and a 30-second export whose take record contained the unsaved draft were exercised in a browser-private project. This was not a native-folder export or playback check.

**Follow-up: professional studio UI.** The studio was rebuilt to the approved professional layout: a three-panel shell with a persistent bottom score workspace, typed selection across elements, layers, effects and rigs, a live composition hierarchy, a role-aware inspector, mode and save-state indicators, and the old flat control list retired. The runtime, contract, file formats, project store, scoring, recording, effects, rigs, layers, fields and camera behavior were unchanged. The phased plan and its settled decisions are recorded in [Professional Studio UI Plan](../records/Professional%20Studio%20UI%20Plan.md).

**Follow-up: desktop shell.** An experimental macOS Electron shell reuses the studio and project formats, with a native picker and isolated filesystem bridge. Native storage tests cover project and score round trips, seekable writes, cancellation and path validation. The user confirmed that opening a project folder, saving and reopening projects and scores, recording, and offline export work in the packaged app. The shell does not add non-silent offline audio or native encoding, and the macOS build is unsigned and not notarized.

**Follow-up: audio foundation (in progress).** A device-independent audio-source interface, a transport using the performance clock, and binary project-file reads are available. They are not yet wired to studio playback or recording. Imported tracks, the synth, analysis, mixing and non-silent export remain future work; see ADR-024.

### Audio implementation plan

**Goal.** Support two audio generators: an imported track and one synth instrument. They can play together; each visual binding can select the track, the synth or their combined mix for analysis. The synth supports programmed notes and live playing. Effects and synth chains are future work.

1. **Foundation — in progress.** Define device-independent audio sources and a shared transport; provide binary project-asset access in the browser and desktop. Preserve existing projects and silent exports. The source interface, clock-based transport and binary reads exist, but are not connected to the studio. Desktop reads currently buffer whole files. Define and version audio-related saved data when its format is introduced, and record audio settings and asset identity in take metadata when audio export is added.
2. **Imported-track generator.** Import audio into the project with gain, timeline offset, trimming and mute. Synchronize playback, pause, restart and seeking with the score. Report missing, changed or unsupported assets explicitly.
3. **Synth generator.** Implement a single instrument with oscillator, envelope, gain and pitch controls, a simple score-based note sequencer, and live playing from the computer keyboard or a MIDI controller. Capture live notes into a score for repeatable playback and export; unrecorded live input cannot be reproduced offline. Leave effects and chains for later.
4. **Analysis and visual bindings.** Provide waveform/level, frequency bands including bass, and detected beat/onset events for each source and the mix. Let each binding choose its signal, target parameter, range and smoothing. Support continuous modulation such as bass-driven wind and event-based changes such as advancing tree age on each beat. Beat counts must reconstruct consistently across seeks and replay; detection is adjustable and heuristic. Detect conflicting parameter drivers and feedback cycles, including analysis driving synth parameters that alter the analyzed audio.
5. **Preview, recording and export.** Synchronize audio, analysis and visuals through the score timeline, including pause and seek. Include the mix in live recordings and offline score exports. Prototype non-silent encoding early: ADR-022's silent Opus workaround cannot encode real audio. Resolve and verify encoder priming, end trimming and synchronization before selecting an encoding path; use native encoding only if needed.
6. **Verification.** Test mixing, source selection, analysis, beat counts, saved note sequences and compatibility with silent projects. Compare repeated playback, seeks and offline renders on the same setup. Test 30- and 180-second browser and desktop exports for audible playback, synchronization, duration, cancellation and memory use; check MIDI permissions and unavailable devices, missing files, unsupported codecs and write failures. Validate asset identity and take metadata.

**Done when:** an imported track and sequenced synth play together, either source or their mix drives visuals, and the same scored performance exports with synchronized audible audio.

## Gates

Three points are decisions, not tasks. Do not pass them on momentum.

- **After M0:** If the audit shows the old code is much worse than expected, adjust sizes before starting M1. M0 is complete; the sizes below already account for the stateful sand deferral and the multi-role bundle work.
- **After M5 — addressed:** The contract remained at `apiVersion 0` through M6. Sun and terrain exercised bundles, and grass and tree exercised generators, fields and layers. M7 added the missing representative effect path and API version checks; full dither/datamosh ports remain in M8.
- **Before M8 — addressed:** The silent offline encoding path is selected and tested (ADR-022). The target output remains 1080p60 WebM (ADR-018).

## Always-on tracks

These continue through every milestone.

- Keep the glossary and decision records current.
- Add a file fixture whenever a format changes.
- Check disposal and determinism whenever a generator is added.
- Keep a short log of contract pain points. It is the raw material for M7.
