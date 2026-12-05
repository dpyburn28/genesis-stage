# Versatile Sky and Atmosphere Implementation Plan

> **Status:** Completed / Implemented. The v1 package, shader, studio integrations,
> standalone study, compositions, score, and automated contract tests are present.
> Fixed-seed browser captures and an initial reference-machine frame sample are
> recorded below; hardware-specific native-project save/reopen validation remains
> outside the automated pass.

### Validation notes

- `npm run verify` passes: 34 test files / 186 tests, boundary lint, type build,
  and Vite production build.
- The standalone demo rendered all four presets. The studio rendered the
  field-backed Dynamic sky composition and exposed the `sky-atmosphere` picker
  and complete panel.
- Fixed captures use composition seed 1701 and are in
  `docs/captures/sky-atmosphere/`: four presets plus early and late Sky study
  score frames.
- Initial 120-frame browser sample at a 1920 × 1080 render buffer on Apple M2
  / 16 GB: 17.6 ms median, 33.9 ms p95, 34.4 ms maximum. This is a display
  animation-interval sample in the integrated browser, not a hardware GPU
  profiler capture; the 16.7 ms target was not met consistently.

## Goal

Create a comprehensive, expressive sky that moves smoothly from day through
twilight to night and can be pushed toward either naturalistic or deliberately
stylized results. The generator must expose its atmosphere, sun, moon, stars,
clouds and animation independently. Presets should be starting points, not
exclusive render modes.

This release is an art-directed atmospheric shader, not a radiometric or
spectral sky simulation. It should communicate believable light and weather
while allowing colors and combinations that are physically impossible.

## Scope and compatibility

- **Definition id:** `sky-atmosphere`
- **Package:** `@gen-stage/generator-sky-atmosphere`
- **Role:** generator
- **Provides:** nothing
- **Optional requirements:** `field.sun` and `field.wind`
- **Rendering:** one full-screen sky dome with one `ShaderMaterial`
- **Fallbacks:** internal sun and cloud directions when fields are absent

Implement this as a new generator instead of changing `sky-temperate` or
`sky-desert`. Existing compositions, presets and scores must remain unchanged.
The new generator can later replace those definitions in compositions, but it
must not silently take over their ids or remove their schemas.

The sky should consume the existing sun field when available, not add another
scene `DirectionalLight` and not import the sun bundle. It provides visual sky
content only; the sun bundle remains responsible for scene lighting. If an
artist uses only this generator, its internal sun controls still provide a
visible day sky. Likewise, stars and the moon are shader content, not scene
objects, lights or astronomical simulation.

## First-release look

The shader combines:

1. a zenith/horizon/ground gradient below and above the horizon;
2. tunable horizon haze, sun glow and a twilight band;
3. a day-to-night blend with dusk and dawn colors;
4. two independently tunable cloud layers;
5. a seeded star field with brightness, size and twinkle controls;
6. a sun disc/glow and a moon disc with optional phase;
7. optional wind-driven cloud motion.

The component controls must remain independent. Disabling clouds must not
remove haze; dimming stars must not alter day colors; a manual nonphysical
palette must work regardless of sun position. No preset may hide a required
parameter or substitute a hard-coded look.

Start with four presets:

1. **Clear day** — blue zenith, soft horizon haze and sparse fine clouds.
2. **Dramatic sunset** — warm horizon, pronounced sun glow and colored clouds.
3. **Clear night** — dense seeded stars, bright moon and minimal haze.
4. **Overcast weather** — low cloud layers, subdued horizon and very little
   direct sun.

Each preset is only a complete set of ordinary schema overrides. A later
**Aurora / fantasy** example may be documented, but is not required for the
first release.

## Timing, fields and determinism

`generate(params, resolvedSeed, services)` returns serializable cloud offsets,
star seeds and moon default values. It uses only
`services.random(resolvedSeed)`. It must not import Three.js, access the DOM or
read a wall clock.

`create` owns the dome, material and uniforms. Cloud motion, star twinkle, and
moon/sun appearance are pure functions of absolute `ctx.time.t`, so forward and
backward score seeks render the same state. Changing speed or cloud direction
at a fixed absolute time may reposition the pattern and is documented as a
deterministic phase jump rather than integrated simulation.

At each update:

- sample `field.sun` at the origin and current time when `sunSource` is `field`;
- otherwise derive the sun direction from the internal `sunAzimuth` and
  `sunElevation`;
- blend the field wind direction into each cloud layer's configured direction
  according to `windInfluence`;
- use field sun color and intensity only for the visible disc/glow, without
  silently changing scene lighting;
- guard zero vectors, NaN and out-of-range fields explicitly.

