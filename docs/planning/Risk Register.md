# Risk Register

> **Status:** In progress.

## Scoring

Likelihood and impact are rated Low, Medium or High. Priority is the combination, read as a judgment, not arithmetic. Review the register at every milestone exit, and add new risks as they appear.

## Register

| ID | Risk | L | I | Early warning | Mitigation |
| --- | --- | --- | --- | --- | --- |
| R1 | Contract frozen too early and locks in mistakes | M | H | Workarounds appear in generators | Stay at `apiVersion 0` through M6; before freezing in M7, validate a representative effect path and runtime API-version enforcement (ADR-013). Keep a pain-point log. M0 already forced two changes: bundles and effect determinism |
| R2 | Contract grows into a large, tangled API | M | H | Each new generator adds a new contract feature | Require a real generator to justify each addition. Review size at M7 |
| R3 | Old code is harder to port than expected | M | M | Audit finds tangled logic or global state | Audit before building. Adjust size after M0. Port by rewriting behind parity tests, not by editing in place |
| R4 | Tree growth is stateful and breaks scrubbing | L | M | Tree can only be produced by stepping from zero | Audit result: growth is a deterministic seeded replay with `birth`/`death` years, and age is already a view. Port without globals; do not re-simulate for every age step |
| R5 | Wind simulation is stateful, not a pure field | L | L | The old wind has a grid or advected state | Audit result: `WindSystem.evaluate` is pure, with no persistent state. The real risk is the CPU/GPU split (R7), not state |
| R6 | Determinism leaks (unseeded randomness, wall-clock, floating point differences between machines) | H | M | Two runs of one score give different frames | Lint for forbidden calls. Frame-hash tests. Scope "identical" to one machine and browser |
| R7 | CPU and GPU wind samples disagree | H | M | Trees sway differently than grass | Confirmed in the audit: the GPU copy lacks gust temporality and vertical wind and differs on the boundary layer. Share one definition; numeric grid test in M2 |
| R8 | Three.js version drift breaks packages | M | M | A new Three.js release changes materials or shader chunks | Pin a supported peer range. Upgrade deliberately, run all demos as a visual regression suite |
| R9 | GLSL versus TSL deferred too long, forcing a rewrite | L | M | Several shading layers exist when the choice is made | Resolved in M0: ADR-010 option C, neutral interface with GLSL first. Keep the layer helper from leaking GLSL into the contract |
| R10 | Performance ceiling too low for intended scenes | M | H | Grass at target count drops frames, especially with effects | Budget early. Add culling and LOD in the grass milestone. Measure with a fixed benchmark scene |
| R11 | Live recording drops frames or varies in quality | H | M | Recorded takes stutter | Live capture only for v1 at 1080p60 WebM (ADR-018). Benchmark the reference machine; plan the offline path before scores |
| R12 | Browser APIs limit long, high-resolution renders | M | M | Memory growth or tab throttling during offline render | Chunked encoding. Keep the recorder behind an interface so a desktop shell can replace it |
| R13 | File System Access API behavior changes or is blocked | L | M | Permission prompts or failures | `ProjectStore` interface with a download-and-import fallback |
| R14 | Saved work becomes unreadable after format changes | M | H | A file fails to load after an update | Versioned formats, migration chain, permanent fixtures, backup before save, preserve unknown keys |
| R15 | Variation overrides break when the base changes | M | M | Warnings about missing targets pile up | Keep orphaned overrides instead of deleting. Show them in the studio |
| R16 | Resource leaks when swapping compositions | H | M | GPU memory grows while switching scenes | Resource tracker in the context. Dispose tests. A leak check in every demo |
| R17 | Monorepo tooling overhead slows a solo developer | M | M | More time on config than on generators | Keep tooling minimal. Add packages only when needed. Consolidate if it hurts |
| R18 | Scope creep turns the studio into a general editor | H | M | Requests for timelines, node graphs or asset tools | Non-goals list. Check each new feature against it |
| R19 | The auto-generated panel cannot express some controls (curves, vectors, grouped layers) | M | M | Hand-built UI starts to appear for one generator | Include curve and group types in the schema early. Allow custom control hooks as a last resort |
| R20 | Documentation rots and no longer matches the code | H | M | Docs mention things that no longer exist | Generate reference from TSDoc. Examples double as tests. Review docs at each milestone exit |
| R21 | Capability resolution is too clever and hard to debug | M | M | Mysterious load failures | Clear error messages naming the missing capability and who required it. A resolved-graph debug view |
| R22 | Generation blocks the main thread (large trees or forests) | M | M | The page freezes during regeneration | Move generation to a worker behind the same interface, which is possible because generation is pure |
| R23 | Postprocessing library incompatibility or abandonment | L | M | Dependency lags behind Three.js | Effect contract hides the library. Replacement is possible (ADR-011) |
| R24 | Loss of momentum on a long solo project | H | H | Milestones slip, or a long gap appears | Every milestone ends in a demo. Keep milestones small. Always leave the repo in a runnable state |
| R25 | WebGL context loss or driver quirks | L | M | Black canvas after sleep or GPU reset | Handle context loss and restore. Test resume after sleep |
| R26 | A non-deterministic effect silently enters a scored render | M | H | Datamosh looks fine live and is then used in an offline take | `deterministic: false` on the effect; runtime refusal and a clear studio warning (ADR-017) |
| R27 | The sand deferral weakens desert parity | M | M | The ported desert looks empty compared with the capture | Agree parity at terrain/sky/sun/wind; add a stateless GPU lookalike only if needed (ADR-019) |
| R28 | Bundle lifecycle bugs (double create, wrong order, leaked members) | M | M | Sun disk appears but `field.sun` is unresolved; dispose leaves a member | Create fields before generators; one owner for all members; bundle leak test and one-element demo in M2 |
| R29 | Professional studio UI rework regresses selection, scoring or persistence | M | M | A queried DOM ID disappears, the inspector leaks another role's controls, or score edits stop persisting | Typed selection driven from one state; hierarchy and inspector derive titles/roles from the registry; the live score draft re-evaluates from cached inputs with debounced autosave that keeps the first-save and changed-on-disk confirms; `queryStudioElements` fails fast on a missing ID. Resolved: all phases shipped with `npm run verify` green and the old flat control list removed |

## Top risks to watch first

These five have the highest combination of likelihood and impact, and the earliest chance to be detected.

1. **R24, momentum.** The best defense is small milestones with visible results.
2. **R14, saved work unreadable.** Build versioning and migration into the first file format, not later.
3. **R7, CPU/GPU wind divergence.** It is already real in the source; one definition and a numeric test settle it.
4. **R26, non-deterministic effects.** Datamosh must not leak into offline/scored rendering.
5. **R1, R2 and R28, contract mistakes and bundle lifecycle.** Accept churn at version 0, keep the pain-point log, and test the bundle as a whole.

## Review process

- At every milestone exit: re-rate each risk, close the ones that are resolved, and add what was learned.
- When a risk occurs: record what happened, what it cost, and whether the mitigation worked.
- When a mitigation is added: link it to a decision record, so the reasoning survives.

## Assumptions the plan depends on

- The old experiments run and can be observed. The M0 captures came from `Three-World` and `parametric-tree` served locally in Chromium.
- Chromium on a capable desktop is the target.
- One person is the only user, so there is no support or compatibility burden beyond your own saved files.
- The target output is fixed at 1920×1080, 60 fps, WebM/VP9 + Opus, 30–180 seconds (ADR-018). The offline path is still undecided.
