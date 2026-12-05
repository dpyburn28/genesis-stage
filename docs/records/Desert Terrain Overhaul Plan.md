# Desert Terrain Overhaul Plan

> **Status:** Completed / Implemented.

An overhaul of the `terrain` bundle (`packages/bundle-terrain`: `field.height` +
`terrain`) that turns its current periodic-profile-plus-value-noise generator
into a high-fidelity desert terrain tool. The element is functional today but
its default state hardly reads as a desert and reaching a natural look requires
a lot of fiddling. This plan replaces the algorithmic generation, re-scopes the
parameter surface, and re-keys the surface shading to the sun.

## Goals and acceptance criteria

1. The default state reads as a real desert immediately — crisp slip faces at
   the angle of repose, meandering/merging crests, natural wavelength variation,
   no flat-lattice or grid artifacts.
2. A morphology selector produces recognizable transverse, barchan, linear
   (seif) and star dunes from one layered algorithm.
3. Fewer, art-directed parameters; low-level noise knobs become derived or
   advanced-only.
4. Slip-face shading keys off the sun, not wind, with slope/height-dependent
   sand color variation.
5. Fully deterministic and pure: no `Math.random`, no clock,
   `services.random(seed)`, and the `field.height` contract unchanged for its
   consumers.
6. Existing presets and the `desert-reference` composition still load and look
   good.

## Current state

`generateDuneHeightmap` (in `packages/bundle-terrain/src/index.ts`) builds each
heightmap cell from a single periodic, asymmetric cross-section
(`terrainProfile(phase)` with `phase = (along + wander) * (1 / duneSpacing) % 1`),
plus a stoss-gated "compound" secondary dune, a value-noise fBm (`fbm2`) that
offsets the phase to meander crests, and another value-noise fBm envelope that
amplitude-modulates everything before an `interduneFrac`/`envelopeContrast`
remap carves a flat floor.

Concrete defects:

- **Rigid periodicity.** `along % 1` fixes one wavelength regardless of
  anything; `wander` only nudges the phase, it does not break the lattice.
- **Weak noise.** `fbm2` is value noise (not gradient/Simplex) with hardcoded
  octaves and rotation, producing blocky, grid-aligned artifacts; seeding is the
  `(seed - 1) * 12.9898` hack rather than `services.random(seed)`.
- **Brittle remap.** The `envelopeContrast` + `interduneFrac` combination
  produces large flat basins and full-amplitude patches — the main reason the
  default needs so much tuning.
- **No physics.** There is no angle-of-repose constraint, so slip faces are not
  the crisp surfaces that visually define a desert.
- **One morphology.** A single hardcoded asymmetric profile; no barchan,
  transverse, linear or star distinction.
- **Duplicated work.** The generator and the field each derive heights
  independently, and the field's bilinear heightmap caps fidelity for the sand
  simulation.
- **Lighting is off-target.** Slip-face shading keys off wind direction rather
  than sun direction, with a bare `MeshPhongMaterial` + emissive hack and no
  slope/height color variation.

## Target algorithm (pure `generate`)

Replace the periodic-profile-plus-value-noise approach with a layered,
domain-warped, wind-anisotropic elevation field, followed by an avalanche pass.

```ts
generateTerrainHeights(params, windDirDeg, seed): Float32Array // res × res, world units
heightAt(along, cross, params, seed): number                    // closed-form core (unit height)
```

Layers, in order:

1. **Wind-aligned coordinates.** `along`/`cross` projection, kept from today.
2. **Seeded gradient noise.** A new Simplex/Perlin 2D with a permutation table
   filled by `services.random(seed)`, replacing `fbm2`/`noise2`. Provide
   `fbm(x, z, octaves, lacunarity, gain)` and `ridged(x, z, …)`.
3. **Domain warping.** Two fBm values warp `along`/`cross` before the ridge
   field, so crests meander, merge and bifurcate. Controlled by `crestMeander`.