If the field is absent, select the internal values. If the artist chooses
`manual`, do not depend on a present field. This choice must be explicit and
should not change merely because a sun bundle is added.

`nightBlend` supports both `manual` and `sun` modes. In `sun` mode, map sun
elevation through a smooth configurable twilight range. In `manual` mode the
numeric control is authoritative, allowing noon-at-night and other expressive
combinations. Moon visibility remains independent enough to support daytime
fantasy scenes.

## Rendering strategy

Use the same reverse-depth sky-dome pattern as the existing skies: draw the
sphere at `renderOrder: -1000`, disable culling artifacts, mark it as a stage
background, and write clip depth at the far plane. The generator must not
change the global scene background or renderer settings.

The fragment shader should remain one bounded program:

- spherical direction from the dome vertex;
- atmosphere gradient and horizon functions;
- sun and moon angular-disc functions;
- two fixed cloud fields, each with at most five noise octaves;
- a procedural star grid;
- a fixed maximum number of shader loops; no runtime-generated star count;
- no feedback texture, scene capture, previous frame, postprocessing or
  renderer-specific color path.

Cloud layers use the existing spherical-noise concept, but are separate in
scale, direction, speed, height, coverage, softness, light color and shadow
color. The second layer is a strength-scaled light cost, disabled at low
`enabled`-like opacity rather than rebuilt. `cloudLayer2Strength: 0` keeps the
field in the fixed shader but skips its visible contribution; it is a uniform
control rather than a compile-time branch.

The plan intentionally does not ray-march clouds. A bounded procedural dome
gives predictable performance and avoids scene-depth integration. Clouds,
stars and moon have no physical shadows. The moon phase is a stylized disc
mask, and the star field has no astronomical catalog or geographic observer.

## Parameters

Keep schema parameters flat and prefixed, for example
`atmosphereHazeStrength`, so existing score and variation paths remain valid.
The current score parser supports numeric top-level parameters only; a nested
schema would otherwise require a runtime/file-format change and make
`sky.atmosphere.hazeStrength` ambiguous. Add readable `label` metadata in the
panel, but do not add schema groups in this generator's first release.

All ranges below are provisional:

### Seed and time

| Parameter | Type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `seed` | seed | `regenerate` | Seed cloud offsets and procedural stars |
| `timeScale` | number, 0-4 | `uniform` | Cloud and twinkle clock multiplier |
| `nightMode` | enum: manual, sun | `uniform` | Select manual night blend or sun-derived night |
| `nightBlend` | number, 0-1 | `uniform` | Manual day/night blend |
| `twilightUpper` | number, -10-45 degrees | `uniform` | Elevation at which day is fully lit in sun mode |
| `twilightLower` | number, -30-10 degrees | `uniform` | Elevation at which night is complete in sun mode |

Validate that lower elevation is less than upper elevation. If an artist
crosses them, clamp and swap the effective values with a visible, documented
panel constraint rather than dividing by zero or producing inverted blending.

### Atmosphere

| Parameter | Type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `zenithDayColor` | color | `uniform` | Day sky at the zenith |
| `horizonDayColor` | color | `uniform` | Day sky at the horizon |
| `groundDayColor` | color | `uniform` | Sky below the horizon |
| `zenithNightColor` | color | `uniform` | Night zenith |
| `horizonNightColor` | color | `uniform` | Night horizon |
| `gradientPower` | number, 0.25-5 | `uniform` | Shape of the vertical gradient |
| `horizonOffset` | number, -0.5-0.5 | `uniform` | Shift visual horizon |
| `hazeColor` | color | `uniform` | Horizon haze tint |
| `hazeStrength` | number, 0-2 | `uniform` | Strength of sun-facing haze |
| `hazeHeight` | number, 0.02-1 | `uniform` | Vertical haze falloff |
| `twilightColor` | color | `uniform` | Dawn/dusk band tint |
| `twilightStrength` | number, 0-2 | `uniform` | Twilight band intensity |

### Sun

| Parameter | Type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `sunSource` | enum: internal, field | `uniform` | Select fallback or shared sun direction |
| `sunAzimuth` | number, -180-180 degrees | `uniform` | Internal sun direction |
| `sunElevation` | number, -90-90 degrees | `uniform` | Internal day/night position |
| `sunColor` | color | `uniform` | Internal/fallback disc color |
| `sunIntensity` | number, 0-5 | `uniform` | Disc and bloom intensity |
| `sunSize` | number, 0.002-0.1 radians | `uniform` | Angular disc radius |
| `sunBloom` | number, 0-2 | `uniform` | Glow falloff |
| `sunHorizonTint` | color | `uniform` | Extra warm horizon influence |

