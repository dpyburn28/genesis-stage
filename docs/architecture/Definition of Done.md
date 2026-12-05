# Definition of Done

> **Status:** Current (apiVersion 1).

## How to use this document

A piece of work is done only when every applicable item is checked and you can show the evidence. "Mostly done" is not done. When an item truly does not apply, write n/a with a one-line reason, so skipping is a decision and not an accident.

There are four checklists, because four different things get delivered: a generator (or other definition), a contract change, a file format change, and a milestone. A short list of maturity levels follows, so unfinished work can still be labeled honestly.

## A. Definition of done: generator

### Contract compliance

- [ ] Declares `apiVersion`, `id`, `title`, `version` and `schema`, plus `provides` and `requires` wherever it provides or needs a capability
- [ ] Imports only the contract and three (peer dependency). Boundary lint passes
- [ ] No `Date.now`, `performance.now` or `Math.random` in generation or update. Lint passes
- [ ] Randomness uses only the resolved `seed` argument and `services.random`/`ctx.random`, never `params.seed`
- [ ] Optional requirements have a working fallback

### Structure

- [ ] Pure `generate` step with no Three.js or DOM
- [ ] Separate `create` step that owns its resources
- [ ] Public API limited to the exports in `index.ts`

### Parameters

- [ ] Every parameter has type, range, default and cost tag
- [ ] Cost tags verified: a uniform parameter never regenerates, a regenerate parameter always does
- [ ] Defaults produce a good-looking result
- [ ] A seed parameter exists if there is any randomness

### Presets

- [ ] At least three presets that look clearly different
- [ ] All presets validate against the schema (tested)

### Correctness

- [ ] Determinism test: same params and seed give identical data
- [ ] Generation unit tests run in Node
- [ ] Dispose test shows no leaked geometry, materials or textures after create then dispose, repeated several times
- [ ] Works with each optional field absent
- [ ] Works alongside at least one other generator in a shared composition

### Performance

- [ ] Stated limits recorded (maximum count, frame rate on the reference machine)
- [ ] Per-frame CPU work is near zero for GPU-driven parts
- [ ] Regeneration time recorded, and acceptable for interactive tuning

### Demo and parity

- [ ] Demo runs with one command and uses only runtime, panel and the generator
- [ ] A fixed-seed reference capture or screenshot is stored
- [ ] For ported work: visual parity with the original reference capture, within an agreed tolerance

### Documentation

- [ ] README with purpose, roles, provides and requires, parameter table, example, known limits
- [ ] TSDoc on every public export
- [ ] Decision notes for any non-obvious choice
- [ ] Changelog entry
- [ ] Any documentation added under `docs/` carries a `> **Status:**` header and is linked from `docs/README.md`

### Studio check

- [ ] Registers with no studio changes beyond the registration line
- [ ] Panel shows all parameters correctly
- [ ] Preset save and load round trip works
- [ ] Appears in a saved composition that reloads correctly after a restart

## A2. Additions by role

### Field

- [ ] CPU sampler and shader chunk agree numerically (tested on a grid of points and times)
- [ ] Pure function of position and time, or its state is replayable
- [ ] Capability name documented

### Modulator

- [ ] Output is a pure function of time, so scrubbing works
- [ ] Output range documented and bounded

### Effect

- [ ] Enable, disable and mix amount work without artifacts
- [ ] Order sensitivity documented (what must come before or after it)
- [ ] Works at several resolutions and aspect ratios
- [ ] Cost per frame measured at the target resolution
- [ ] Declares `deterministic: false` if it reads previous frames; a non-deterministic effect is documented as live-only and is refused in offline/scored rendering

### Bundle

- [ ] One element activates every role member with one schema and one resolved seed
- [ ] Field members are created before generator members that require them
- [ ] `setParams` fans out to the members that use the parameter
- [ ] `dispose` frees every member; the leak test covers the whole bundle
- [ ] A preset targeting the bundle applies to all members
- [ ] Targets remain `<elementId>.<param>`; the bundle adds no target prefix

### Shading layer