4. **Anisotropic ridged bedforms.** Ridged multifractal sampled with high
   frequency along wind (`/ duneSpacing`) and low frequency across wind
   (`/ (duneSpacing × anisotropy)`), sharpened by `crestSharpness`. `anisotropy`
   and warp curvature derive from `morphology` and are tuned by
   `crestLinearity`.
5. **Multi-scale detail.** A low-frequency mega-dune undulation plus a
   high-frequency `roughness` layer (absorbing the roles of the old
   `envelopeScale`/`compoundAmp`).
6. **Lee-face asymmetry.** Directional sharpen of the downwind side via the
   along-wind gradient (`h += leeAmt · smoothstep(0, θ, −∂h/∂along)`), with
   `stossLength` retained as the asymmetry bias.
7. **Angle-of-repose (avalanche) pass.** A few deterministic
   thermal-relaxation iterations on the grid: where slope exceeds
   `tan(steepness°)`, transport sediment downhill. Produces crisp, flat-floored
   slip faces and replaces the `interduneFrac`/`envelopeContrast` remap.
8. **Clean remap.** A monotonic height curve plus an explicit floor, scaled to
   `duneHeight`.

## Field ↔ generator unification

- `field.height` owns the single heightmap (now including the avalanche pass)
  and keeps its bilinear `sample(x, 0, z, t)` — the contract is unchanged for
  the eight consuming packages.
- `terrain.generate()` returns only `{ params, windDirection }`.
  `terrain.create()` reads `ctx.fields.get("field.height")` (the bundle's own
  member, already created) to fill the mesh, with a direct-compute fallback when
  registered bare. This removes the current double-generation and guarantees the
  mesh and field agree exactly.
- Keep the field's `shader` chunk as-is (a dormant stub); no consumer uses it.

## Schema redesign

**Keep (unchanged name and meaning):** `seed`, `terrainSize`, `meshResolution`,
`heightmapResolution`, `duneHeight`, `duneSpacing`, `stossLength`,
`crestSharpness`, `color`, `rippleFreq`, `rippleStrength`, `rippleSpeed`,
`grainScale`, `grainStrength`, `ambientStrength`, `specularPower`,
`specularStrength`, `windField`.

**Add:**

| Param | Type | Default | Effect | Purpose |
| --- | --- | --- | --- | --- |
| `morphology` | enum | `transverse` | regenerate | `transverse` / `barchan` / `linear` / `star` → anisotropy + curvature + spacing variability |
| `steepness` | number | `33` (deg, 20–40) | regenerate | angle of repose → avalanche pass |
| `crestMeander` | number | `0.35` | regenerate | domain-warp strength (replaces `crestWander` + `crestWanderScale`) |
| `crestLinearity` | number | `0.6` | regenerate | anisotropy (crest length across wind) |
| `roughness` | number | `0.2` | regenerate | small-scale undulation amplitude |
| `crestTint` | color | lighter sand | uniform | crest highlight tint |
| `slipFaceTint` | color | darker sand | uniform | slip-face shadow tint |

**Remap:** `crestWander` → `crestMeander`; `interduneFrac` → folded into
`steepness`/floor.

**Drop (migrate away):** `crestWanderScale`, `envelopeScale`,
`envelopeContrast`, `compoundAmp`, `compoundRatio`.

**Grouping:** `Shape` (morphology, height, spacing, steepness, sharpness, stoss,
meander, linearity, roughness), `Surface` (ripples, grain), `Material` (color,
tints, lighting), `Resolution`, `Wind`.

**Presets:** re-tune `rolling-dunes`, `sharp-ridges`, `gentle-dunes` to the new
algorithm; add `barchan`, `linear-seif` and `star` presets.

## Shading overhaul (`create`)

- **Sun-keyed slope shading:** read `field.sun` direction (optional; fall back to
  the current emissive look). Slip-face shadowing uses `dot(normal, sunDir)`,
  not wind.
- **Height/slope color:** blend `color` → `crestTint` on crests and `color` →
  `slipFaceTint` on steep lee faces, with subtle interdune darkening. Replace the
  wind-keyed `terrainSlipFace` block.
- **Keep** wind ripples (correctly wind-keyed) and grain as uniform-driven
  shading.
