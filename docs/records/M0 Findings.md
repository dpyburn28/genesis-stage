# M0 Findings

> **Status:** Historical record (M0, complete).

> The one-page answer to “did the ideas fit the real code?” Full detail is in [`Generator Audit.md`](Generator%20Audit.md). Reference captures are in [`reference/`](../reference/README.md).

## What was audited

Ten real targets from two sources:

- **Three-World:** wind, grass, dune terrain, sand particles, sun, temperate sky, desert sky, dither, datamosh.
- **parametric-tree:** the 3D tree growth algorithm and mesher only.

Not audited as port targets: `WindVisualizer`, the old studio/UI, audio/MIDI, city/building/eye/feather scenes, parametric-tree's ground, grass, rocks, forest environment, 2D view and wind system.

## What the audit changed

| Expected | Finding |
| --- | --- |
| Grass is unseeded and flat. | **True.** 10,000 blades, one non-instanced mesh, `Math.random()` scatter, ground assumed at `y = 0`. |
| Wind is a pure field. | **True, with a split.** `evaluate` is pure. The GPU copy in the grass shader already disagrees: it has no gust temporality or vertical wind, and its boundary layer/direction handling differs. |
| The tree may only grow by stepping. | **Better than expected.** Growth is a deterministic seeded simulation with `birth`/`death` years. Age is already a view; scrubbing does not re-simulate. The port still has to remove module globals and separate growth from the 5.2k-line studio renderer. |
| Terrain is a simple height field. | **Partly.** The dune heightmap is deterministic and exposes `getHeightAt`, but dune orientation is coupled to wind direction and read from a private wind parameter. It is both a generator and a field. |
| The sun is a global. | **Confirmed.** Shaders read its uniforms; the scene must call it first. It is also a visible disk. This is the first real multi-role bundle (`sun` + `field.sun`). |
| Effects are stateless passes. | **False for datamosh.** It keeps ping-pong feedback state and advances from the live frame sequence. Dither is stateless. |
| Sand is part of the desert look. | **It is a stateful simulation.** 5,500 CPU particles, wall-clock `dt`, `Math.random()` launches, persistent arrays. It cannot be a v1 generator without a deterministic replay design. |

Two more findings matter:

- **Sky and fog are coupled through uniforms.** The desert scene reaches into the desert sky's horizon colour to set fog and sand colour. That should become a declared field/interface, not a reach into another object.
- **Three-World is r128 and global-script.** Every material and shader must be re-hosted on a current Three.js with modules. This is a rewrite behind captures, not a copy.

## Decisions locked

- **Datamosh is live-only.** It declares `deterministic: false`; offline/scored rendering refuses it. Dither stays deterministic.
- **ADR-010 is option C.** The shading-layer interface stays implementation-agnostic; GLSL injection is the first backend.
- **Multi-role bundles are part of the contract.** One element can activate `sun` + `field.sun`, and `terrain` + `field.height`, with one schema and one resolved seed.
- **Target output is 1920×1080, 60 fps, WebM/VP9 + Opus, takes of 30–180 s.**
- **Grass proximity, interaction map and colliders are dropped from v1.**
- **The original sand simulation is deferred.** v1 desert = dunes + sky + sun + wind + effects. A stateless GPU lookalike is allowed later; the original stateful port waits for replay/checkpointing.

## Port map

| Source | Target | Roles | v1 |
| --- | --- | --- | --- |
| `WindSystem` | `field-wind` | `field.wind` (CPU + GLSL) | Yes |
| `DuneTerrain` | `terrain-dune` bundle | `terrain` + `field.height` | Yes |
| `Sun` | `sun` bundle | `sun` + `field.sun` | Yes |
| `SkyDome` | `sky-temperate` | `sky` | Yes |
| `DesertSky` | `sky-desert` | `sky` | Yes |
| `GrassField` | `grass` + `layer.wind-sway` | generator + shading layer | Yes |
| `parametric-tree` | `tree` | generator | Yes |
| `DitherEffect` | `effect-dither` | effect | Yes |
| `DatamoshEffect` | `effect-datamosh` | effect, non-deterministic | Live only |
| `SandParticles` | `simulation-sand` | simulation | No, deferred |

## Build order

1. Contract/runtime skeleton, performance clock, bundle registry, cube demo.
2. `field-wind` with CPU/GPU agreement.
3. `terrain-dune` and `field.height`.
4. `sun` bundle and the two skies.
5. `grass` and the wind-sway layer.
6. `tree`.
7. Dither, then datamosh live-only.
8. Sand only when a replay/checkpoint design exists.

## Exit criteria

- [x] Every port target has a role mapping and a port plan.
- [x] Cross-cutting findings are listed.
- [x] Reference captures exist for grass, desert and tree.
- [x] Target output is decided.
- [x] Contract, file format, glossary, roadmap, author guide and risk register reflect the findings.
- [x] M0 demo: this page plus the captures.

**Next:** M1, the skeleton and contract v0. The first real contract test is the bundle: `sun` + `field.sun` must work with one element, and `terrain` + `field.height` must be consumable by grass and tree without imports.
