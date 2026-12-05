# Water and ocean

A seeded, animated ocean surface for Gen-Stage, packaged as a bundle: a
`water-ocean` generator that renders the surface and a `field.waterHeight` field
that other elements can sample. It reads `field.wind`, `field.turbulence`,
`field.sun` and `field.height` optionally and works without them.

The surface is a **statistical Gerstner wave field**: `generate` builds a seeded,
log-spaced spectrum of many directional waves (default 24, up to 32), and the
vertex shader sums them with true Gerstner displacement and analytical normals.
This produces sharp crests, wave groups and irregular chop rather than three
aligned sine humps. `waveHeight`, `waveLength`, `waveSpeed`, `waveDirection`,
`waveSpread` and `waveChoppiness` scale the normalized spectrum live.

Shading adds depth-based color with absorption between deep and shallow water, a
soft shoreline and animated whitecaps, and a Fresnel reflection of a seeded
procedural sky gradient with sun glitter. Shallow water is **translucent**: alpha
fades with depth so the terrain shows through near the shore. There is no
screen-space refraction or scene reflection.

## Roles

- **Generator `water-ocean`** — the visible water surface.
- **Field `field.waterHeight`** — the CPU water surface height, so other
  elements can sit on or respond to the waves.
- **Provides:** `water-ocean`, `field.waterHeight`.
- **Requires (all optional):** `field.wind`, `field.turbulence`, `field.sun`,
  `field.height`.

The field and the shader evaluate the same Gerstner sum, so a sampled height
matches the rendered surface at the queried coordinate. Horizontal Gerstner
displacement is visual only; the sampler returns the undisplaced height.

## Controls

| Controls | Purpose |
| --- | --- |
| `seed` | Seeded wave spectrum (regenerate) |
| `size`, `resolution` | Surface footprint and mesh subdivisions (resolution rebuilds) |
| `waterLevel` | World-space mean water height |
| `seaState` | `calm` / `moderate` / `storm` spectrum shape (regenerate) |
| `waveCount` | Number of Gerstner waves, 4-32 (regenerate) |
| `waveHeight`, `waveLength` | Amplitude and dominant wavelength |
| `waveSpeed`, `waveDirection` | Propagation rate and heading |
| `windInfluence`, `windSpeedResponse` | How strongly wind steers direction and energy |
| `waveChoppiness` | Gerstner steepness (crest sharpening) |
| `waveSpread` | Directional spread of the spectrum |
| `rippleStrength` | Fine surface detail |
| `foamStrength`, `shoreFoam`, `shoreWidth` | Crest whitecaps and shoreline foam |
| `translucency`, `shallowFade` | Depth-driven see-through shallows and the depth over which they clear |
| `depthFade` | Depth at which deep color is reached |
| `sunGlitter`, `specularPower` | Sun highlight sparkle and focus |
| `waterColor`, `shallowColor`, `foamColor` | Water and foam colors |
| `reflectionColor`, `skyZenithColor`, `skyHorizonColor`, `reflectionStrength` | Procedural reflection tint and Fresnel strength |
| `windField` | Which wind field supplies direction and energy |

Shape controls (`seed`, `seaState`, `waveCount`) regenerate the spectrum.
`resolution` rebuilds the mesh. The remaining controls update live and are
score-automatable.

## Presets

- **Calm sea** — long, low swells, subdued ripples and little foam.
- **Coastal shallows** — brighter shallows, a shallow depth fade and a restrained
  shoreline band.
- **Stormy ocean** — a 32-wave storm spectrum with larger, faster waves, darker
  water and strong whitecaps.

## Notes and limits

- **Translucent shallows.** The surface is alpha-blended by depth: shallow water
  fades toward transparent so the seabed terrain shows through. `translucency`
  controls how clear it gets (`0` restores the opaque look) and `shallowFade` is
  the depth over which it clears. There is no screen-space refraction, so the
  revealed terrain is not refracted or tinted beyond the water's own color.
- **Procedural reflection.** The reflection is a seeded sky gradient plus sun
  glitter, not a reflection of the actual scene or a sampled sky texture.
- **Finite footprint.** The mesh is a bounded square; there is no water outside
  it. Keep coastal surfaces within the terrain footprint so the height field's
  zero-outside behavior is not mistaken for a shoreline.
- **CPU height sampling is approximate.** `field.waterHeight` returns the
  undisplaced Gerstner height at the queried coordinate; at high choppiness the
  visual surface shifts horizontally, so exact contact should use modest
  steepness.
- **Element seed drives the spectrum.** The field role receives no resolved-seed
  argument, so the element's `seed` parameter chooses the wave set; changing only
  the composition seed does not re-roll it.
- **Cost.** Vertex cost scales with `resolution² × waveCount`; the CPU height
  sampler evaluates `waveCount` waves per call. Keep both moderate for dense
  consumer sampling.

Run `npm run demo` and select **Coastal water**, or open
`http://localhost:5173/water.html` for a standalone preview. **Sample: Water
study** animates wave height, speed and foam.

Fixed-seed previews: [Coastal water](../../docs/captures/water-coastal.png) and
[Stormy ocean](../../docs/captures/water-stormy.png).
