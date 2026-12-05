# Fog Banks Implementation Plan

> **Status:** Completed / Implemented. The API v1 package, three presets, standalone and
> studio demos, Foggy meadow composition, Fog drift study score, automated
> lifecycle tests and fixed-seed capture are in place. Volumetric lighting and
> scene-depth fog remain deferred as described below.

## Goal

Build a `generator-fog-banks` package for low, soft fog banks that drift through
a landscape and alternate between obscuring and revealing the terrain. The
first release should be useful in the studio, deterministic in scores, and able
to coexist with terrain, wind, grass and the existing skies without changing the
contract or runtime.

## Scope and role

- **Role:** generator
- **Definition id:** `fog-banks`
- **Package:** `@gen-stage/generator-fog-banks`
- **Provides:** nothing
- **Optional requirements:** `field.height` and `field.wind`
- **Fallbacks:** world-space altitude when no height field exists; a straight,
  configurable drift when no wind field exists
- **Rendering:** localized transparent billboard volumes, not scene-wide
  distance fog and not an image effect

The generator is the right role because fog banks are visible objects with a
position, size and seed. A whole-image effect could tint the scene more evenly,
but it cannot place banks over particular terrain or expose a clean per-bank
generator schema. The current effect interface also does not provide scene
depth, which volumetric terrain occlusion would require.

## First-release behavior

Each fog bank is a seeded, camera-facing soft volume. The vertex stage positions
and scales the banks; the fragment shader builds a low, irregular silhouette
from layered noise and a soft elliptical falloff. Alpha blends the bank over
objects behind it while `depthWrite: false` preserves the underlying scene.
Several overlapping banks create a thicker layer without requiring a stateful
simulation.

Motion is a pure function of absolute `ctx.time.t`:

- Seeded anchors provide repeatable starting positions, sizes and phases.
- Drift wraps within the configured horizontal area, avoiding an empty edge.
- A representative `field.wind` sample can steer and accelerate the motion.
- Optional `field.height` samples lift banks to the local ground height.
- No frame-to-frame simulation state is retained, so score seeks and backward
  scrubbing reconstruct the same frame.

The first release deliberately does not attempt physical light scattering,
shadow casting, self-shadowing or volumetric lighting. The fog color is a
uniform tint, as with the rain and firefly generators.

## Parameters

Keep the public schema centered on art direction rather than shader details.

| Parameter | Type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `seed` | seed | `regenerate` | Re-roll positions and bank variation |
| `bankCount` | integer, 1-48 | `regenerate` | Number of generated banks |
| `area` | number, 50-2500 m | `uniform` | Horizontal area covered and wrapped |
| `bankSize` | number, 10-600 m | `uniform` | Typical horizontal bank diameter |
| `bankHeight` | number, 2-200 m | `uniform` | Vertical extent of each soft volume |
| `altitude` | number, -100-1000 m | `uniform` | World height without terrain, or terrain offset with a height field |
| `density` | number, 0-1 | `uniform` | Bank opacity |
| `softness` | number, 0-1 | `uniform` | Edge and internal-noise falloff |
| `driftSpeed` | number, 0-100 m/s | `uniform` | Base closed-form drift speed |
| `driftDirection` | number, 0-360 degrees | `uniform` | Fallback direction when wind is absent |
| `windInfluence` | number, 0-1 | `uniform` | How strongly `field.wind` controls drift |
| `turbulence` | number, 0-1 | `uniform` | Internal shape evolution rate and displacement |
| `color` | color | `uniform` | Fog tint |

Only `seed` and `bankCount` regenerate data. Every visual and motion control
should update shader uniforms or instance data in place. Ranges are provisional
and will be checked against the default camera and existing meadow/desert
compositions before they are frozen.

Presets:

1. **Ground mist** — many low, pale, slow banks for meadow scenes.
2. **Rolling fog** — denser, taller and faster banks with visible motion.
3. **Desert haze** — sparse warm fog riding above dunes, with lower softness.

## Generated data

`generate.ts` returns serializable arrays or typed arrays only:

```ts
interface FogBankDatum {
  x: number;
  z: number;
  scale: number;
  aspect: number;
  phase: number;
  driftScale: number;
  noiseSeed: number;
}
```

`x` and `z` are normalized to `[-0.5, 0.5]`; the current `area` expands them at
render time. Randomness comes only from the resolved seed passed to
`services.random(seed)`. `generate` performs no Three.js work and does not sample
time.

## Render design

Use one instanced quad mesh and a `ShaderMaterial` so bank count has one draw
call. Generated attributes carry per-bank scale and animation values. The vertex
shader billboards each quad to the camera while retaining a flattened world
proportion. The fragment shader applies:

1. an elliptical silhouette;
2. seeded two-dimensional fractal noise;
3. lower-density noise near the upper edge;
4. smooth density/softness controls;
5. a stable alpha threshold and discard for fully transparent pixels.

The instance's position is computed from absolute time. Horizontal motion wraps
at the area boundary. Height is either `altitude` alone or the latest optional
height-field sample plus `altitude`. Wind can provide a global drift vector for
the current score time; changing the wind field changes the current frame
directly rather than integrating velocity.

The initial implementation should keep CPU work to at most one wind sample and
one terrain sample per visible bank per update. If that becomes measurable, the
next optimization is to sample a small regular terrain grid and interpolate,
not to make fog stateful.

