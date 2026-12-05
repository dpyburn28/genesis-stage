# Foundational Role Packages Plan

> **Status:** Completed / Implemented.

This plan covers adding concrete foundational packages across the role types that now have full contract, runtime, and studio support: **Lighting Rigs**, **Modulators**, **Shading Layers**, **Fields**, and **Effects**.

## 1. Lighting Rigs (`rigKind: "lighting"`)

Lighting rigs run concurrently with any camera rig (`rigKind: "camera"`) and continue updating even when the camera rig is paused.

- **`packages/rig-three-point` (`rig.three-point`)**
  - **Lights**: Key (`DirectionalLight` with optional shadow casting), Fill (`DirectionalLight`), and Rim (`DirectionalLight`).
  - **Parameters**: Key/Fill/Rim color, intensity, azimuth/elevation angles, target (`targetX/Y/Z`), and shadow toggle.
  - **Lifecycle**: Adds a `THREE.Group` to `ctx.scene` (if `ctx.scene` / `renderer` is available—note: `Context` provides `renderer`, `camera`, `time`, `fields`, `random`, `resources`; let's check how `sun` accesses `scene` or if `rig` receives `scene` or attaches to `camera`—let's check `packages/bundle-sun/src/index.ts`!).
- **`packages/rig-ambient-hemi` (`rig.ambient-hemi`)**
  - **Lights**: `HemisphereLight` (sky/ground color, intensity) + `AmbientLight` (color, intensity).
  - **Parameters**: `skyColor`, `groundColor`, `hemiIntensity`, `ambientColor`, `ambientIntensity`.

## 2. Modulator Packages (`role: "modulator"`)

Discovered automatically by the Studio Modulators panel (`#bindings-panel`) and usable in both live `runtime.update()` and `ScoreEvaluator`.

- **`packages/modulator-noise` (`mod.noise`)**
  - Deterministic seeded 1D/3D gradient/value noise over `time.t`, returning normalized `[0, 1]` scalar or `[x, y, z]` vector values.
  - Parameters: `rate`, `octaves`, `seed`, `vectorOutput` (or separate scalar/vector modes).
- **`packages/modulator-envelope` (`mod.envelope`)**
  - Deterministic repeating pulse / AD(SR) envelope or stepped wave (`sine`, `triangle`, `saw`, `square`, `pulse`) synced to `time.t`.
  - Parameters: `shape`, `rate`, `phase`, `duty` (pulse width), `smoothing`.

## 3. Shading Layer Packages (`role: "shadingLayer"`)

Attachable to any mesh-bearing element in the Studio layer UI and usable across `vertex`, `baseColor`, `normal`, `emissive`, and `output` hooks.

- **`packages/layer-snow` (`layer.snow`)** — `hook: "baseColor"`, `blend: "mix"` / `"replace"`
  - Blends snow/frost color based on world-space surface height and slope (`minHeight`, `falloff`, `color`, `strength`).
- **`packages/layer-emissive-pulse` (`layer.emissive-pulse`)** — `hook: "emissive"`, `blend: "add"`
  - Adds a time-varying emissive glow (`color`, `intensity`, `speed`, `phase`).
- **`packages/layer-color-tint` (`layer.color-tint`)** — `hook: "output"`, `blend: "multiply"` / `"mix"`
  - Applies per-element final output tint/brightness adjustment without altering the underlying generator.

## 4. Field Packages (`role: "field"`)

Inspectable via the parameterized `FieldVisualizer` and consumable by generators/simulations via `ctx.fields.get(capability)`.

- **`packages/field-turbulence` (`field.turbulence`)**
  - Provides `field.turbulence`: 3D curl/simplex-like vector turbulence field (`scale`, `strength`, `speed`, `octaves`, `seed`) with both CPU `sample(x, y, z, t)` and GLSL `shader` chunk.
- **`packages/field-density` (`field.density`)**
  - Provides `field.density`: 3D spatial falloff/noise scalar field (`shape`: `radial | noise | bands`, `radius`, `falloff`, `scale`, `seed`) for scatterers and particle placement.

## 5. Post-Processing Effect Packages (`role: "effect"`)

Ordered in the runtime `EffectStack` and deterministic (`deterministic: true`) for offline score export.

- **`packages/effect-color-grade` (`effect.color-grade`)**
  - Single-pass deterministic color grading: `exposure`, `contrast`, `saturation`, `temperature`, and `vignette`.
- **`packages/effect-bloom` (`effect.bloom`)**
  - Deterministic threshold + soft-glow post pass (`threshold`, `intensity`, `radius`).

## Verification Standard
Each package must:
1. Pass `npm run lint:boundaries` (no `Date.now`, `performance.now`, `Math.random`, or forbidden cross-package imports).
2. Include unit tests (`vitest`) covering schema defaults, parameter validation, determinism, and disposal.
3. Pass `npm run build` (`tsc -b` + `vite build`).
