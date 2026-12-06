# 3D Model Generators Plan

> **Status:** In progress. First target: `generator-default-man` (apiVersion 1).

## Goal

Support imported, rigged 3D models as first-class generators. A model is not a universal
"pick an asset" element; instead **each model ships its own bespoke generator package**, the way
`tree` and `grass` each ship their own schema and presets. A character is `generator-default-man`,
a bird would be `generator-bird`, and so on. The package author hardcodes the model's clip,
material and bone names, so the schema only exposes the controls that make sense for that model.

First concrete target: a "default man" generator built from the Mixamo character at
`Untitled.glb` (armature with 67 joints, one material `Bodymat`, one near-static clip
`mixamo.com`, 50 morph targets, ~1.79 m tall).

## What changes, and what does not

The system is synchronous and procedural: `loadComposition` → `generate` + `create` run without
awaiting. A `.glb` loads asynchronously. The only structural addition is an **async asset
preload** before elements are created, mirroring how fields resolve before generators. Everything
else (schema, presets, variations, score automation, transform, shading layers, disposal) is
unchanged.

- **Contract (additive, no `apiVersion` bump):** `DefinitionBase.assets?: Record<string, string>`
  declares the assets a definition needs; `GeneratorDefinition.create` gains an optional fourth
  `assets?: Assets` argument scoped to that definition; new `LoadedAsset` and `Assets` types.
- **Runtime:** a `RuntimeAssets` cache with `preloadDefinitions` / `preloadAssets` and a scoped
  `Assets.require(name)`. GLTF parsing lives in the runtime (`GLTFLoader`), never in a definition
  package, so the import-boundary rule is unchanged. The cache survives composition reloads
  (score playback, cue reconstruction); it is freed by `disposeAssets()` at teardown, not by
  `dispose()`, so a playback reset does not drop models that the next `load` still needs.
- **Generator package:** pure `generate` returns clip/material selection; `create` clones the
  preloaded scene (`SkeletonUtils.clone`), builds an `AnimationMixer`, maps named material
  overrides, and drives the mixer from `ctx.time.t`.

## Determinism

Animation is a pure function of the performance clock: `update` sets the mixer to an absolute,
looped time (`euclideanModulo(t * speed + offset, clip.duration)`) rather than integrating frame
deltas with `mixer.update(dt)`. Scrubbing and offline/scored rendering therefore work. v1 plays a
single clip; deterministic crossfades are a later, additive step. This matches the rest of
Gen-Stage: reproducible on the same setup, not a cross-device pixel-identity promise.

## Storage

Models ship inside the generator package (`packages/generator-default-man/assets/default-man.glb`)
and are referenced with `new URL("../assets/...", import.meta.url)`, resolved by Vite at build
time. No file-format change: a composition still references `definition: "default-man"`. A later,
additive `assets/` project-folder override for user-swappable skins is out of scope.

## Materials

Explicit, named PBR parameters the author maps to real material names (`Bodymat` here):
`bodyColor`, `bodyRoughness`, `bodyMetalness`. Defaults preserve the file's look (white color,
roughness 1, metalness 0) so the base-color texture is not tinted. Cloned materials are owned and
disposed per instance; shared geometry and textures stay with the runtime asset. Existing shading
layers already traverse any mesh root, so `layer.color-tint` / `layer.snow` apply to a model
unchanged. A `height` control scales the model into scene units, because the Armature carries a
`0.01` scale and scenes use units far larger than metres. The source material is authored
`alphaMode BLEND` + `doubleSided` (which disables depth writes and renders back faces), so `create`
normalizes the cloned material to opaque, single-sided, depth-writing; otherwise the torso shows
through the arms and the mouth through the head.

## Phases

1. **Contract:** additive `assets`, `LoadedAsset`, `Assets`, and the optional `create` argument.
2. **Runtime:** `RuntimeAssets`, preload methods, scoped asset bag threaded into generator
   creation, cache disposal, and tests with an injected fake loader.
3. **Package:** `generator-default-man` (schema, `generate`, `create`, asset, README, tests).
4. **Studio:** register the package; preload the current composition's assets when it loads and a
   definition's assets when it is added; free assets on page teardown.
5. **Docs:** ADR for asset loading and deterministic model animation; Contract Spec, Generator
   Author Guide, Non-Goals and root README updates. This plan moves to `docs/records/` when done.

## Risks

- **Async ripple:** every host that loads a composition containing a model must preload first.
  The cache survives reloads, so the studio preloads per composition (on load and when a model
  element is added) rather than loading every model at boot.
- **Large binary:** the first model is 35 MB; keep it inside the package and confirm whether it
  should be committed or kept local.
- **Ownership:** instances dispose cloned materials only; geometries and textures remain owned by
  the shared runtime asset so multiple elements can share one load.
- **Compression:** support plain `.glb`/`.gltf` first; DRACO/KTX2 decoders are a follow-up.