### Rendering spike gate

Before completing the package, compare the billboard shader with a small
ray-marched ellipsoid prototype at the intended default bank count. Keep the
billboard approach unless ray marching clearly gives a better depth/terrain
reading without exceeding the 1080p60 performance budget. Do not expand the
contract to support scene depth for this feature.

## Milestones

### 1. Package contract and deterministic generation

Create:

```text
packages/generator-fog-banks/
  package.json
  tsconfig.json
  README.md
  src/
    generate.ts
    index.ts
    index.test.ts
```

Tasks:

- Add the API v1 definition, complete schema and three presets.
- Generate normalized, seeded bank data.
- Prove that raw element seeds do not affect output and resolved seeds do.
- Add the package reference to `tsconfig.build.json`.

Exit: generation tests pass in Node, and all preset values validate.

### 2. Fog renderer and lifecycle

Tasks:

- Build the instanced billboard geometry and fog shader.
- Support optional height and wind fields with explicit fallbacks.
- Implement all uniform updates without recreation.
- Use `ctx.time.t` for deterministic shape and motion.
- Dispose the geometry and material, including repeated runtime reloads.
- Record default-count rendering and regeneration costs.

Exit: a standalone fog composition renders, all controls visibly change the
result, and repeated create/dispose leaks no owned resources.

### 3. Studio and demo integration

Tasks:

- Register `fogBanks` in the studio and add its presets to the shipped preset
  list.
- Add the package dependency to the cube demo.
- Add a **Foggy meadow** studio composition with terrain, sun, sky, grass and
  fog.
- Add a 30-second **Fog drift study** score that changes `density`,
  `driftSpeed` and `windInfluence`.
- Add a standalone browser demo with a density control and a no-fog-field
  fallback scene.
- Add a **Foggy meadow** scene selector and a fixed-seed reference capture.

Likely integration surfaces:

- `examples/studio/package.json`
- `examples/studio/src/main.ts`
- `examples/studio/index.html`
- `examples/studio/src/fog-demo.ts`
- `examples/studio/fog.html`
- `examples/studio/public/fog-composition.json`
- `examples/studio/public/fog-score.json`

Exit: the fog works in the studio, in a standalone host and after save/reopen.

### 4. Visual and behavior verification

Automated tests:

- same parameters and resolved seed produce equal generated data;
- different resolved seeds produce different data;
- schema defaults and all three presets are in range;
- generation uses no browser or Three.js global;
- runtime uniform changes retain the same scene object;
- regeneration replaces and disposes geometry/material once;
- backward score seeks restore density, speed and absolute-time shape;
- missing wind and missing height fields use their documented fallbacks;
- terrain sampling lifts banks above known height values;
- repeated disposal leaves no scene child or owned resource.

Manual/browser checks:

- defaults look intentional over grass and dune terrain;
- all presets remain readable in bright and overcast light;
- banks reveal and obscure a subject as the camera moves;
- no hard rectangular card edge is visible;
- overlapping banks have no obvious sorting or flickering artifact;
- the fog score matches at sampled seeks and across repeated runs;
- 1080p60 remains acceptable at the chosen reference count.

Exit: `npm run verify` passes, the fixed-seed capture is stored, and manual
checks are recorded in the package README.

## Performance target

Start with 16-24 default banks and support at most 48. Establish the actual
budget on the reference machine rather than guessing. The package README must
record:

- frame rate at 1920x1080 and the default bank count;
- frame rate at the maximum bank count;
- fragment/overdraw cost at the intended default camera framing;
- generation time;
- any device-specific transparent-overdraw or derivative issues.

Use instancing and GPU animation. Do not update a vertex buffer for normal
animation.

## Risks and responses

1. **Billboard edges look flat or screen-space.** Use flattened proportions,
   multi-scale noise, asymmetric shapes and overlapping banks. If the spike
   still fails, prefer a bounded ray-marched ellipsoid before adding a contract
   feature.
2. **Transparent sorting flickers where banks overlap.** Keep one instanced
   draw, disable depth writes and design density so overlap remains readable;
   avoid crossing the same volume with large alpha.
3. **Overdraw harms 1080p60.** Lower the default count, tighten UV discard
   bounds, and reduce shader octaves before increasing geometry complexity.
4. **Terrain changes leave banks at stale heights.** Sample the optional
   height field per update at the bank's drifted position, not just at creation.
5. **Wind and speed automation make motion hard to tune.** Preserve a useful
   straight-drift fallback and keep `field.wind` influence bounded at 0-1.
6. **Changing speed jumps the bank position.** Document direct absolute-time
   motion, as the rain generator does. Do not introduce integrated state that
   would break deterministic scrubbing.
7. **Fog is mistaken for a lighting model.** Name the first release "fog
   banks," document the tinted/transparent technique, and defer scattering,
   shadows and illumination.

## Deferred work

- Volumetric self-shadowing and sun scattering
- Directional shadows through or onto fog
- Scene objects receiving a shared height fog
- Fog generated around arbitrary masks or splines
- Wind-varying density and breakup
- Terrain collision against steep surfaces
- Render-order guarantees for extreme transparent-volume intersections

## Done when

Fog banks are **Usable** under the generator definition of done: API v1
compliant, deterministic, disposable, covered by three presets, documented,
registered in the studio, present in a saved/reloadable composition and score,
verified at 1080p, and backed by a fixed-seed reference capture.
