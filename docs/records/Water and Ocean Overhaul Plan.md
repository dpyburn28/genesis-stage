# Water and Ocean Overhaul Plan

> **Status:** Completed / Implemented.

A high-fidelity overhaul of the `water-ocean` element
(`packages/generator-water-ocean`), turning its three-sine wave surface into a
seeded, statistical Gerstner ocean with believable depth shading, reflection and
foam — and adding a `field.waterHeight` bundle member so other elements can sit
on or respond to the water surface. The current surface reads as a toy swell: it
sums three directional sines, has no wave spectrum or crest sharpening, and its
depth/reflection/foam are flat approximations.

## Goals and acceptance criteria

1. The default reads as an actual body of water — a statistical wave spectrum
   with sharp Gerstner crests, wave groups and irregular chop, not three sine
   humps.
2. Depth-based color with absorption, a believable shoreline, and animated
   whitecaps.
3. A procedural sky reflection (gradient + sun glitter) instead of a flat tint.
4. A `field.waterHeight` CPU sampler in lockstep with the rendered waves, so
   other elements can float or respond.
5. Fully deterministic: pure `generate`, no `Math.random` or clock,
   `services.random(seed)`, and a closed-form function of absolute time.
6. Existing presets, the `coastal-water` composition and the `water-study`
   score keep working.

## Current state

`water-ocean` is a single generator. `generate()` returns only three seeded
phase offsets and two angle offsets; everything else lives in the shader.

- **Vertex shader:** three directional sine waves (weights `0.55/0.28/0.17`,
  wavelengths `1.0/1.35/1.9×`), vertical + horizontal (choppiness) displacement,
  normals from summed slopes.
- **Fragment shader:** two ripple sines plus value-noise warp, Fresnel to a flat
  `reflectionColor` tint, one sun specular, crest foam from a `smoothstep` on
  crest, and shallow/shore foam from a 65×65 **nearest-filtered**
  `field.height` texture.
- Opaque surface; no refraction; no sky reflection beyond a tint; no
  water-height field (deferred in the original plan).

Why it falls short:

1. **Three sines = toy swell.** Real oceans are a spectrum of many directional
   waves with statistical amplitude falloff; three waves give uniformly spaced,
   aligned, periodic humps.
2. **Not true Gerstner.** Choppiness displaces horizontally as a sum of cosines,
   but crest sharpening (Gerstner steepness `Q`) and the analytical Jacobian
   normal are not modeled, so "stormy" still looks like stretched sine humps.
3. **Uniform field.** No per-wave random amplitude/direction spread beyond two
   seeded angles, so there are no wave groups or irregular chop.
4. **Flat water color.** Depth only drives a shallow/deep lerp plus one foam
   band; no absorption gradient and no active shoreline layering.
5. **Weak reflection.** A single tint and one Blinn highlight; no sky/horizon
   gradient and no sun glitter.
6. **Coarse shore grid.** 65×65 nearest sampling aliases narrow coastlines.

## Target architecture

The package export becomes a **bundle**, mirroring `terrain` and `sun`.

- **`waterHeightField`** (`defineField`, id `field.waterHeight`) — computed once
  from `params.seed`; exposes:
  - `sample(x, _y, z, t)` → water surface height (CPU Gerstner sum, wind- and
    time-aware);
  - `metadata: { waves, waveCount }` — the wave set, so the generator uploads
    the same data.
- **`waterOceanGenerator`** (`defineGenerator`, id `water-ocean`) — reads
  `services.fields.get("field.waterHeight").metadata.waves` in `generate` to
  build the shader wave data, uploaded once in `create`.
- Bundle id `water-ocean`, `provides: ["water-ocean", "field.waterHeight"]`,
  one shared schema and seed.

The runtime creates bundle fields before generators, so the generator can read
the field's wave set during `generate`.

**Seed note (same as terrain):** the field role receives no resolved-seed
argument, so `params.seed` drives the spectrum; changing only the composition
seed does not re-roll the ocean. This is documented.

**Package name:** keep `generator-water-ocean` and change only the export to a
bundle, avoiding `package.json`, `tsconfig.build.json` and studio import churn.
The generator member id stays `water-ocean`, which is already the element id.

## Wave spectrum (pure `generate`)

Replace `{ 3 phases, 2 angles }` with a **wave set** of `N` directional Gerstner
waves (default 32, capped `MAX_WAVES = 32`), drawn from a seeded log-spaced
spectrum:

- wavelength ratios around the dominant `waveLength` on a geometric ramp;
- amplitudes following a power-law falloff (Phillips-like) so long swells
  dominate;
- directions spread around `waveDirection` by `waveSpread`;
- uniform seeded phases; per-wave steepness scaled by `waveChoppiness`.

Normalized so `waveHeight` scales the field live (stays `uniform` and
score-automatable). Encoded as fixed-size `vec4[MAX_WAVES]` uniform arrays (or an
`RGBA` DataTexture) uploaded once in `create`.

## Real Gerstner shader

The vertex shader sums N waves with true Gerstner displacement and the
analytical Jacobian normal:

```text
for i < uWaveCount:
  k = 2π / λ_i
  ω = k · speed_i · windRate
  θ = k·(dir_i · world.xz) − ω·t + φ_i
  vertical   += A_i · cos θ
  horizontal += dir_i · (A_i · Q_i) · sin θ      // Q_i steepness → sharp crests
  normal via ∂/∂x and ∂/∂z of the Gerstner sum (tangent · binormal)
```

Sharp crests, correct specular and wave groups emerge from the spectrum.

