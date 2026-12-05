# Visual and Weather Packages Plan

> **Status:** In progress.

A planned batch of new definition packages across two themes — visual/seasonal
completeness and physics/weather — plus supporting effects, layers, fields and
simulations. This plan records the decisions made during the brainstorm and the
exit criteria each package must meet before it is considered done. Individual
ideas stay indexed in [Generator Ideas](Generator%20Ideas.md); this document is
the detailed plan.

## Scope at a glance

| Role | New packages |
| --- | --- |
| Generator | mushroom, falling-leaves, crystals, aurora, lightning (in `bundle-storm`) |
| Bundle | storm |
| Field | flow (standalone and in `bundle-storm`), height (standalone) |
| Simulation | flocking (replaces the bird generator), smoke, ripple |
| Layer (`shadingLayer`) | dissolve, rim, toon, iridescence |
| Effect | vignette, grain, pixelate, glitch |

## Decisions

These are locked and shape several packages at once.

1. **`generator-mushroom` grows by both `age` and score.** Growth is a view over
   a seeded birth/age skeleton (the tree pattern), so an un-scored composition
   grows smoothly over time while a scored performance can step growth
   discretely at cues.
2. **`simulation-flocking` replaces `generator-flocking-birds`, keeping the
   `flocking-birds` ID.** The time-based generator is superseded by a seeded
   boid simulation with checkpoint replay (the sand/ADR-023 pattern). IDs are
   permanent, so the new simulation keeps `id: "flocking-birds"` with
   `role: "simulation"`, preserving saved compositions that reference it. The
   old generator and its presets are retired once the simulation reaches parity.
3. **Lightning ships as `bundle-storm`, with a deterministic flash.** The bundle
   combines a lightning generator, a flash light and a `field.flow` member,
   matching the `bundle-sun` / `bundle-terrain` pattern. The flash is a
   **deterministic flash envelope** over each seeded bolt's lifetime — not
   live-only flicker — so storm scenes render identically in offline/scored
   takes.
4. **`field.flow` ships both standalone and in the bundle.** A standalone
   `field-flow` package (`id: "field.flow"`) lets smoke, water and leaves use
   flow without a storm; `bundle-storm` reuses that same definition as a member
   so a storm placed alone provides flow. Compositions should place either the
   standalone field or the bundle, not both, to avoid a duplicate provider.
5. **Both themes are in scope**, sequenced so every step ends in a demo.

---

## Theme A — Visual and seasonal completeness

Fills natural-world gaps and makes seasons and atmosphere read, supported by
cheap shading layers and effects.

### Generators

- **`generator-mushroom`** (M) — clustered caps and stems; species, density,
  age and palette controls. Growth by both `age` and score (decision 1). Pure
  `generate` returns a skeleton keyed to birth/age; mesher separate. Reads
  optional `field.height` and `field.moisture`.
- **`generator-falling-leaves`** (M) — wind-coupled drifting leaves for autumn.
  Controls: count, leaf shape, wind coupling, fall speed, palette. Drift in
  `update`/shader; no per-frame CPU rebuilds.
- **`generator-crystals`** (S–M) — clustered crystal/ice formations. Controls:
  cluster size, elongation, color, reflectivity. Static seeded geometry with
  approximate terrain embedding.
- **`generator-aurora`** (M–L) — shader-driven aurora curtains for night scenes.
  Controls: band count, color, intensity, motion. Deterministic.

### Layers (`shadingLayer`)

- **`layer-dissolve`** (S) — noise-threshold fade driven by a scalar (age or a
  score cue); pairs with mushroom/tree growth and score reveals.
- **`layer-rim`** (S) — fresnel rim light.
- **`layer-toon`** (M) — cel shading with quantized lighting and an optional
  outline.
- **`layer-iridescence`** (S) — thin-film color shift on normals.

### Effects (supporting the look)

- **`effect-vignette`** (S) — edge darkening.
- **`effect-grain`** (S) — seeded film grain; no `Math.random`.
- **`effect-pixelate`** (S) — resolution reduction.

---

## Theme B — Physics and weather

Weather systems and physics that read as a coherent world, reusing the bundle
and simulation patterns.

### Bundle

- **`bundle-storm`** (M–L) — members: a lightning generator, a flash light, and
  `field.flow` (reused from the standalone package). Lightning controls:
  frequency, branchiness, flash, duration. The flash is a deterministic
  envelope (decision 3). Composes with the existing `generator-rain`.

### Fields

- **`field-flow`** (M) — a velocity field for air and water currents; standalone
  `id: "field.flow"` and reused as a `bundle-storm` member (decision 4).
  Consumers: smoke, water, leaves.

### Simulations

- **`simulation-flocking`** (M) — boids (alignment/cohesion/separation +
  obstacle avoidance), seeded and checkpoint-replayable; optional `field.wind`.
  Keeps the `flocking-birds` ID (decision 2).
- **`simulation-smoke`** (M–L) — a rising plume and embers advected by
  `field.wind`/`field.turbulence`; `bundle-campfire` (light + smoke + embers)
  as a follow-on.
- **`simulation-ripple`** (M) — expanding surface waves feeding
  `generator-water-ocean` via a field output or displacement layer.

---

## Cross-cutting

- **`field-height` (standalone)** (S) — decouple elevation sampling from
  `bundle-terrain` so grass, water, clouds and rocks can read height without
  importing terrain. Small but broadly useful; not tied to either theme.
- **`effect-glitch`** (M) — a second `deterministic: false` effect, giving the
  live-only path (ADR-017 / R26) another test case beyond datamosh.

---

## Sequencing

1. **Contract-safe warm-ups (S):** `field-height`, `layer-dissolve`,
   `effect-vignette` + `effect-grain`, `generator-crystals`. All are
   "build from the guide alone" packages with no new contract surface.
2. **Theme A core (M):** mushroom (both growth models), falling leaves, then
   aurora; fold in `layer-toon`/`layer-rim`/`layer-iridescence` as the look
   demands.
3. **Theme B core (M–L):** `field-flow` (standalone), then `bundle-storm`
   (lightning + flash + flow), `simulation-flocking` (retire the old bird
   generator), then `simulation-smoke` and `simulation-ripple`.
4. **Hardening:** `effect-glitch`, plus confirmation that the deterministic
   storm flash matches across offline/scored runs.

## Exit criteria

- `generate` is pure and seeded; same seed → same result; no forbidden calls
  (`Date.now`, `performance.now`, `Math.random`) — enforced by boundary lint.
- `create()` disposes all owned Three.js resources (dispose test).
- Optional field requirements degrade gracefully; required fields fail clearly.
- Effects with feedback declare `deterministic: false`; the runtime refuses them
  in offline/scored rendering. The storm flash stays deterministic and passes
  an offline frame-hash check.
- Simulations match checkpoint-replay against replay-from-zero on the same
  setup (the sand pattern, ADR-023).
- New definitions are registered in `apps/studio/src/definitions.ts` and added
  to `apps/studio/package.json`; new standalone `.html` demos are added to
  `rollupOptions.input` in `apps/studio/vite.config.ts`.
- `npm run verify` is green, and each package's README documents its controls,
  limits and demo.

## Risks

- **R2 (contract bloat):** the S-tier warm-ups are chosen specifically because
  they add no new contract surface.
- **R16 (resource leaks):** bundle members and simulations need dispose and
  leak tests.
- **R26 (non-deterministic effect in scored render):** applies to
  `effect-glitch`; runtime refusal and a studio warning are required. The storm
  flash deliberately stays deterministic.
- **R24 (momentum):** the sequencing above keeps every step ending in a demo.
