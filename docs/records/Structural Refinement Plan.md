# Structural Refinement Plan

> **Status:** Implemented (Tracks B–D complete; C2 and optional Track E remain deferred).

> A plan for reorganizing and tightening the project's tooling, boundaries, and code organization now that the system is further along. This covers everything *except* the documentation reorganization, which lives in its own file: [`Documentation Reorganization Plan.md`](Documentation%20Reorganization%20Plan.md).

## Guiding constraints

- Keep tooling minimal (Risk Register R17).
- Preserve the contract at `apiVersion 1`; no contract or file-format changes.
- Never break saved files.
- Each phase must leave `npm run verify` green.

## Current state, in brief

The architecture is sound — clean dependency direction, roles-not-inheritance, generate/render split, owned clock + seeded randomness, interface-mediated storage and recording. The refinements below are structural (how code and tooling are organized), not conceptual.

The main pain points:

- Package registration is hand-maintained in several redundant lists that can drift silently.
- The studio (`examples/cube`) imports packages it does not declare and is not typechecked.
- The boundary lint is regex-based and has coverage gaps.
- `runtime`, `contract`, and the studio are oversized single files.
- The build story is ambiguous (an unused `dist/`).

---

## Track B — Tooling & build integrity

### B1. Single source of truth for package lists *(highest-value foundational fix)*

Every new package must currently be hand-added in **four** places that can drift silently:

1. `tsconfig.build.json` references
2. `scripts/check-boundaries.mjs` → `packageRoots`
3. `examples/cube/package.json` dependencies **and** `main.ts` `definitions` array
4. `examples/cube/vite.config.ts` → `rollupOptions.input` (for standalone demo `.html`s)

**Approach (recommended):** treat `packages/*/package.json` (already the npm-workspaces source of truth) as canonical, then derive or verify the others:

- **`check-boundaries.mjs`** — drop the hardcoded `packageRoots`; scan `packages/*/package.json` instead. Removes the "silently skips boundary lint" hazard that `AGENTS.md` already warns about.
- **`tsconfig.build.json`** — keep it hand-maintained (it owns `composite` ordering), but add a `scripts/check-workspace.mjs` that asserts every `packages/*/tsconfig.json` with `composite: true` is referenced, and vice-versa. Turns silent omission into a loud `verify` failure.
- **`main.ts` definitions** — extract the import block and the `definitions` array (currently two separate places in `main.ts`) into a single `examples/cube/src/definitions.ts` that imports each package once and exports `definitions: RegisteredDefinition[]`.
- **`examples/cube/package.json` deps** — derive from the definition packages (see B2).

**Done when:** adding a package requires touching only its own `package.json` plus one registration file; `npm run verify` fails loudly if any list is out of sync.

### B2. Declare missing studio dependencies + make the studio a real workspace

`main.ts` imports `@gen-stage/rig-*`, `modulator-*`, `layer-*`, `simulation-sand`, and `generator-sky` — none declared in `examples/cube/package.json`. It only works because npm hoists workspace packages to the root `node_modules`, which is fragile.

**Approach:** add the missing `@gen-stage/*` dependencies to `examples/cube/package.json`, and add `"examples/*"` to the root `workspaces` array so the studio resolves honestly instead of relying on hoisting. (After the D4 rename, use the new path.)

**Done when:** a clean `npm install` resolves the studio purely from its own manifest; no undeclared imports remain.

### B3. Normalize the `three` peer range

- 19 packages pin `>=0.180.0 <0.188.0`.
- 9 early packages declare only `>=0.180.0`: `bundle-sun`, `bundle-terrain`, `generator-cube`, `generator-grass`, `generator-pebbles`, `generator-scatter`, `generator-sky`, `generator-sky-atmosphere`, `generator-tree`.
- Root and studio use `^0.180.0`.

ADR-020 documents the `<0.188.0` constraint.

**Approach:** change all 9 to `>=0.180.0 <0.188.0`; keep root/studio at `^0.180.0` (that is the installed dev version, separate from the peer constraint).

**Done when:** `grep -h '"three": ">=' packages/*/package.json | sort -u` returns exactly one value.

### B4. Typecheck the studio in `verify`

`examples/cube` has no `tsconfig.json` and is not in `tsconfig.build.json`, so `npm run verify` does **not** typecheck the studio — Vite only transpiles it. The M8 closeout mentions a "separate strict type-check" that is not wired anywhere.

**Approach:** add `examples/cube/tsconfig.json` (extending `tsconfig.base.json`, bundler resolution, `noEmit`), add a `typecheck:studio` script, and chain it into `verify`. Expect to fix a handful of latent errors this surfaces.

**Done when:** `npm run verify` typechecks the studio; a type error in `main.ts` fails the gate.

### B5. Settle the build story (the unused `dist/`)

`tsc -b` emits `dist/` (JS + `.d.ts` + maps) into every package, but every package's `"main": "./src/index.ts"` means `dist` is never consumed — `build:types` is effectively a typecheck that also writes dead artifacts.

**Approach (recommended):** keep source-as-package (the current reality) and document `build:types` as "typecheck; `dist/` is a byproduct, not consumed." Optionally stop emitting JS and emit declarations only, or move `dist` out of the tree. Only switch to real builds (`main`/`exports` → `dist`) if ADR-009 extraction/publishing is actually pursued.

**Done when:** the relationship between `build:types`, `dist/`, and runtime resolution is unambiguous and documented in `AGENTS.md`.

