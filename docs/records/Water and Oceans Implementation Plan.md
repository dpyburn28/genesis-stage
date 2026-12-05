# Water and Oceans Implementation Plan

> **Status:** Completed / Implemented, including the three presets, optional fields, standalone
> and studio demos, score and captures. The following is the original plan; see
> the [package README](../../packages/generator-water-ocean/README.md) for actual
> behavior and limits. A short 1080p browser smoke measurement is recorded in
> the README; sustained performance and native project save/reopen have not yet
> been verified.
>
> **Update:** the surface has since been overhauled into a seeded Gerstner wave
> spectrum with a `field.waterHeight` bundle member, richer depth shading and a
> procedural sky reflection. See the
> [Water and Ocean Overhaul Plan](../planning/Water%20and%20Ocean%20Overhaul%20Plan.md).

## Goal

Create a seeded, animated water surface that can read as a calm sea, a coastal
shallows or a rough ocean, and can also be styled beyond realism. It should be
useful on its own and alongside the existing terrain, wind, sun and skies.
Artists should be able to tune and animate its appearance in the studio.

## Scope and role

- **Role:** generator
- **Definition id:** `water-ocean`
- **Package:** `@gen-stage/generator-water-ocean`
- **Provides:** nothing in the first release
- **Optional requirements:** `field.wind`, `field.sun`, `field.height`
- **Rendering:** one finite, subdivided, opaque water surface and a shader
- **Fallbacks:** configured wave direction without wind, a neutral directional
  highlight without sun, and deep open water without terrain

The generator owns a visible surface and does not need a new runtime role or
contract change. It does not expose a water-height field: other objects will not
float or respond to the waves in this release. The water plane sits at a
world-space `waterLevel`; it does not follow terrain height.

## First-release look

Use several seeded, directional waves for a moving silhouette and smaller
shader detail for surface ripples. Add adjustable crest foam, shallow-water
color and a soft shoreline foam band where an optional terrain height sampler
indicates that water is close to the ground. Terrain above the water surface
occludes it normally. The water should look intentional from both a low coastal
view and an elevated view, not just as a flat colored plane.

Surface color, shallow color, foam and a stylized sky/horizon tint should be
independently adjustable. A sun-dependent highlight and view-angle tint suggest
reflection, but do **not** represent reflected scene objects or a sampled sky.
Shallow color is a depth-based approximation, not transparency or refraction.
These limits must be visible in the package documentation and demo labels.

Presets, with independently editable parameters:

1. **Calm sea** — long, low swells, subdued ripples and little foam.
2. **Coastal shallows** — brighter shallows and a restrained shoreline band.
3. **Stormy ocean** — larger, faster waves, darker water and stronger crest foam.

## Determinism and shared fields

`generate(params, resolvedSeed, services)` returns plain seeded wave phases and
direction offsets; it uses `services.random(resolvedSeed)`, not `params.seed`,
Three.js, the DOM or a clock. `create` owns the mesh, material and any height
texture. Wave displacement, ripples and foam are functions of absolute
`ctx.time.t`, so a repeated score time with the same resolved parameters and
fields reproduces the same frame.

- **Wind:** sample a representative horizontal vector at the water surface and
  current time, then blend its direction with the configured direction using
  `windInfluence`. A missing or near-zero vector uses the configured direction;
  it must never produce a NaN. Wave speed remains an explicit control.
- **Sun:** read the current `field.sun` direction, color and intensity for the
  highlight. With no sun, use a documented neutral light direction and tint.
  Do not add a scene light or import the sun bundle.
- **Terrain:** use `field.height.sample(x, 0, z, t)` to estimate depth as
  `waterLevel + waveHeight - terrainHeight`. Only positive, shallow depth
  contributes shoreline foam; no height field means no shoreline band and the
  deep-water color. This is a heightfield approximation, not collision detection.

Changes to speed, direction or a time-varying wind sample can change wave phase
at a fixed absolute time and cause a visible jump. Document this tradeoff rather
than integrating state that breaks deterministic backward seeks.