## Depth shading (opaque, rich)

- Higher-resolution (128–256) **bilinear** terrain grid, replacing 65×65
  nearest.
- Water color via **Beer–Lambert absorption** over
  `depth = waterLevel − terrainHeight`: deep → `waterColor`, shallow →
  `shallowColor` → wet sand and foam.
- Shoreline foam as a soft depth band; crest foam keyed to wave steepness /
  breaking (Jacobian criterion) with time-based noise, so whitecaps animate.
- Keep the surface opaque and depth-tested (no refraction pass).

## Reflection (procedural)

- Fresnel-driven reflection of a **seeded procedural sky gradient**
  (zenith → horizon → sun glow), replacing the flat `reflectionColor` (kept as a
  tint multiplier).
- **Sun glitter**: specular from the high-frequency ripple normal, plus a wider
  GGX/Blinn lobe.

## Schema (keep / add / migrate)

**Keep (name and meaning):** `seed`, `size`, `resolution`, `waterLevel`,
`waveHeight`, `waveLength`, `waveSpeed`, `waveDirection`, `windInfluence`,
`waveChoppiness` (now Gerstner steepness), `waveSpread`, `windSpeedResponse`,
`rippleStrength`, `foamStrength`, `shoreFoam`, `shoreWidth`, `waterColor`,
`shallowColor`, `foamColor`, `reflectionColor`, `reflectionStrength`,
`windField`.

**Add:** `seaState` (enum calm/choppy/storm → spectrum shape), `waveCount`
(integer ≤ 32, regenerate), `depthFade`/`absorption`, `sunGlitter`,
`skyZenithColor`/`skyHorizonColor`, `specularPower`.

**Migrate/keep-compatible:** any renamed or removed keys get a normalization
step so old presets and score targets load unchanged.

## Field ↔ shader lockstep

`field.waterHeight.sample(x, 0, z, t)` evaluates the same Gerstner sum, wind
influence (`lerp(waveDirection, windDir, windInfluence)`) and
`windSpeedResponse` in TypeScript, so floating objects sit on the rendered
surface. This is the hardest part — like terrain's CPU/GPU agreement, but
time-varying and wind-dependent — and will be covered by a test comparing the
CPU sampler against a TypeScript mirror of the GLSL.

## Tests

- Determinism: same seed ⇒ identical wave set; different seed ⇒ different; pure
  `generate` runs in Node.
- Spectrum and preset schema-range validation (kept).
- Field `sample` matches the GLSL-mirror evaluation within tolerance; finite at
  extreme parameters.
- Wind zero/missing/opposing and sun-missing fallbacks (kept, updated for the
  field).
- Bundle lifecycle: field created before generator; generator wave data equals
  field metadata; dispose frees geometry/material/texture.
- Score seek A→B→A restores wave state (kept).

## Docs and demo

Rewrite `packages/generator-water-ocean/README.md`; add an update note to
`docs/records/Water and Oceans Implementation Plan.md`; add a new planning record
for the overhaul; add fixed-seed captures.

## Suggested phasing

1. Pure spectrum builder, bundle/field scaffolding and the `field.waterHeight`
   CPU sampler.
2. Gerstner vertex shader with analytical normals, wired to the field's wave
   set.
3. Depth/absorption, shoreline and whitecaps shading.
4. Procedural sky reflection and sun glitter.
5. Schema additions, migration and re-tuned presets (`water-calm`,
   `water-coastal`, `water-stormy`, plus `seaState`).
6. Tests, docs and captures.

## Risks and open items

- **CPU/GPU lockstep** is the highest-risk item; a small constant mismatch makes
  floating objects visibly offset. Mitigate with a shared formula and a numeric
  test.
- **Wave-count cost**: `field.waterHeight` samples N waves per call; keep
  N ≤ 32 and document. Vertex cost scales with `resolution² × N`.
- **Uniform arrays vs texture** for the wave set is decided at implementation
  (uniform arrays are simpler; a texture is safer for very large N).
- **Reflection** stays a procedural approximation (no real scene/sky
  reflection), consistent with the original plan's deferred items.
- **Package name vs role**: keeping `generator-water-ocean` while exporting a
  bundle is a naming inconsistency accepted to avoid workspace churn.

## Implementation status

Implemented in `packages/generator-water-ocean`:

- `generate.ts` builds a deterministic, log-spaced directional spectrum
  (`buildWaterWaves`) plus a shared wind-motion resolver (`resolveWaterMotion`)
  and CPU height sampler (`waterHeightAt`).
- The export is now a bundle: `waterHeightField` (`field.waterHeight`, exposes
  the packed wave set in metadata) and `waterOceanGenerator`
  (`water-ocean`), which reads the field's wave set so CPU and GPU agree.
- Gerstner vertex shader with true horizontal displacement and slope normals.
- Depth/absorption shading, animated whitecaps, soft shoreline foam, and a
  Fresnel reflection of a procedural sky gradient with sun glitter.
- Depth-driven shallow-water translucency (`translucency`, `shallowFade`):
  alpha fades with depth so the terrain shows through near the shore.
- Schema additions (`seaState`, `waveCount`, `depthFade`, `sunGlitter`,
  `skyZenithColor`, `skyHorizonColor`, `specularPower`, `translucency`,
  `shallowFade`) with existing names preserved; presets re-tuned.
- Updated unit tests (including a closed-form Gerstner height check) and the
  package README.

Confirmed in the studio. The only optional follow-up is a fixed-seed capture of
the coastal scene in `docs/captures/`.