When `sunSource: field` and the field is absent, use the internal fallback
values and retain `uSunFromField = false` for tests. With a field present,
document whether `sunColor` and `sunIntensity` override or multiply the field:
the plan chooses multiplication for color and intensity, so artists can warm,
dim or amplify the shared sun without losing composition-level control.

### Moon

| Parameter | Type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `moonVisible` | boolean | `uniform` | Show or hide the moon |
| `moonDirection` | enum: opposite-sun, manual | `uniform` | Derive from sun or use fixed position |
| `moonAzimuth` | number, -180-180 degrees | `uniform` | Manual moon direction |
| `moonElevation` | number, -90-90 degrees | `uniform` | Manual moon height |
| `moonColor` | color | `uniform` | Moon tint |
| `moonBrightness` | number, 0-3 | `uniform` | Moon intensity |
| `moonSize` | number, 0.002-0.12 radians | `uniform` | Angular radius |
| `moonPhase` | number, 0-1 | `uniform` | New (0) to full (1) stylized mask |

### Stars

| Parameter | Type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `starDensity` | number, 10-100 | `uniform` | Spherical procedural grid density |
| `starBrightness` | number, 0-4 | `uniform` | Star luminance |
| `starSize` | number, 0.05-3 | `uniform` | Relative point size |
| `starColor` | color | `uniform` | Cool/warm star tint |
| `starTwinkle` | number, 0-1 | `uniform` | Amount of deterministic flicker |
| `starTwinkleSpeed` | number, 0-5 | `uniform` | Twinkle rate |
| `starHorizonFade` | number, 0-0.5 | `uniform` | Suppress stars near horizon |

### Clouds

The following controls are duplicated as layer-one and layer-two prefixes:

| Parameter | Type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `cloud1Strength` / `cloud2Strength` | number, 0-1 | `uniform` | Visible layer strength |
| `cloud1Scale` / `cloud2Scale` | number, 0.1-8 | `uniform` | Pattern scale |
| `cloud1Coverage` / `cloud2Coverage` | number, 0-1 | `uniform` | Clear-to-overcast threshold |
| `cloud1Softness` / `cloud2Softness` | number, 0.01-1 | `uniform` | Edge falloff |
| `cloud1Height` / `cloud2Height` | number, -1-1 | `uniform` | Lowest visible sky band |
| `cloud1Speed` / `cloud2Speed` | number, 0-1 | `uniform` | Absolute-time drift |
| `cloud1Direction` / `cloud2Direction` | number, 0-360 degrees | `uniform` | Motion fallback |
| `windInfluence` | number, 0-1 | `uniform` | Blend both layer directions toward wind |
| `cloud1Color` / `cloud2Color` | color | `uniform` | Lit cloud tint |
| `cloud1ShadowColor` / `cloud2ShadowColor` | color | `uniform` | Unlit cloud tint |

All color controls update in place. Scores can automate numeric and enum-like
behavior only through numeric controls (for example `nightBlend`, cloud strength
and speed). The current score system does not automate color; the plan does not
claim otherwise. Structural seed regeneration only changes serialized offsets.
No visual control should rebuild the sky during normal live tuning.

## Milestones

### 1. Pure data and package contract

Create:

```text
packages/generator-sky-atmosphere/
  package.json
  tsconfig.json
  README.md
  src/
    generate.ts
    shaders.ts
    index.ts
    index.test.ts
```

- Define the flat API v1 schema and four presets.
- Generate cloud and star seed values deterministically.
- Add package references to `tsconfig.build.json`, boundary lint and the demo.
- Test defaults/presets against ranges, resolved seed behavior, and fieldless
  generation.

**Exit:** no Three.js in `generate.ts`; same resolved seeds produce equal data,
and all presets validate.

### 2. Shader and resource lifecycle

- Build the one-dome, far-depth renderer and atmosphere/day/night shader.
- Add internal sun, optional field sun, a deterministic moon and stars.
- Add the two independent cloud fields and optional wind sampling.
- Update every visual parameter with uniforms, including field fallback changes.
- Dispose material and geometry exactly once across rebuild, scene removal and
  repeated runtime load.
- Add explicit finite-value guards and safe clamping for sky direction and
  twilight ranges.

**Exit:** the generator renders with and without sun/wind, all controls are
visibly or measurably connected, and uniform edits retain the same mesh.

### 3. Studio and demos

- Register `skyAtmosphere` and its four presets.
- Add a standalone `sky.html` with preset selection and focused time-of-day
  control; explicitly label that it does not provide a scene light.
- Add a **Dynamic sky** composition with sun, temperate scenery and atmosphere.
- Add a **Sky study** score animating `sunElevation`, `nightBlend` (manual
  mode), cloud strengths, haze and wind influence over 60 seconds. Keep the
  base in manual mode unless the score intentionally demonstrates sun mode.
