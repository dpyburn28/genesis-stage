# Gen-Stage — Map of Content

An index of the project docs, grouped by purpose. If you are new, follow one of the reading paths first; the sections below are for looking things up.

## Reading paths

**New to the project**

1. [Creative Brief](Creative%20Brief.md) — what it is and who it is for
2. [Manifesto](Manifesto.md) — the beliefs behind the design
3. [Non-Goals](Non-Goals.md) — what it deliberately is not
4. [Architecture Overview](Architecture%20Overview.md) — how the pieces fit

**Before writing code**

1. [Contract Spec](Contract%20Spec.md) — what a definition must look like
2. [File Format Spec](File%20Format%20Spec.md) — how saved work is stored
3. [Generator Author Guide](Generator%20Author%20Guide.md) — how to build one
4. [Definition of Done](Definition%20of%20Done.md) — when it counts as finished

**Planning and review**

1. [Roadmap With Milestones](Roadmap%20With%20Milestones.md) — M0–M9, the gates and the [audio implementation plan](Roadmap%20With%20Milestones.md#audio-implementation-plan)
2. [Risk Register](Risk%20Register.md) — what could go wrong and what to watch
3. [Generator Audit](Generator%20Audit.md) — the real port targets and findings
4. [M0 Findings](M0%20Findings.md) — the one-page audit result and port map
5. [Versatile Sky and Atmosphere Implementation Plan](Versatile%20Sky%20and%20Atmosphere%20Implementation%20Plan.md) — implementation plan for the sky idea in progress

## Documents

### Vision and scope

- **[Creative Brief](Creative%20Brief.md)** — pitch, audience, experience goals, v1 scope and success criteria.
- **[Manifesto](Manifesto.md)** — the seven beliefs, from "we build instruments" to "built to last", plus the principles in brief.
- **[Non-Goals](Non-Goals.md)** — thirteen things the project will not become, each with its reason.

### Architecture

- **[Architecture Overview](Architecture%20Overview.md)** — package shape, roles, the generate/render split, frame loop, parameter resolution, capability resolution and storage interfaces.
- **[Architecture Decisions Record](Architecture%20Decisions%20Record.md)** — nineteen ADRs with status, context, decision and consequences; includes what is still open.
- **[Contract Spec](Contract%20Spec.md)** — definition envelope, parameter schema, role interfaces, context, lifecycle and the rules every package follows.
- **[File Format Spec](File%20Format%20Spec.md)** — JSON envelopes for preset, composition, variation, score and take; project folder layout; versioning and migration policy.

### Building and shipping

- **[Generator Author Guide](Generator%20Author%20Guide.md)** — step-by-step from choosing roles to verifying in the studio, with a worked pebbles example and common mistakes.
- **[Generator Audit](Generator%20Audit.md)** — the audit template and real audits of wind, grass, dune terrain, sand, sun, skies, dither, datamosh and tree, with a port map and sequence.
- **[M0 Findings](M0%20Findings.md)** — the one-page M0 demo: what the audit changed, the decisions, the port map and the next milestone.
- **[Reference captures](reference/README.md)** — original-code screenshots for grass, desert and tree, with capture settings and caveats.
- **[Definition of Done](Definition%20of%20Done.md)** — checklists for a generator, a contract change, a format change and a milestone; maturity levels and red flags.
- **[Generator Ideas](Generator%20Ideas.md)** — candidate generators and the status of implemented ideas.
- **[Water and Oceans Implementation Plan](Water%20and%20Oceans%20Implementation%20Plan.md)** — water surface design, field integration, milestones and verification.
- **[Versatile Sky and Atmosphere Implementation Plan](Versatile%20Sky%20and%20Atmosphere%20Implementation%20Plan.md)** — comprehensive sky design, dynamic controls, compatibility and verification.
- **[Rock Formations Implementation Plan](Rock%20Formations%20Implementation%20Plan.md)** — implemented scope, placement, geometry, milestones and verification for rock formations.
- **[Fog Banks Implementation Plan](Fog%20Banks%20Implementation%20Plan.md)** — implemented schema, render approach, milestones and verification for fog banks.
- **[Roadmap With Milestones](Roadmap%20With%20Milestones.md)** — ten milestones, follow-up work including the [audio implementation plan](Roadmap%20With%20Milestones.md#audio-implementation-plan), exit criteria and gates.
- **[Risk Register](Risk%20Register.md)** — twenty-eight risks scored by likelihood and impact, with early warnings, mitigations and the top five to watch.

### Vocabulary

- **[Glossary](Glossary.md)** — the settled terms, the words they replace, and the reasons the replacements stick.

## Open decisions

- [ADR-011: Effect stack library](Architecture%20Decisions%20Record.md#adr-011-build-the-effect-stack-on-an-existing-library) — build on postprocessing (proposed).
- [ADR-012: Recording path](Architecture%20Decisions%20Record.md#adr-012-recording-path) — live capture in v1; offline path undecided.

**Settled in M0:** [ADR-010](Architecture%20Decisions%20Record.md#adr-010-shader-authoring-approach-glsl-injection-or-tsl) option C (GLSL first, neutral interface), [ADR-016](Architecture%20Decisions%20Record.md#adr-016-one-element-can-activate-a-multi-role-bundle) multi-role bundles, [ADR-017](Architecture%20Decisions%20Record.md#adr-017-stateful-effects-declare-non-determinism) non-deterministic effects, [ADR-018](Architecture%20Decisions%20Record.md#adr-018-target-output-for-v1) target output, [ADR-019](Architecture%20Decisions%20Record.md#adr-019-sand-particles-are-deferred-past-v1) sand deferral.

## Status at a glance

- **Contract:** draft at `apiVersion 0`; keep it through M6 and freeze in M7 only after the effect path and API-version enforcement are validated (ADR-013).
- **Seeds:** the composition seed and the element's `seed` parameter resolve to the seed passed to `generate`.
- **Targets:** variations, bindings and scores address entries by id as `<id>.<param>`.
- **Bundles:** one element can activate `sun` + `field.sun` or `terrain` + `field.height` with one schema and one seed (ADR-016).
- **Determinism:** dither is deterministic; datamosh is live-only and declares `deterministic: false` (ADR-017). The original sand simulation is deferred (ADR-019).
- **File formats:** version 1 for every format, with migrations from the first release.
- **Post-M5 gate:** keep `apiVersion 0` through M6; freeze in M7 only after an effect contract slice and runtime API-version enforcement (ADR-013).
- **Roadmap:** M0–M6 are complete; next is M7, the contract freeze.
- **Recording:** live capture only in v1 at 1920×1080, 60 fps, WebM/VP9 + Opus, 30–180 seconds (ADR-018); offline path undecided.
- **Platform:** Chromium on a capable desktop, built for a single author.