- [ ] Declares its hook and blend mode
- [ ] Does not break lighting or shadows on the host material
- [ ] Verified stacked with at least one other layer
- [ ] Works on both instanced and regular meshes, or states that it does not

### Rig

- [ ] Deterministic from time and seed
- [ ] Does not fight another rig, or declares how conflicts resolve

## B. Definition of done: contract change

- [ ] A real generator needed it, and the pain-point log entry is linked
- [ ] Added to the contract spec, with a reason in a decision record
- [ ] Types, runtime behavior and the author guide updated together
- [ ] Every existing generator still compiles and passes its tests
- [ ] Breaking changes: `apiVersion` considered, and migration plan written
- [ ] Not larger than needed: the smallest version that solves the need
- [ ] Glossary updated if a term was introduced

## C. Definition of done: file format change

- [ ] Change is additive (no version bump) or breaking (version bumped)
- [ ] Breaking: a migration function from the previous version, with a fixture test using a real saved file
- [ ] Old fixtures for every previous version still open and migrate cleanly
- [ ] Unknown keys survive an open and save round trip
- [ ] Backup written before saving a migrated file
- [ ] A file with a newer version opens read-only with a clear message
- [ ] Format spec and decision record updated
- [ ] Example files updated

## D. Definition of done: milestone

- [ ] Every exit criterion in the roadmap is met, with evidence
- [ ] The milestone demo runs from a clean checkout with documented commands
- [ ] All tests pass. Boundary lint passes. No leak regressions
- [ ] Docs affected by the milestone are current (glossary, architecture, contract, format, author guide), and `docs/README.md` links and status headers are up to date
- [ ] Pain-point log reviewed and updated
- [ ] Risk register re-rated, with new risks added and resolved ones closed
- [ ] Decision records updated for anything decided
- [ ] The repository is in a runnable state, and a short note records what comes next

## E. Maturity levels

Use these labels in the package README, so incomplete work is honest instead of pretending to be done.

| Level | Meaning | Minimum |
| --- | --- | --- |
| Sketch | Experiment, not yet ported | Runs. Audited |
| Experimental | Ported, may change without notice | Contract rules met. Schema, determinism and dispose tests pass. Demo runs |
| Usable | Fine for compositions you care about | Full generator checklist met. Presets, docs, studio check done |
| Stable | Saved work depends on it | Usable, plus: parameter names frozen or migrated, `apiVersion 1` or later, regression capture in place |

A generator may only appear in a composition that you intend to keep once it is at least **Usable**.

## F. Verification commands

Use the root scripts so that "done" can be checked consistently:

- `test`: unit tests, including determinism and schema
- `lint:boundaries`: import and forbidden-call checks across every package
- `check:workspace`: verifies composite package tsconfigs and `tsconfig.build.json` stay in sync
- `typecheck:studio`: strict `noEmit` typecheck for `apps/studio`
- `typecheck:desktop`: `checkJs` typecheck for the desktop IPC surface
- `demo`: runs the demo
- `build:types`: `noEmit` typechecks every package source through `tsconfig.typecheck.json`; packages resolve from `src/`
- `build:desktop-assets`: force-builds the Vite studio bundle
- `build`: runs the production TypeScript and Vite builds
- `desktop`: prepares stale assets and launches the Electron development shell
- `desktop:package`: force-builds and packages the experimental macOS desktop app

Run `npm run verify` as the standard check: it runs tests, boundary lint, the workspace check, studio and desktop typechecks, and the production build. If `verify` passes and the manual items are checked, the work is done.

Production TypeScript builds exclude `*.test.ts` and `*.test.tsx`; they are
compiled by the test runner only. When adding a workspace package, add its
composite `tsconfig.json` path to `tsconfig.build.json`; `check:workspace` fails
if that list and the package set drift apart.

## G. Red flags: work that is not done

- A parameter that does nothing, or whose cost tag is a guess
- A demo that needs extra setup the generator did not declare
- A hard-coded value in the code that should be a parameter
- A TODO in generation, disposal or schema code
- A preset that only works with a particular hidden state
- A change that required a studio edit other than registration
- Documentation that describes the plan instead of what exists
