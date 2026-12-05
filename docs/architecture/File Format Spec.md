# File Format Specification

> **Status:** Current (presets/offline takes v2; composition/variation/score/live take v1).

## Principles

- Human-readable JSON, one concept per file, stable key names.
- Every file declares its format and version.
- Files reference other things by id and version range, never by file path or object identity.
- Saved work outlives code. Old versions always open, through migration.

## Common envelope

```json
{
  "format": "preset",
  "version": 2,
  "id": "oak-old",
  "title": "Old oak",
  "created": "2026-11-19T00:00:00Z",
  "modified": "2026-11-19T00:00:00Z"
}
```

Known format values: `preset`, `composition`, `variation`, `score`, `take`.

Every file carries `created` and `modified`; the examples below elide them for brevity.

## Generator preset

```json
{
  "format": "preset", "version": 2,
  "id": "oak-old", "title": "Old oak",
  "target": { "definition": "tree", "apiVersion": 1 },
  "params": { "species": "oak", "age": 0.9, "seed": 42 }
}
```

Only the values that differ from schema defaults need to be stored. Effect, shading layer and modulator presets use the same format with their own target. A preset may target a bundle id; it then applies the shared parameter set to every role member.

## Composition

```json
{
  "format": "composition", "version": 1,
  "id": "meadow-dusk", "title": "Meadow at dusk",
  "seed": 7,
  "stage": { "size": [1920, 1080], "fps": 60, "background": "#0b1020" },
  "elements": [
    { "id": "wind",  "definition": "field.wind",  "params": { "strength": 0.6 } },
    { "id": "sun",   "definition": "sun",         "preset": "late-afternoon" },
    { "id": "sky",   "definition": "sky-desert",  "preset": "clear-dusk" },
    { "id": "ground", "definition": "terrain",    "preset": "rolling-hills" },
    { "id": "grass", "definition": "grass",      "preset": "windswept",
      "params": { "count": 200000 },
      "layers": [{ "id": "frost", "definition": "layer.frost", "params": { "amount": 0.2 } }] },
    { "id": "oak",   "definition": "tree",       "preset": "oak-old",
      "transform": { "position": [120, 0, -40], "rotation": [0, 35, 0], "scale": [1.2, 1.2, 1.2] } }
  ],
  "effects": [ { "id": "bloom", "definition": "effect.bloom", "params": { "intensity": 0.4 } } ],
  "rigs": [ { "id": "orbit", "definition": "rig.orbit", "params": { "speed": 0.02 } } ],
  "bindings": [
    { "modulator": { "definition": "mod.lfo", "params": { "rate": 0.1 } },
      "target": "wind.strength", "range": [0.3, 0.9] }
  ]
}
```

Every targetable entry carries an `id` that is unique within the composition: elements (including fields placed as elements), effects, rigs and layers. Ids are the targets used by variations, bindings and scores. A target is `<id>.<param>`; `.enabled` and `.preset` are reserved keys that toggle an entry or swap its preset and are not parameters.

An element may also carry a generic `transform`, separate from its definition parameters and presets. It contains optional `position`, `rotation` and `scale` vectors (`[x, y, z]`). Position and scale default to `[0, 0, 0]` and `[1, 1, 1]`; rotation is Euler XYZ in degrees and defaults to `[0, 0, 0]`. Only non-default components need to be stored, and applying a preset never changes the transform. The runtime applies the transform to the element's rendered roots, not to its field sampling. Moving or scaling a terrain-dependent generator can therefore place it away from the ground, and moving a field-providing element such as `terrain` or `sun` does not move the field other elements sample.

Transforms are base-composition values in the current version. Variation overrides and score automation of transform components are a planned extension; their target paths will use names such as `<id>.transform.position`.

Effects can also specify `enabled` and a whole-effect `mix` between 0 and 1 (default 1). Their order in the array is their rendering order.

The runtime permits at most one active rig. Add `rig.orbit` in the studio with **Add orbit camera**, then tune its radius, height, speed, phase and target in the panel. Camera dragging, zooming and framing pause it until **Resume camera rig**; this pause persists through score seeks and composition reloads. Resume during score preview reconstructs the current time and leaves playback paused. A variation or cue can disable or enable the rig.

An element's `definition` may name a **bundle** (ADR-016). `sun` is one element even though it activates a visible generator and a `field.sun` member; `terrain` is one element even though it activates a mesh and `field.height`. The bundle shares one schema and one seed, so the element's `params` and targets remain single and unambiguous. Bundles are a runtime packaging detail, not a new file key.

A simulation is also an ordinary element, for example `{ "id": "sand", "definition": "simulation.sand" }`. It uses the same seed, parameter and preset rules; checkpoints are transient runtime data and are not saved in composition, score or take files.

## Variation