## Rendering and terrain interaction

- Create a bounded square mesh with a fixed, moderate subdivision count. Apply
  vertical multi-wave displacement in the vertex shader and compute consistent
  normals for view-angle color and highlights. Keep shorter ripple detail in
  the fragment shader instead of trying to represent it in the mesh.
- Constrain the effective geometric wavelength relative to grid spacing, and
  bound the combined displacement so extreme control values stay finite and
  do not create an obviously aliased surface. Expose and document any effective
  clamp; verify it at both the smallest and largest surface sizes.
- For terrain interaction, maintain a modest reusable height grid covering the
  water footprint and upload it as a texture for interpolated shallow-color and
  foam calculations. Start at 65 x 65 samples; choose the final resolution after
  the visual and performance checks. Reuse its storage and texture.
- Do not assume a height field is static or supplies a revision: sample the
  current field and time when needed. When no reliable revision/time-invariance
  signal is available, refresh the bounded grid on updates so terrain changes
  and seeks are reflected. A verified revision can enable a future optimization.
  Remove or replace the grid when the field disappears or is replaced.
- The existing dune sampler returns zero outside its footprint and does not
  expose bounds. Do not interpret that zero as a reliable shoreline boundary.
  Frame the coastal demo within the terrain footprint, document the limitation,
  and test provider removal and changes; do not import terrain internals.
- Use an opaque, depth-tested surface to avoid transparent sorting and extra
  scene capture passes. It will cover submerged geometry rather than showing it
  through the water. Geometry outside the finite surface has no water.
- Update time, visual controls and current optional field samples in place.
  A structural resolution change rebuilds the element, including generation
  and owned resources under the current runtime; dispose geometry, material and
  height texture on replacement and removal.

The existing sky generators do not provide a general sky-reflection texture.
Use an art-directed tint and sun highlight rather than coupling water to a
particular sky implementation. Verify that the result works without Three.js
scene lights as well as with the existing sun bundle.

## Proposed controls

Use the existing schema and cost tags. Exact defaults and ranges should be
validated against the demo camera and extreme settings before implementation
is considered complete.

| Parameter | Provisional type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `seed` | seed | `regenerate` | Reroll wave phases and variation |
| `size` | number, 200-3000 | `uniform` | Square surface width in world units |
| `resolution` | integer, 32-256 | `rebuild` | Mesh subdivisions; not a continuous score control |
| `waterLevel` | number, -100 to 1000 | `uniform` | World-space mean water height |
| `waveHeight` | number, 0-30 | `uniform` | Large-wave amplitude |
| `waveLength` | number, 20-400 | `uniform` | Large-wave scale, subject to mesh spacing |
| `waveSpeed` | number, 0-30 | `uniform` | Closed-form wave motion rate |
| `waveDirection` | number, 0-360 degrees | `uniform` | Wave direction and wind fallback |
| `windInfluence` | number, 0-1 | `uniform` | Blend toward shared wind direction |
| `rippleStrength` | number, 0-1 | `uniform` | Fine surface detail |
| `foamStrength` | number, 0-1 | `uniform` | Crest foam intensity |
| `shoreFoam` | number, 0-1 | `uniform` | Foam near shallow terrain |
| `shoreWidth` | number, 1-50 | `uniform` | Approximate shallow-depth band in world units |
| `waterColor` | color | `uniform` | Deep-water tint |
| `shallowColor` | color | `uniform` | Shallow-water tint |
| `foamColor` | color | `uniform` | Foam tint |
| `reflectionColor` | color | `uniform` | Art-directed view-angle tint, not a scene reflection |
| `reflectionStrength` | number, 0-1 | `uniform` | View-angle tint and highlight strength |

`size` rescales the mesh in place and updates its height-grid sampling bounds;
it must not silently change the mesh subdivision count. `resolution` should be
non-automatable and rebuild the element only when explicitly edited. Color controls
update live, but current score tracks accept numeric targets only; do not claim
that colors can be animated by scores without a separate runtime change.

## Milestones

### 1. Contract and deterministic waves

