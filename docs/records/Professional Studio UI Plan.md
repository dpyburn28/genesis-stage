# Professional Studio UI Plan

> **Status:** Implemented. Phases 0–7 complete (shell, typed selection, hierarchy tree, role-aware inspector, persistent live score workspace with autosave, status indicators, and the `#scene-controls` retirement). The plan is retained here as the implementation record; see the [File Format Spec](../architecture/File%20Format%20Spec.md) and [Risk Register](../planning/Risk%20Register.md) for the resulting changes.

## Scope

Rebuild the Gen-Stage studio UI to the approved "professional" design and implement the functional changes it specifies — without regressing the existing runtime, project store, scoring, recording, effects, rigs, layers, fields, or camera behavior.

The design and feature-state specification lives in the self-contained handoff directory at the repository root: `professional-studio-reference/`. Its `README.md` is the authoritative framing (implementation rules, definition IDs, production modules, acceptance criteria). The `.html`, `.css`, and `.ts` files there are **visual and interaction reference only, not production architecture**.

---

## 1. Goal and non-goals

### Goal

Adopt the layout and interaction model from `professional-studio-reference/` and realize the functional changes that go with it:

1. A three-panel + persistent-bottom-workspace application shell.
2. A typed selection model distinguishing elements, layers, effects, and rigs.
3. A live composition hierarchy (left) and a role-aware inspector (right).
4. A persistent, integrated score workspace (bottom) that replaces the modal score editor and evaluates the viewport live.

### Non-goals (explicitly out of scope)

- Do **not** replace the Three.js/WebGL viewport. The reference `prototype-professional-landscape.png` is a placeholder only.
- Do **not** copy the hardcoded schemas in `professional-selection-inspector.ts` into production.
- Do **not** rewrite the runtime, `DefinitionRegistry`, project store, or `@gen-stage/panel` renderer.
- Do **not** change the contract or file format (no `apiVersion`, schema, or storage changes).
- Do **not** ship a "Problems" diagnostics system in this pass (settled: omitted in v1 — see §9).

---

## 2. Guiding principles

1. **Reskin first, rearchitect last, never both at once.** Presentational changes and behavioral changes ship in separate phases.
2. **The DOM/controller seam is sacred.** `queryStudioElements()` in `apps/studio/src/studio-context.ts` throws if any queried ID is missing. Every ID in that function must survive the HTML rework.
3. **Derive from the registry, never from the prototype.** All schemas, params, presets, roles, and IDs come from `DefinitionRegistry` and live composition state.
4. **Add, don't delete.** New abstractions (typed selection, hierarchy, live-draft score) are added alongside the existing paths; the old path is removed only after the new one is proven.
5. **Every visible control does its real action or is clearly disabled with an explanation.**
6. **Verify after every phase.** No CI exists; `npm run verify` + targeted tests + a manual smoke list are the only gates.

---

## 3. Current-state map (the seams we rely on)

### 3.1 The controller seam

`queryStudioElements()` (`studio-context.ts`) returns a typed `StudioElements` map. Controllers (`camera`, `selection`, `viewport`, `panel`, `project`, `scoring`, `recording`, `history`) are created in `main.ts` and all consume `ctx`. They are the source of truth for behavior.

| Current region | Existing element(s) | New home |
|---|---|---|
| `#studio-toolbar` | project/open/save/save-as/undo/redo, add element/effect/rig, variation controls, score transport, record | Top application bar |
| `#camera-controls` | camera + gizmo + grid/axes/safe-frame/fit + field visualizer | Viewport tools |
| `#controls` (form) | `#camera-panel`, `#stage-panel`, `#bindings-panel`, `#field-viz-panel`, `#scene-controls`, `#panel-filter` | Right inspector |
| `#score-transport` + `#score-editor` | score select/transport + modal editor | Bottom score workspace |
| `#project-status`, `#project-actions` | status output, project actions | Status bar / app bar |
| `#stage`, `#stage-safe-frame` | canvas + safe-frame overlay | Central viewport |

### 3.2 The panel seam

`panel.ts` already renders schema-driven panels for **elements, layers, effects, and rigs** via the shared `renderPanel` / `renderStageControls` / `renderBindingsControls` from `@gen-stage/panel`. It already implements: variation-override writes (`updateVariationOverrides`), presets, transforms, enabled/mix, and reorder/remove. The "role-aware inspector" therefore already exists as logic; it only needs to be **reorganized** from a flat list into a selection-driven view.

### 3.3 The scoring seam