- Add a night-only composition to inspect stars and the moon without daylight
  obscuring them.
- Add fixed-seed captures for the four presets and an early/late score frame.
- Add a studio picker entry and a shared field fallback smoke scene.

Expected integrations are `examples/studio/src/main.ts`, `package.json`,
`vite.config.ts`, `index.html`, a demo host, composition/score JSON, and the
workspace build/lint lists.

**Exit:** all presets, score scrubbing, standalone fallback and studio
composition work after reload without console or shader errors.

### 4. Verification

Automated checks:

- resolved seed changes cloud/star data but raw `params.seed` does not override
  a resolved seed;
- absent, zero and non-finite optional field values take the documented path;
- internal and field sun directions produce expected disc and lighting
  uniforms;
- sun-mode twilight is monotonic and finite at both boundaries and below the
  horizon;
- manual night mode ignores sun elevation but not sun disc position;
- stars disappear in day mode only through the same exposure rule used by
  color blending, and clouds reduce their visible contribution;
- each numeric and color uniform update retains mesh identity;
- seed changes rebuild; geometry/material disposal is verified;
- seek A-B-A reproduces time, phase, sun position and cloud controls;
- extreme parameter values produce finite shader inputs, and every preset
  validates.

Manual/browser checks:

- inspect all presets at horizon, zenith, and behind-the-camera views;
- verify no sky seam, star density discontinuity or equatorial pole artifact;
- verify the moon remains readable through a complete `moonPhase` range;
- check cloud layers independently and ensure layer two being zero has no
  visible pattern;
- compare field and internal sun directions at matching values;
- add/remove sun and wind providers without stale color, direction or speed;
- add the sky to terrain, water, fog and rock scenes, confirming the sky stays
  behind all geometry and the far-plane depth convention is stable;
- load and scrub the score backward, then repeat fixed-seed captures;
- verify all controls in the panel, preset round trip and saved composition
  reload; do not claim native project save/reopen until tested.
- Measure at 1920 x 1080 with both cloud layers on at maximum visual cost:
  frame intervals, shader compile time, generation time and overdraw/triangle
  cost. Record hardware and sample length. Target 16.7 ms on the reference
  machine; reduce octave count, dome segments or procedural star neighborhood
  before adding another draw call.

## Risks and responses

1. **The schema becomes an unmanageable wall.** Use consistent prefixed names
   and panel labels; keep four complete presets. Do not add unrelated weather,
   cloud types or atmospheric physics during implementation.
2. **Sun duplication causes disagreement.** Keep field-vs-internal selection
   explicit, document disc/light ownership, and test matching internal/field
   direction rather than assuming the two packages are interchangeable.
3. **Night blending looks like a flat crossfade.** Blend distinct day, twilight
   and night components through sun-dependent terms, and keep stars/moon/cloud
   light visibility independently controllable.
4. **Procedural stars flicker or alias at poles.** Test spherical coordinates at
   seams/poles, bound point size by smooth angular falloff, and use the same
   seeded cell pattern for every aspect ratio.
5. **Two cloud layers are too expensive.** Fixed octaves and loop bounds make
   the cost measurable; disable visible contribution at strength zero and
   lower defaults or resolution before adding a cloud quality mode.
6. **Scores cannot address grouped controls.** Use a flat top-level schema for
   first release. Reconsider grouped/nested score targets only as a separate
   runtime and file-format feature with migration tests.
7. **A sky shader is mistaken for scene lighting.** The README and standalone
   host must state that the sky generator adds no light; use the existing sun
   bundle to light terrain and water.
8. **Physical claims exceed the visual model.** Describe the generator as
   art-directed atmosphere, not scattering spectroscopy, astronomy, volumetric
   clouds or weather simulation.

## Deferred work

- Spectral Rayleigh/Mie scattering and physically based aerial perspective
- Volumetric ray-marched clouds, precipitation, lightning and cloud shadows
- True astronomical catalogs, latitude/longitude, calendar and timezone
- Milky Way, constellations, nebulae, planets and eclipses
- Multiple moons or sun systems
- Aurora, rainbow and atmospheric optics beyond presets
- Geographic weather, forecast data and stateful storm simulation
- Environment-map/reflection feed to other generators
- GPU sky cubemap baking or scene-reflection capture
- Terrain/scene haze that affects foreground objects

## Done when

The generator is API v1 compliant, deterministic and disposable; four presets
render clearly distinct looks; sun, moon, stars, atmosphere and two cloud
layers are independently tuneable; optional fields have explicit fallbacks;
the score seeks identically backward and forward; and the standalone demo,
studio composition, package README, captures and reference performance are
complete. The known nonphysical, non-volumetric limitations are documented
without claiming a full atmospheric solver.