```json
{
  "format": "variation", "version": 1,
  "id": "storm", "title": "Storm rolling in",
  "base": { "composition": "meadow-dusk" },
  "overrides": {
    "wind.strength": 1.4,
    "grass.preset": "flattened",
    "bloom.enabled": false,
    "oak.enabled": false
  }
}
```

A variation stores only differences from its base. If the base changes, variations inherit the change except where they override. Override keys that no longer exist produce a warning, not an error, and are kept so nothing is silently lost.

## Score

```json
{
  "format": "score", "version": 1,
  "id": "meadow-take-plan",
  "base": { "composition": "meadow-dusk", "variation": "storm" },
  "duration": 90,
  "tracks": [
    { "target": "wind.strength", "keys": [[0, 0.3, "ease"], [30, 0.9, "ease"], [90, 0.4, "ease"]] },
    { "target": "oak.age", "keys": [[0, 0.0, "linear"], [60, 1.0, "linear"]] }
  ],
  "cues": [ { "at": 45, "action": "variation", "value": "storm" } ]
}
```

A cue's `action` is one of `variation`, `preset` or `enabled`: `value` names the variation or preset, or gives the boolean state. Times are in seconds on the performance clock. Scores contain no wall-clock values.

Version 1 requires `tracks` and `cues` arrays (they may be empty), a positive finite duration, and a base composition id. A track targets a numeric, integer or seed parameter of an element, layer, effect or rig. Its finite keys are strictly increasing and within the duration. Values before the first and after the last key hold the endpoint. The interpolation on the starting key controls the segment: `linear` is linear; `ease` is smoothstep (`3x² - 2x³`). Integer and seed results are rounded. Schema ranges and `automatable: false` are enforced.

Variation cues have no target; preset and enabled cues specify the entry id in `target`, for example `{ "at": 12, "action": "enabled", "target": "oak", "value": false }`. Cues apply at their exact timestamp. Evaluation selects the last variation at or before the requested time and then applies the latest preset and enabled cue for each entry, even if a variation cue came later. A duplicate cue for the same action and target at the same time is invalid. Seeking backward recomputes from the base rather than undoing state. Referenced variations and cue presets must exist; variation warnings are returned to the caller.

Bindings and tracks cannot drive the same target, nor can two bindings drive the same target. A binding's modulator must return a finite scalar; when `range` is present the output must be in 0..1 and is linearly mapped to the two endpoints. Without a range the scalar is used directly. `mod.lfo` produces `(sin(2π(rate × t + phase)) + 1) / 2`, with rate in cycles per second and phase in cycles. Register `lfoModulator` with the runtime registry before evaluating a score that uses it. Vector outputs and binding curves are not supported by this evaluator.

The runtime's `ScoreEvaluator` evaluates parameters and cues at arbitrary times, and `CompositionRuntime.applyScore` applies them in scored mode. It updates uniform parameters in place, coalesces element/layer rebuilds and reloads the composition for structural or non-uniform effect changes. `ScorePlayback` uses the composition frame rate for fixed simulation steps, splitting steps at cue times. Scrubbing restores the latest eligible checkpoint or rebuilds from time zero, then simulates to the requested time, including a final partial step when necessary. Checkpoints are per playback, captured at five-second frame boundaries, bounded to 32 entries and 32 MiB of simulation data, and invalidated by registry changes. Active effects, shading layers, rigs, or unverified stateful members force replay. Resuming from a partial step first reconstructs the preceding full frame. Dispose the playback when finished; it owns its evaluator. This requires definitions to follow their determinism contracts and does not guarantee identical pixels across different machines or graphics drivers.

In the studio, choose **New score** to use the current saved composition, or select a project or sample score and choose **Edit score**. If no project is open, either button first opens the project folder picker. The score editor is a persistent bottom workspace — a track list, a timeline of keys and cues, and a key/cue inspector — rather than a modal. Set the **Score ID** for a new score; enter a **Copy ID** for **Save as**. The editor adds and removes tracks, keys and variation, preset or enabled cues; target choices come from the base composition and numeric schema, excluding bound and non-automatable parameters. Times must be ordered within each track. **Save** and **Save as** validate the score and its references before writing; a sample's base composition must be saved in the project before the score can be saved. Existing unknown score, base, track and cue fields are retained unless their containing item is removed. The editor warns before discarding a draft and before overwriting an unrelated or externally changed score. External-change detection is not atomic across independent writers.

Edits re-evaluate the viewport at the playhead from the draft and its referenced inputs, debounced briefly, even before the draft is saved; **Export offline take** exports that live draft snapshot, not the last saved file, and the take record embeds it. A score that has already been saved autosaves after a short idle delay; new scores keep an explicit first save, and a score changed on disk is never overwritten without confirmation. Close the editor to keep or discard the draft and return to the live scene. Alternatively choose **Sample: wind study** or select a project score and choose **Preview score** to play a saved score without the editor. Use Play, Pause, Restart and the timeline; Refresh scores discovers files added while the project is open. Preview resolves referenced compositions, variations and presets, and reports missing or unsupported data. Scene structure editing and live recording are disabled during a saved-score preview. Exiting restores the live composition and restarts its animation. Long seeks can take time; a new timeline selection or Exit cancels the previous seek.