- Keep `MeshPhongMaterial` + `onBeforeCompile` (works with the scene's
  lights/emissive), or move to a custom `ShaderMaterial` if sun lighting proves
  cleaner — decided at implementation.

## Migration and compatibility

The contract's `migrations.ts` is file-format-only (composition/preset/take
versions); there is no per-parameter hook. So:

- Keep every externally-referenced name. The three presets use only
  `duneHeight`/`duneSpacing`/`stossLength`/`crestSharpness`, and
  `desert-reference` uses preset `rolling-dunes`.
- Add a small normalization step in the bundle's parameter handling that maps the
  six dropped legacy keys to their new equivalents when a preset or composition
  still carries them, so old files load without error.
- Bump the package version and document the breaking parameter changes in the
  README changelog.

## Tests (`src/index.test.ts`)

- Determinism: same params + seed + wind ⇒ identical heightmap; different seeds
  ⇒ different.
- Pure: `generate` runs in Node with no browser globals.
- Bounded/finite heights in `[0, duneHeight]`; slope ≤ `tan(steepness)` after
  the avalanche pass.
- Morphology: each type changes anisotropy/curvature measurably; defaults look
  valid.
- Field/generator agreement: mesh vertex heights equal `field.height.sample` at
  matching grid points.
- Migration: a legacy preset with dropped keys normalizes to the new schema
  without throwing.
- Wind: changing direction rotates the dune field (orientation), not just
  ripples.
- Keep the existing profile-continuity and bilinear tests, updated.

## Verification

`npm test -- packages/bundle-terrain/src/index.test.ts` → `npm run
lint:boundaries` → `npm run build:types` → `npm run typecheck:studio` → run
`npm run demo` and frame the desert scene; compare against
`docs/reference/three-world-desert-clean.png` at composition/silhouette level
(not pixels).

## Suggested phasing

1. **Noise core** — seeded gradient noise + fbm + ridged (drop value noise).
2. **Height field** — layered domain-warped anisotropic field + avalanche pass +
   clean remap, wired into the field member.
3. **Unify** field/generator (single heightmap source) + keep tests green.
4. **Schema** — add groups, new parameters, normalization/migration, re-tune
   presets.
5. **Shading** — sun-keyed slip-face, slope/height color, crest/slip tints.
6. **Docs + capture** — README, audit/record update, new reference capture,
   studio check.

## Risks and open items

- **Avalanche pass cost** at `heightmapResolution` 512–1024: keep iterations low
  (2–4) and verify regeneration latency stays acceptable; it is one-time, not
  per-frame.
- **Sun field is optional.** The desert sky bundle provides `field.sun`, but bare
  `terrain` must degrade to the current emissive look.
- **Morphology tuning** is the highest-uncertainty item; validate each type
  visually before finalizing defaults.
- Exact erosion/lee-sharpen constants are tuning, not spec; acceptance is
  "default reads as desert."

## Implementation status

Implemented in `packages/bundle-terrain`:

- Seeded Perlin gradient noise (`src/noise.ts`) with fBm and ridged helpers,
  replacing the value-noise hash.
- Layered domain-warped, wind-anisotropic dune field with per-morphology
  profiles (transverse, barchan, linear, star).
- Analytic angle-of-repose slip faces and flat interdune corridors. The
  requested height is capped to the height its slip face can support, avoiding
  overhanging walls and grid-erosion stair-stepping.
- Re-scoped schema (`morphology`, `steepness`, `crestMeander`,
  `crestLinearity`, `roughness`, `crestTint`, `slipFaceTint`) with legacy
  `crestWander`/`interduneFrac` normalization. The schema stays flat with
  labels rather than `type: "group"` descriptors, because the contract resolves
  groups into nested parameter objects that conflict with flat preset keys.
- Sun-keyed slope/height shading; the mesh reads `field.height` so the surface
  and sampled field agree.
- Presets: rolling, sharp-ridges, gentle, barchan, linear-seif, star.
- Updated unit tests and a package README.

Still outstanding (optional): a fixed-seed Gen-Stage desert capture in
`docs/captures/`. The in-studio visual check has been confirmed.
