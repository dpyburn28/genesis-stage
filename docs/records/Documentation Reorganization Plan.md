# Documentation Reorganization Plan

> **Status:** Completed / Implemented.

> A plan to reorganize `docs/` so sources of truth are easy to find and revisit, while historical and completed material is kept but moved out of the way. Nothing is deleted. This plan is one item of the broader [`Structural Refinement Plan.md`](Structural%20Refinement%20Plan.md) (Phase 1).

## Problem

The 21 Markdown files in `docs/` are individually excellent but sit flat in one directory with no life-cycle signal — a mix of four kinds of document:

| Kind | Files | Should be… |
| --- | --- | --- |
| **Living spec** (source of truth, referenced constantly) | Architecture Overview, ADR, Contract Spec, File Format Spec, Glossary, Definition of Done, Generator Author Guide | front-and-center, stable, obviously canonical |
| **Vision / orientation** (canonical, but read-once) | Creative Brief, Manifesto, Non-Goals | kept, but out of the way |
| **Living process** (updated over time) | Roadmap With Milestones, Risk Register, Generator Ideas | grouped as "in progress" |
| **Historical / completed records** | M0 Findings, Generator Audit, Foundational Role Packages Plan, + 4 Implementation Plans | archived as records, still findable |

Two additional inconsistencies:

1. **Image folders overlap.** `reference/` is described as "captures of the original port targets," but its README also contains a "Gen-Stage implementation captures" table (`water-coastal.png`, `rock-formations-*.png`, `fog-banks-*.png`). Meanwhile `captures/sky-atmosphere/` holds other Gen-Stage captures. Gen-Stage's own output captures are split across two folders.
2. **No consistent status convention.** Some docs carry a `> **Status:**` callout (File Format Spec, Generator Audit, the four Implementation Plans); the canonical specs do not. This feeds the "docs lag the code" risk (Risk Register R20).

## Target layout

```
docs/
  README.md                       ← new index (rewritten from MOC.md)
  architecture/                   ← living sources of truth (7)
  vision/                         ← read-once orientation (3)
  planning/                       ← living process (3)
  records/                        ← historical / completed (7)
  reference/                      ← ORIGINAL port-target captures only
  captures/                       ← Gen-Stage's own output captures
```

---

## 1. Markdown moves

21 files → 4 folders + the index.

| From | To |
| --- | --- |
| `Architecture Overview.md` | `architecture/` |
| `Architecture Decisions Record.md` | `architecture/` |
| `Contract Spec.md` | `architecture/` |
| `File Format Spec.md` | `architecture/` |
| `Glossary.md` | `architecture/` |
| `Definition of Done.md` | `architecture/` |
| `Generator Author Guide.md` | `architecture/` |
| `Creative Brief.md` | `vision/` |
| `Manifesto.md` | `vision/` |
| `Non-Goals.md` | `vision/` |
| `Roadmap With Milestones.md` | `planning/` |
| `Risk Register.md` | `planning/` |
| `Generator Ideas.md` | `planning/` |
| `M0 Findings.md` | `records/` |
| `Generator Audit.md` | `records/` |
| `Foundational Role Packages Plan.md` | `records/` |
| `Fog Banks Implementation Plan.md` | `records/` |
| `Rock Formations Implementation Plan.md` | `records/` |
| `Versatile Sky and Atmosphere Implementation Plan.md` | `records/` |
| `Water and Oceans Implementation Plan.md` | `records/` |
| `MOC.md` | `README.md` (rewritten as the index) |

---

## 2. Image split

**Stays in `reference/` (originals — parity targets):**

- `parametric-tree-age-0.png`, `parametric-tree-age-180.png`
- `three-world-grass-clean.png`, `three-world-grass-datamosh.png`, `three-world-grass-datamosh-5s.png`
- `three-world-desert-clean.png`, `three-world-desert-effects.png`

**Moves to `captures/` (Gen-Stage's own output):**

- `water-coastal.png`, `water-stormy.png`
- `fog-banks-ground-mist.png`
- `rock-formations-stone-circle.png`, `rock-formations-desert-outcrop.png`
- (joins the existing `captures/sky-atmosphere/`)

**READMEs:**

- `reference/README.md` — trimmed to the originals only: keep "How they were made" + the "Files" table + caveats; remove the "Gen-Stage implementation captures" table.
- New `captures/README.md` — holds the "Gen-Stage implementation captures" table (moved from `reference/README.md`) plus the sky-atmosphere listing.

---

## 3. Status headers

Add a `> **Status:**` callout to every document. Living specs get "Current"; completed docs keep their existing "Implemented/complete" status; stale-scope docs get an explicit snapshot marker rather than a rewrite.

- **`architecture/`** — "**Status:** Current (apiVersion 1)." on Architecture Overview, ADR, Glossary, Definition of Done, Generator Author Guide.
  - `Contract Spec.md` keeps its existing "frozen at API version 1" line.
  - `File Format Spec.md` — replace the stale "draft" line with "Current (presets/offline takes v2; composition/variation/score/live take v1)."
- **`vision/`**
  - `Manifesto.md` — "Canonical, stable."
  - `Creative Brief.md` and `Non-Goals.md` — "Historical v1 scope snapshot" (their "not in v1" lists now describe shipped features — scores, offline rendering, simulations). Flag, do not rewrite.
- **`planning/`** — "In progress" on Roadmap, Risk Register, Generator Ideas.
- **`records/`**
  - `M0 Findings.md`, `Generator Audit.md` — "Historical record (M0, complete)."
  - `Foundational Role Packages Plan.md` and the four Implementation Plans — "Completed / Implemented."

---

## 4. Link fixes

This is the bulk of the mechanical work. **Depth rule** (the gotcha): files now living at `docs/<folder>/` are one level deeper, so:

- same-folder sibling → unchanged name
- cross-folder doc → `../<folder>/<file>.md`
- `reference/` / `captures/` from a doc → `../reference/…`, `../captures/…`
- `packages/` / `examples/` from a doc → `../../packages/…` (was `../packages/…`)
- package READMEs → `../../docs/<folder>/…`

**Files to touch:**

- All 20 moved docs (cross-links, including ADR's deep `#adr-xxx` anchors — paths change, anchors do not).
- `reference/README.md` + the new `captures/README.md`.
- `AGENTS.md` — its "References" lines → `docs/architecture/…`.
- Package READMEs:
  - `generator-fog-banks` → `../../docs/captures/fog-banks-ground-mist.png`
  - `generator-rock-formations` → `../../docs/captures/rock-formations-*.png`
  - `generator-water-ocean` → `../../docs/captures/water-*.png`
  - `generator-tree` → stays `../../docs/reference/…` (it points at the original `parametric-tree-age-180.png`)

Root `README.md` has no `docs/` links, so it is unaffected.

---

## 5. Verification

1. `grep -rn "docs/"` across the repo (excluding `node_modules`, `To-Port`, `dist`) returns only correct, resolvable paths.
2. Spot-check every link in `docs/README.md` resolves to an existing file.
3. `npm run verify` remains green (docs are outside the build graph, but confirm nothing else broke).
4. GitHub / VS Code: `docs/README.md` renders as the directory landing page with working reading paths.

This is a pure docs move — no code, build, or contract changes.