- Create the package, API v1 definition, schema and three presets.
- Generate serializable seeded wave parameters in a Three.js-free module.
- Add package references to the workspace, build graph and boundary checks.
- Test seed resolution, schema/preset validity and finite wave data.

**Exit:** generation is repeatable in Node and no optional field is required.

### 2. Surface and fields

- Implement the mesh, vertical waves, normals, ripple detail, crest foam,
  colors and approximate lighting.
- Add wind and sun sampling with explicit missing/zero-vector fallbacks.
- Add the bounded terrain-height grid, shallow tint and shoreline foam.
- Implement in-place updates, deterministic absolute-time rendering, structural
  rebuilds and complete disposal.

**Exit:** every control has a visible or documented effect, terrain changes are
reflected, and the standalone surface works without fields.

### 3. Studio, demos and documentation

- Register the generator and presets in the studio and its workspace dependency.
- Add a standalone `water.html` host with a preset selector and no-field path.
- Add a **Coastal water** composition with terrain, sun, wind, sky and water;
  explicitly choose a water level and camera that reveal a shoreline.
- Add a **Water study** score animating numeric wave height, speed and foam.
- Add scene/score selector entries, a package README and fixed-seed captures of
  at least the coast and stormy ocean.

Expected integration includes `examples/studio/src/main.ts`, `index.html`,
`vite.config.ts`, `package.json`, new demo and composition files, and
`tsconfig.build.json` plus `scripts/check-boundaries.mjs`.

**Exit:** standalone and studio scenes work, and a saved composition and score
can be reopened with the same result.

### 4. Verification and quality gate

Automated checks:

- Same resolved seed and parameters reproduce generated wave data; different
  seeds vary it. Validate all defaults and presets against the schema.
- Missing wind, zero wind, missing sun and missing terrain use their documented
  fallbacks; changing or removing a provider updates the result.
- Known terrain samples produce the expected shallow/shore classification;
  terrain edits and a time-varying test field refresh the height grid.
- Uniform edits retain resources; resolution edits rebuild and dispose old
  resources; repeated create/dispose leaves no owned geometry, material or
  texture. Check finite outputs at zero and maximum control values.
- A score seek to time A, then B, then A restores the same resolved numeric
  controls, sampled field values and wave state; exercise offline rendering.

Browser and manual checks:

- Inspect all three presets at low and high camera angles. Waves, ripples,
  sun highlight and foam must be visibly distinct, with no obvious grid
  aliasing, cracks, NaNs, hard height-grid seams or land covered above water.
- Confirm shoreline and shallows are visible on the chosen terrain and vanish
  appropriately without it; check the finite surface edge and terrain footprint.
- Verify live tuning, a composition save/reopen, preset round trip and score
  scrubbing; compare repeated fixed-seed captures.
- Measure 1920 x 1080 frame time and regeneration time on the reference machine
  for default and maximum mesh resolution, with and without terrain sampling.
  Record hardware, sample counts and results. Target 60 fps (16.7 ms total
  frame time); if missed, reduce default mesh/grid cost and remeasure rather
  than claim the target was achieved.
- Run `npm run verify` and record measured limitations in the README.

## Risks and deferred work

- A coarse height grid can miss narrow shorelines; test against the actual
  terrain and document approximation. Per-frame CPU sampling may be costly;
  measure it, and optimize only without making terrain changes or seeks stale.
- An opaque surface cannot reveal underwater objects; apparent depth and
  reflection are deliberately stylized approximations.
- Finite mesh edges and limited tessellation constrain closeups and horizon
  shots; use an appropriate demo framing and document the effective wavelength.
- Deferred: true planar or screen-space reflections, transparent refraction,
  physically based underwater lighting, breaking surf, shore collision, wakes,
  buoyancy, fluid simulation, infinite oceans and a shared water-height field.

## Done when

The generator meets the project definition of done, the three distinct presets
work standalone and in the studio, field fallbacks and deterministic seeks are
tested, the coastal scene visibly shows water and shoreline, resources are
disposed, limits are documented, and performance and captures are recorded.