- `score-editor.ts` — `ScoreEditor`: pure draft data model (`draft`/`saved`/`dirty`/`snapshot`/`run("save"|"saveAs")`), injected callbacks `onSave`/`onPreview`/`onClose`. Its `render()` builds a modal form.
- `scoring.ts` — `createScoringController`: `openEditor`, `load`, `seek`, `tick`, `exit`, `exportScore`, `updateControls`. Builds `ScorePlayback` from `ScoreEvaluator`, drives preview/scrub/export.
- `contract` — `ScoreCue.action` is `"enabled" | "preset" | "variation"`; interpolation is `"ease" | "linear"`; effect `mix`/`enabled` and variation overrides (keyed `${id}.${key}`) already exist.

### 3.4 Verified reference facts

- Definition IDs used by the prototype are real (`sun`, `grass`, `rock-formations`, `fireflies`, `simulation.sand`, `rig.orbit`, `effect.bloom`, `effect.color-grade`, `layer.snow`, …).
- `rig.orbit` and `field.density` hardcoded schemas match the real packages. **But** the prototype's `grass` pairing is wrong: real `grass` consumes `field.height` + `field.wind`, not `field.density`; the HTML's "Spread" slider and normalized "Height 0.8" are invented; its color `#7f9d68` ≠ real `#1a6a20`.
- The "Problems (1)" badge is **invented** — no diagnostics system exists (only transient status strings).

---

## 4. Target architecture

### 4.1 Layout regions

```
┌────────────────────────────── app bar (project, save, variation, undo/redo, clean view) ──────────────────────────────────┐
│  left hierarchy           │  viewport (+ tools overlay)                                   │  right inspector (tabs)        │
│  (Scene / Add tabs)       │                                                              │  Selection │ Camera │ Stage    │
│  Environment              │                                                              │  Bindings  │ Field                 │
│  Elements (+layers)       │                                                              │  (role-aware definition panel) │
│  Camera rigs              │                                                              │                                │
│  Effects · ordered        │                                                              │                                │
├───────────────────────────┴──────────────────────────────────────────────────────────────┴────────────────────────────────┤
│  bottom score workspace: track list │ timeline (keys/cues/playhead) │ key/cue inspector                                      │
├─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│  status bar: mode indicator │ project status │ record controls                                                               │
└─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 4.2 Typed selection model

```ts
type StudioSelection =
  | { kind: "element"; id: string }
  | { kind: "layer"; elementId: string; layerId: string }
  | { kind: "effect"; id: string }
  | { kind: "rig"; id: string };
```

- `StudioState.selectedElementId` **stays** as the viewport gizmo/raycast source of truth (do not remove).
- A new `StudioState.selection: StudioSelection | undefined` is the hierarchy/inspector source of truth.
- Selecting an element in the tree sets both; selecting a layer/effect/rig sets only `selection` (they have no transform gizmo).

### 4.3 Score workspace data flow (live draft)

The persistent workspace is a **presentation** of the existing pipeline, with one new behavior: editing re-evaluates the viewport at the playhead.

```
open → resolve base + catalog (existing openEditor start)
     → cache variations + presets ONCE (existing scoreVariations / scorePresets)
     → build ScorePlayback (existing load body) → seek(0)

edit (key/cue/track/metadata) → mark dirty → debounce ~300ms → resync():
     validateScoreDraft(draft, base)
     → fresh ScoreEvaluator + ScorePlayback (same code as load, no disk reads)
     → seek(playheadTime)

play/scrub → seek()/tick() (unchanged)
save/saveAs → onSave closure (unchanged); autosave = debounced (~600–1000ms) save for
     already-saved scores only, keep confirm for first-save and "changed on disk"
export → exportScore()/recordScore (unchanged)
```

---

## 5. Implementation phases

Each phase ends with `npm run typecheck:studio` + `npm run verify` green, plus its own manual smoke list. No phase removes existing behavior before its replacement is proven.

### Phase 0 — Reconnaissance and decisions (no code)

**Work:**
- Confirm the exact `StudioElements` surface (already inventoried in §3.1) and freeze it as the contract.
- Confirm composition/variation/effect/rig/layer shapes (done in §3).
- Record the settled decisions (§9); confirm the seam contract in §3.1 is frozen.

**Exit:** decisions recorded; seam contract frozen.

### Phase 1 — Application shell (pure re-layout, zero behavior change)

**Work:**
- Rewrite `apps/studio/index.html` into the grid in §4.1, moving existing elements (with **identical IDs**) into the new regions. Keep `#score-editor` modal for now (relocated, not removed).
- Rewrite `apps/studio/src/style.css` to the `professional-final.css` theme (dark + `#c4ef72` accent, tokens, focus-visible, reduced-motion, responsive). Ignore `prototypes.css` legacy "directions".
- Do **not** touch any controller or `studio-context.ts` beyond what's needed to reference relocated nodes (none should be needed if IDs persist).

