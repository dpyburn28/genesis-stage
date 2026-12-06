# generator-default-man

A rigged human model as a Gen-Stage generator. This is the first "one package per model"
generator: the model ships inside the package and the schema is tailored to it, rather than a
universal asset picker.

## What it makes

A Mixamo humanoid (`default-man.glb`): one skinned mesh with a 67-joint armature, one material
(`Bodymat`) and one near-static clip (`mixamo.com`). The clip is a two-keyframe pose, so the model
is effectively static until the package is re-exported with real animation.

## Roles

- **Generator** (id `default-man`), bare id per the naming rule.
- **Provides:** nothing.
- **Requires:** `field.height` (optional; the model sits on the ground when present).

## Parameters

| Name | Type | Default | Effect | Notes |
| --- | --- | --- | --- | --- |
| `clip` | enum | `mixamo.com` | uniform | Clips present in the shipped model |
| `clipSpeed` | number | 1 | uniform | Playback rate |
| `clipOffset` | number | 0 | uniform | Start offset in seconds |
| `loop` | boolean | true | uniform | Loop or hold at the clip end |
| `height` | number | 100 | uniform | Model height in scene units (native is ~1.79 m) |
| `bodyColor` | color | `#ffffff` | uniform | Tint multiplied over the model's base-color texture |
| `bodyRoughness` | number | 1 | uniform | PBR roughness multiplier (1 preserves the texture) |
| `bodyMetalness` | number | 0 | uniform | PBR metalness |

## How it works

- `generate` is pure and returns the clip/playback selection; it never reads the model bytes, so it
  runs in Node.
- `create` receives the preloaded model through the `assets` argument (`assets.require("model")`),
  clones it with `SkeletonUtils.clone`, builds an `AnimationMixer`, and clones the material so
  instances do not share shading state.
- The source material is authored `alphaMode BLEND` + `doubleSided`, which makes `GLTFLoader`
  disable depth writes and render back faces. Because that shows the torso through the arms and the
  mouth through the head, `create` normalizes the cloned material to opaque, single-sided,
  depth-writing.
- `update` samples the clip at an **absolute** time (`euclideanModulo(t * speed + offset, duration)`)
  instead of integrating frame deltas, so scrubbing and offline/scored rendering stay deterministic.
- `dispose` frees the cloned materials; geometry and textures stay owned by the shared runtime
  asset so multiple elements can reuse one load.

## Asset

`assets/default-man.glb` (~35 MB) is referenced with `new URL("../assets/default-man.glb",
import.meta.url)`, which Vite resolves at build time. The runtime must call `preloadDefinitions`
before loading a composition that uses this generator; the studio preloads each composition on
load and this definition's asset when it is added.

## Limits

- Single active clip. Deterministic crossfades are a later, additive step.
- Plain `.glb`/`.gltf` only; DRACO/KTX2 decoders are a follow-up.
- 50 morph targets are present in the file but not exposed yet.