With a project open and a score preview active, **Export offline take** renders the entire score from zero, independently of the current timeline position. The score must have a whole-second duration from 30 to 180 seconds, a 60 fps composition and a 1920×1080 stage. An active camera rig runs during export; a manually paused rig leaves the camera fixed. Use **Cancel export** before finalization to remove the partial video. After export or cancellation, the prior preview position and camera state are restored and playback is left paused. Avoid closing the page during export: shutdown cannot guarantee cleanup.

## Take

```json
{
  "format": "take", "version": 1,
  "id": "2026-11-19-001",
  "performance": { "composition": "meadow-dusk", "variation": "storm", "score": "meadow-take-plan" },
  "seed": 7,
  "mode": "live",
  "deterministic": false,
  "output": {
    "file": "takes/2026-11-19-001.webm",
    "size": [1920, 1080],
    "fps": 60,
    "mimeType": "video/webm;codecs=vp9,opus"
  },
  "environment": { "packages": { "grass": "0.3.1", "tree": "0.2.0" }, "three": "0.180.0" }
}
```

A take is a record, not the video itself. It stores references, seed, and the versions of what ran. New live takes record whether the loaded effects are deterministic; this flag alone is not a guarantee of frame-identical live capture. Older takes may omit it.

Offline takes use version 2 and `mode: "offline"`. In addition to the common fields above, `output.duration` records the duration in seconds; `inputs` contains snapshots of the score, composition, referenced variations and project presets; and `camera` records position, quaternion, up vector, field of view, aspect, near/far planes, zoom and optional `rigPaused` (absent in older takes). With an active rig, the position, quaternion and up vector describe the camera at score initialization, before rig updates; otherwise they describe the fixed export camera. Built-in presets are supplied by the recorded package versions, not copied into `inputs`. The studio writes a matching JSON record alongside the video after committing the video; if that record cannot be saved, it reports the retained video path. It does not currently provide take browsing or a one-click reconstruction from these snapshots.

The output profile is **1920×1080, 60 fps, WebM/VP9 + Opus, 30–180 seconds** (ADR-018). The current stage has no audio input, so live and offline capture provide silent Opus tracks. A take that uses a non-deterministic effect is still a valid live take, but it is not reproducible frame-for-frame and must not be used for offline/scored rendering (ADR-017).

## Project folder layout

```text
project/
  project.json            format version, project title, supported contract range
  compositions/
  variations/
  scores/
  presets/
    generators/<definition-id>/
    effects/
    layers/
    modulators/
    rigs/
  takes/                  take records and their media files
```

One file per object. File names are the id plus `.json`.

## Versioning and migration policy

- `version` is an integer per format. It increases only on a breaking change to that format.
- Additive changes (new optional keys) do not bump the version.
- Every bump ships a migration function `vN -> vN+1` in the contract package, with a fixture test using a saved file from the old version.
- Opening a file runs the chain of migrations up to current. The original is never overwritten without an explicit save. A backup copy is written before saving a migrated file.
- Unknown keys are preserved on save, so a newer file edited by an older studio does not lose data.
- A file with a newer version than the studio understands opens read-only with a clear message.
- The contract package keeps a permanent set of example files for every format version as regression fixtures.

**Current implementation.** Preset v1 files targeting known shipped API v0 definitions migrate in memory to preset v2 and API v1; unknown v0 targets fail explicitly rather than being assumed compatible. Reading does not overwrite the original. Saving over a migrated preset through `savePreset` writes a `.backup` first and retains unknown keys. A contract migration can convert a v1 live take to v2 without inventing offline snapshots, but generic project-store reads do not automatically migrate takes. Newer preset versions are rejected, not opened read-only; the broader policies above remain goals rather than implemented behavior.

## Reference rules

- References use id plus an optional version range, such as `"tree@^0.2"`. A preset's `target` is the one structured exception: it records `definition` and `apiVersion` separately.
- Targets inside a composition (variation overrides, bindings, score tracks) are `<id>.<param>`, where `<id>` is an element, effect, rig or layer id. `.enabled` and `.preset` are reserved and are not parameters.
- A missing generator definition produces a placeholder element that keeps its parameters, so the composition can still be saved intact.
- A missing preset falls back to schema defaults plus the element's own params, with a warning.

## Open items

Binary data for large generated assets (cache files), a checksum for take reproducibility, a per-file generator field recording which studio version wrote it, and a diff-friendly canonical key order.