**Files:** `index.html`, `src/style.css`.

**Smoke:** open project, switch demo scene, add/remove/reorder element/effect/rig, add/remove/reorder layer, edit params, apply/save preset, create/apply/save variation, undo/redo, record a take, preview/export a sample score, clean view, resize window.

**Exit:** app looks like the prototype, behaves identically to today.

### Phase 2 — Typed selection model (additive)

**Work:**
- Add `StudioSelection` type and `StudioState.selection` (default `undefined`).
- Extend `selection.ts` with a role-aware `select(selection)` that:
  - for elements, delegates to the existing `select(id)` (gizmo/box/raycast path unchanged);
  - for layer/effect/rig, only sets `state.selection` (no transform gizmo).
- Preserve `Escape`/deselect semantics; keep `selectedElementId` as-is.

**Files:** `studio-context.ts` (type + state), `selection.ts`.

**Smoke:** existing element selection/gizmo/raycast/frame-selected unchanged; deselect clears both.

**Exit:** typed selection state exists and is writable without regressing element selection.

### Phase 3 — Composition hierarchy tree

**Work:**
- New `apps/studio/src/hierarchy.ts`: render `composition.elements` (+ nested `layers`), `composition.rigs`, `composition.effects` as the tree, grouped per the prototype (Environment / Elements / Camera rigs / Effects · ordered). Resolve titles/roles/enabled/mix/order from the registry and live state. Include the "Add" tab wired to the existing add buttons (reuse existing controls; definitions search is deferred — §9).
- Tree click → `ctx.selection.select(...)`; the inspector scrolls to/highlights the corresponding existing `#scene-controls` panel (no new renderer yet).
- Disable add/remove/reorder under an active variation (mirror existing `editBaseComposition` gating).

**Files:** `hierarchy.ts` (new), `studio-context.ts` (new element refs), `main.ts` (wire controller).

**Smoke:** tree reflects live add/remove/reorder/rename; selecting a node highlights the matching panel; Add tab adds to base composition only.

**Exit:** tree and flat panels coexist and stay in sync.

### Phase 4 — Role-aware inspector (reorganize, don't rebuild)

**Work:**
- Refactor `panel.ts`'s `rebuild()` to render the **selected** entity into a single selection container, switching on `state.selection` (reusing the same `renderPanel` calls and action handlers — not a second control system).
- Keep Camera / Stage / Bindings / Field as global tabs (reuse `renderStageControls` / `renderBindingsControls` / the existing camera + field-visualizer panels).
- Add a "nothing selected" state (show a placeholder/hint, not a blank pane).
- Preserve the per-entity actions (transform/preset/variation/enabled/mix/order/remove) exactly as implemented today.

**Files:** `panel.ts`, `studio-context.ts`, `main.ts`.

**Smoke:** selecting each role shows only that role's controls (no cross-definition leakage); editing a selected layer/effect/rig updates runtime + persistence correctly.

**Exit:** inspector is role-aware; the flat list is no longer the primary editing surface. `#scene-controls` is flag-gated (`?legacyPanels=1`) pending full verification, then removed in Phase 7 (§9).

### Phase 5 — Persistent score workspace

**Work (from the §4.3 data flow, in four sub-steps):**
1. **Re-home transport** — move `#score-transport` into the bottom workspace; modal editor still works. Pure layout.
2. **Persistent editor surface** — re-render `ScoreEditor`'s tracks/keys/cues into the track-list/timeline/key-inspector DOM (new `score-workspace.ts` renderer), reusing `ScoreEditor`'s `draft`/`dirty`/`snapshot` and its `onSave`/`onPreview`/`onClose` callbacks. Still explicit Save/Preview (two-mode) — semantics unchanged.
3. **Live re-evaluation** — add the `resync()` debounce so edits rebuild the evaluator and `seek(playheadTime)`. This is the only new behavior.
4. **Autosave** — debounced (~600–1000ms, paused while typing/dragging) `onSave` for **already-saved scores only**; new scores stay explicit Save. Preserve the first-save and external-change ("changed on disk") confirms (§9).

**Files:** `score-editor.ts` (or `score-workspace.ts` renderer), `scoring.ts`, `studio-context.ts` (new element refs), `score-editor.test.ts` (extend).

**Smoke:** add/move/remove key and cue, change value/interpolation, add track, edit metadata, scrub/play/pause, save/save-as, export offline take, first-save and "changed on disk" confirms, scene structure locked while editing, camera nav stays available.