---

## Track C — Boundary & lint robustness

### C1. Close the boundary-lint coverage gaps

The current `check-boundaries.mjs`:

- only checks `generator-` / `rig-` / `simulation-` / `effect-` prefixes for runtime imports — **not** `field-`, `bundle-`, `modulator-`, or `layer-`;
- does **not** forbid cross-definition imports (e.g. a generator importing another generator), even though `AGENTS.md` and the Author Guide require it ("never import another generator or field package").

**Approach:** apply the forbidden-import rule uniformly to all definition roles (every package except `contract` / `runtime` / `panel` / `project-store`), and forbid `@gen-stage/(generator|field|bundle|effect|rig|modulator|layer|simulation)-*` imports between definition packages. Derive the package list (B1) rather than enumerating prefixes.

**Done when:** a field importing the runtime, or a generator importing another generator, fails `lint:boundaries`.

### C2. (Optional) Replace the bespoke lint with a real tool

Regex-over-source is fragile. If stronger guarantees are ever wanted, `dependency-cruiser` is the best fit (expresses "package X may not import Y" as data, matching the project's data-first ethos); ESLint `import/no-restricted-paths` is the conventional alternative.

**Decision:** defer unless the bespoke script proves insufficient, to preserve R17 ("keep tooling minimal").

---

## Track D — Code organization (refactors)

### D1. Split `packages/contract/src/index.ts` (832 lines)

Currently mixes types with executable logic (`resolveVariation`, `migrateFile` + the migrations table, camera/transform resolution, seed/random helpers).

**Approach:** split into `types.ts`, `resolution.ts`, `migrations.ts`, `random.ts`, re-exporting all from `index.ts`. No public API change, so no saved-file or consumer impact.

**Done when:** `index.ts` is a thin re-export barrel; tests and `build:types` green.

### D2. Split `packages/runtime/src/index.ts` (1,363 lines)

Holds `DefinitionRegistry`, `PerformanceClock`, `AudioTransport`, `Stage`, `RuntimeFields`, and a ~1,000-line `CompositionRuntime`.

**Approach:** extract `CompositionRuntime` internals into cohesive modules (e.g. `element.ts`, `bindings.ts`, `score.ts`, `checkpoint.ts`, `rig.ts`, `effects.ts`) while keeping the public class and its method signatures intact; `index.ts` re-exports. The existing `effects.ts` / `score.ts` / `playback.ts` already follow this pattern — extend it.

**Done when:** `CompositionRuntime` has no private method implementations longer than a screen; all tests pass unchanged.

### D3. Split `examples/cube/src/main.ts` (3,244 lines)

The studio is one giant file: camera controls, transform gizmo, selection, history/undo, score editor wiring, recording, project store.

**Approach:** decompose into modules (`camera.ts`, `selection.ts`, `history.ts`, `scoring.ts`, `recording.ts`, `project.ts`) behind small controller interfaces, following the pattern already used by `panel/` and the `*-demo.ts` files. Pair with B4 so the refactor is typechecked as it happens.

**Done when:** `main.ts` is a bootstrap/wiring file; each concern has its own module; studio behavior and `verify` unchanged.

### D4. Rename `examples/cube` → `examples/studio` (or `apps/studio`)

"cube" is an M1 leftover; the folder is the full studio.

**Approach:** rename, then update every reference — `desktop/main.cjs` (serves `examples/cube/dist`), `scripts/prepare-desktop.mjs`, root `package.json` scripts (`vite --config examples/cube/…`), `vite.config.ts` input root, and `main.ts` demo-scene paths. Drive the checklist with `grep -rn "examples/cube\|cube-demo"`. Keep `generator-cube` untouched.

**Done when:** no stale `examples/cube` / `@gen-stage/cube-demo` references remain; `npm run demo` and `npm run desktop` both work.

### D5. Shared types for the desktop IPC boundary

`desktop/` is CommonJS and sits outside the TS graph, so the `preload.cjs` / `native-store.cjs` string-based IPC contract has no type safety.

**Approach:** add a tiny shared `.d.ts` (or a `desktop/ipc-types.ts` consumed as types only) describing the request/response surface, referenced from both sides.

**Done when:** renaming an IPC method is caught at typecheck rather than at runtime.

---

## Track E — Minor / optional

- **Prettier only** (no ESLint rules) for mechanical consistency — low risk, reversible.
- **Scope `"types": ["node"]`** out of browser packages (`panel`, `project-store`) so Node globals don't leak into them.
- **Versioning/changesets** before any real publish (ADR-009); not needed while private.
- **Tighten `contract`'s `unknown`** (`renderer` / `camera` / `root`) with a branded type or generics to catch boundary casts at compile time — nice-to-have, low priority.

---

## Suggested sequencing

| Phase | Items | Rationale |
| --- | --- | --- |
| **1 — Foundation (low-risk)** | Documentation Reorganization Plan, B2, B3, B4, C1 | Independent, no behavior change, removes silent-failure classes |
| **2 — Structure** | B1, B5, D4 | Touches the build graph and paths; do after the foundation stabilizes |
| **3 — Refactors** | D1, D2, D3, D5 | Invasive; the studio typecheck (B4) is already in place to guard them |
| **4 — Optional** | C2, E | Defer until needed |

Phases 1–2 can be done incrementally and each leaves `npm run verify` green. Phases 3–4 are the larger lifts and are best scheduled one at a time.
