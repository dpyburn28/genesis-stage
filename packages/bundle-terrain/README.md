# Dune terrain

A seeded desert dune field for Gen-Stage, packaged as a bundle: a `terrain`
generator that renders the surface and a `field.height` field that other
packages sample. It reads `field.wind`, `field.turbulence` and `field.sun`
optionally and works without them.

The heightmap is built from layered, domain-warped gradient noise rather than a
rigid periodic profile. Crests meander and change spacing, dune height varies
across the field, and low areas flatten into interdune corridors. The slip face
is constructed analytically at the configured angle of repose, so it reads as a
planar sand face without grid artifacts. Morphology selects transverse, barchan,
linear (seif) or star dunes from the same field.

Surface shading keys the slip-face tint off the sun direction (when
`field.sun` is present) and varies albedo by slope and height: lighter crests,
darker slip faces. Wind ripples and sand grain are uniform-driven and do not
regenerate the terrain.

## Roles

- **Generator `terrain`** — the visible dune mesh.
- **Field `field.height`** — a bilinear height sampler consumed by sand, grass,
  trees, scatter, rocks, fog, water and other packages.
- **Provides:** `terrain`, `field.height`.
- **Requires (all optional):** `field.wind`, `field.turbulence`, `field.sun`.

The wind direction from `field.wind` rotates the dune field and the ripples.
Without wind it defaults to 45 degrees.

## Controls

| Controls | Purpose |
| --- | --- |
| `seed` | Seeded noise, crest wander and spacing variation |
| `terrainSize`, `meshResolution` | Footprint and mesh subdivisions (rebuild) |
| `heightmapResolution` | Height-field resolution used by the mesh and `field.height` |
| `morphology` | Transverse, barchan, linear or star dune field |
| `duneHeight`, `duneSpacing` | Crest height and along-wind wavelength |
| `stossLength` | Fraction of the wavelength taken by the windward stoss slope |
| `crestSharpness` | Sharpness of the crest relief |
| `crestMeander` | How much crests meander, merge and bifurcate |
| `crestLinearity` | Elongation of crest lines across the wind |
| `steepness` | Slip-face angle of repose in degrees (20-40) |
| `roughness` | Small-scale relief on the dunes |
| `color`, `crestTint`, `slipFaceTint` | Base sand, crest highlight and slip-face tint |
| `rippleFreq`, `rippleStrength`, `rippleSpeed` | Wind-ripple detail (uniform) |
| `grainScale`, `grainStrength` | Sand grain (uniform) |
| `ambientStrength`, `specularPower`, `specularStrength` | Lighting response |
| `windField` | Which wind field supplies the dune orientation |

Visual controls (tints, ripples, grain, lighting) update live. Shape controls
regenerate the heightmap; `terrainSize` and `meshResolution` rebuild the mesh.

## Presets

- **Rolling dunes** — the default transverse field.
- **Sharp ridges** — tighter spacing and sharper crests.
- **Gentle dunes** — low, broad transverse dunes.
- **Barchan field** — crescentic, strongly merging dunes.
- **Linear seif** — long ridges parallel to the wind.
- **Star dunes** — intersecting ridge systems.

## Notes and limits

- **Height is capped by geometry.** A dune taller than its slip face can support
  at the angle of repose is lowered to a plausible height rather than producing
  an overhanging wall. `duneHeight` is the requested height; the effective height
  is `min(duneHeight, tan(steepness) * (1 - stossLength) * duneSpacing)`.
- **Finite footprint.** `field.height` returns zero outside `terrainSize`, so
  keep consumers within the terrain bounds.
- **Static height field.** The field is a function of position only; it does not
  animate. Wind direction changes regenerate it; ripples animate in the shader.
- **Element seed drives the dune shape.** The field role receives no resolved
  seed argument, so the element's `seed` parameter drives the generated terrain;
  changing only the composition seed does not currently re-roll the dunes.
- **No sand particles.** The stateful sand simulation is a separate package
  (`simulation.sand`); this package only provides the dune surface.
- Generation cost is one-time per shape change. Lower `heightmapResolution` for
  faster edits and higher values for finer `field.height` sampling.

Run `npm run demo` and select a desert scene, or open a composition that uses the
`terrain` element. The reference parity target is
[`three-world-desert-clean.png`](../../docs/reference/three-world-desert-clean.png).