**Exit:** score editing is persistent and integrated, and re-evaluates the viewport live.

### Phase 6 — Top-level workflows and status

**Work:**
- Wire app-bar actions to existing handlers (save/save-as/undo/redo/new-variation/save-variation/clean-view).
- Status bar: mode indicator (live / score editing / recording) and record controls (reuse `recording.ts`).
- Save-state indicator: reflect `scheduleCompositionSave` / `scheduleVariationSave` timing.
- "Problems" badge: **omitted in v1** (§9). The app bar carries the existing save-state / status indicators instead.

**Files:** `main.ts`, `studio-context.ts`, `style.css`.

**Smoke:** every app-bar button performs its real action; disabled states are explained; clean view toggles and exits.

**Exit:** no dead/placeholder controls remain.

### Phase 7 — Polish, tests, and documentation

**Work:**
- Apply final typography/spacing/focus/scrolling and compact layout from `professional-final.css`.
- Add targeted tests: selection model, hierarchy sync, role-aware inspector isolation, score draft dirty-tracking, autosave confirm rules, live re-evaluation (evaluator assert at playhead).
- Update docs per AGENTS.md: Roadmap status, Risk Register re-rate, and any affected architecture doc.
- Run the full `npm run verify`.

**Exit:** acceptance criteria (§8) all pass.

---

## 6. File change summary

**Modified:** `apps/studio/index.html`, `src/style.css`, `src/studio-context.ts`, `src/selection.ts`, `src/panel.ts`, `src/scoring.ts`, `src/score-editor.ts`, `src/main.ts`.

**New (anticipated; exact split may evolve):** `src/hierarchy.ts`, `src/score-workspace.ts` (renderer).

**Tests:** extend `src/score-editor.test.ts`; add `src/selection.test.ts` / `src/hierarchy.test.ts` (Node, DOM-free where possible).

**Docs:** Roadmap status and Risk Register re-rate upon completion, plus any architecture doc touched.

---

## 7. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Score "live draft" re-evaluation is slow on long scores | Medium | High | Cache variations/presets; debounce; re-seek to playhead only; keep explicit-save two-mode as fallback (Phase 5.2 ships before 5.3). |
| Autosave clobbers externally changed files | Medium | High | Preserve the existing external-change + confirm branch in `onSave`. |
| HTML rework drops a queried ID | Medium | High | `queryStudioElements` throws on missing IDs — fail fast; Phase 1 smoke list covers every ID. |
| Inspector shows wrong role's controls (cross-definition leakage) | Low | High | Selection-driven rendering from a single typed state; test per role. |
| Regression in element selection/gizmo | Medium | Medium | Keep `selectedElementId` path untouched; add selection tests. |
| Scope creep from speculative features (Problems, definitions search) | Low | Medium | Deferred by §9 decisions; revisit only after v1 lands. |

---

## 8. Acceptance criteria

- Studio visually matches the approved reference.
- Real rendered scene stays visible and interactive (no placeholder image in production).
- Hierarchy selections each show their own live schema; no cross-definition controls.
- Parameter edits update the runtime and use the correct persistence path (base vs variation).
- Effects expose enabled/mix/preset/schema/order/remove; rigs expose variation/preset/schema/order/remove; layers expose parent/preset/schema/order/remove.
- Score editing is persistent, integrated, and re-evaluates the viewport.
- Project, recording, and export are not regressed.
- Keyboard navigation and focus behavior remain accessible.
- `npm run verify` passes; new tests pass.

---

## 9. Decisions (settled)

1. **"Problems" badge** — **Omit in v1.** The one example ("datamosh is live-only") is a static definition property already surfaced as status text at point-of-use in `scoring.ts`/`project.ts`. Revisit later, if at all, as a small "deterministic export" indicator derived from conditions `exportScore` already checks — not a new diagnostics engine.
2. **Score autosave** — **Autosave already-saved scores only; new scores stay explicit Save.** Debounce ~600–1000ms and pause while typing/dragging (commit on blur/idle). Reuse the existing `onSave`, but keep the confirm for first-save and for "changed on disk"; never silently overwrite an externally modified file.
3. **Hierarchy "Add" tab** — **Reuse the existing add controls** (element/effect/rig selects + buttons), relocated and restyled into grouped sections. A searchable definitions list is deferred; the registry is small and static.
4. **`#scene-controls` retirement** — **Flag-gate through Phase 4** (`?legacyPanels=1` or a `StudioState` flag), A/B against the selection-driven inspector, then remove both the flag and the node in Phase 7.
