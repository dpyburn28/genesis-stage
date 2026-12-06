# Gen-Stage docs

The project's documentation, grouped by life cycle so sources of truth are easy to find. Start with a reading path; use the sections below to look things up.

## Reading paths

**New to the project**

1. [Creative Brief](vision/Creative%20Brief.md) — what it is and who it is for
2. [Manifesto](vision/Manifesto.md) — the beliefs behind the design
3. [Non-Goals](vision/Non-Goals.md) — what it deliberately is not
4. [Architecture Overview](architecture/Architecture%20Overview.md) — how the pieces fit

**Before writing code**

1. [Contract Spec](architecture/Contract%20Spec.md) — what a definition must look like
2. [File Format Spec](architecture/File%20Format%20Spec.md) — how saved work is stored
3. [Generator Author Guide](architecture/Generator%20Author%20Guide.md) — how to build one
4. [Definition of Done](architecture/Definition%20of%20Done.md) — when it counts as finished

**Planning and review**

1. [Roadmap With Milestones](planning/Roadmap%20With%20Milestones.md) — milestones, gates and exit criteria
2. [Risk Register](planning/Risk%20Register.md) — what could go wrong and what to watch
3. [Generator Ideas](planning/Generator%20Ideas.md) — candidate generators and their status
4. [Generator Audit](records/Generator%20Audit.md) — the real port targets and findings
5. [M0 Findings](records/M0%20Findings.md) — the one-page audit result and port map

## Architecture — current sources of truth

- **[Architecture Overview](architecture/Architecture%20Overview.md)** — package shape, roles, the generate/render split, frame loop, parameter resolution, capability resolution and storage interfaces.
- **[Architecture Decisions Record](architecture/Architecture%20Decisions%20Record.md)** — the ADRs with status, context, decision and consequences.
- **[Contract Spec](architecture/Contract%20Spec.md)** — definition envelope, parameter schema, role interfaces, context, lifecycle and the rules every package follows.
- **[File Format Spec](architecture/File%20Format%20Spec.md)** — JSON envelopes for preset, composition, variation, score and take; project folder layout; versioning and migration policy.
- **[Glossary](architecture/Glossary.md)** — the settled terms, the words they replace, and the reasons the replacements stick.
- **[Definition of Done](architecture/Definition%20of%20Done.md)** — checklists for a generator, a contract change, a format change and a milestone; maturity levels and red flags.
- **[Generator Author Guide](architecture/Generator%20Author%20Guide.md)** — step-by-step from choosing roles to verifying in the studio, with a worked pebbles example and common mistakes.

## Vision — orientation

- **[Creative Brief](vision/Creative%20Brief.md)** — pitch, audience, experience goals, v1 scope and success criteria.
- **[Manifesto](vision/Manifesto.md)** — the seven beliefs, from "we build instruments" to "built to last", plus the principles in brief.
- **[Non-Goals](vision/Non-Goals.md)** — the things the project deliberately will not become, each with its reason.

## Planning — living process

- **[Roadmap With Milestones](planning/Roadmap%20With%20Milestones.md)** — milestones, follow-up work including the [audio implementation plan](planning/Roadmap%20With%20Milestones.md#audio-implementation-plan), exit criteria and gates.
- **[Risk Register](planning/Risk%20Register.md)** — risks scored by likelihood and impact, with early warnings, mitigations and the top five to watch.
- **[Generator Ideas](planning/Generator%20Ideas.md)** — candidate generators and the status of implemented ideas.
- **[3D Model Generators Plan](planning/3D%20Model%20Generators%20Plan.md)** — the in-progress plan for imported, rigged model generators (one bespoke package per model), starting with `generator-default-man`.
- **[Visual and Weather Packages Plan](planning/Visual%20and%20Weather%20Packages%20Plan.md)** — the planned batch of generators, effects, layers, fields and simulations across the visual and weather themes.

## Records — historical and completed

- **[M0 Findings](records/M0%20Findings.md)** — the one-page M0 demo: what the audit changed, the decisions, the port map and the next milestone.
- **[Generator Audit](records/Generator%20Audit.md)** — the audit template and real audits of wind, grass, dune terrain, sand, sun, skies, dither, datamosh and tree, with a port map and sequence.
- **[Desert Terrain Overhaul Plan](records/Desert%20Terrain%20Overhaul%20Plan.md)** — the completed high-fidelity rework of the `terrain`/`field.height` bundle: layered gradient-noise dune field, angle-of-repose slip faces, re-scoped schema, and sun-keyed shading.
- **[Foundational Role Packages Plan](records/Foundational%20Role%20Packages%20Plan.md)** — the plan for lighting rigs, modulators, shading layers, fields and effects.
- **[Fog Banks Implementation Plan](records/Fog%20Banks%20Implementation%20Plan.md)** — implemented schema, render approach, milestones and verification for fog banks.
- **[Rock Formations Implementation Plan](records/Rock%20Formations%20Implementation%20Plan.md)** — implemented scope, placement, geometry, milestones and verification for rock formations.
- **[Versatile Sky and Atmosphere Implementation Plan](records/Versatile%20Sky%20and%20Atmosphere%20Implementation%20Plan.md)** — comprehensive sky design, dynamic controls, compatibility and verification.
- **[Water and Oceans Implementation Plan](records/Water%20and%20Oceans%20Implementation%20Plan.md)** — water surface design, field integration, milestones and verification.
- **[Water and Ocean Overhaul Plan](records/Water%20and%20Ocean%20Overhaul%20Plan.md)** — the completed high-fidelity rework of `water-ocean`: seeded Gerstner spectrum, `field.waterHeight` bundle member, depth/absorption shading, procedural reflection and shallow-water translucency.
- **[Documentation Reorganization Plan](records/Documentation%20Reorganization%20Plan.md)** — the completed plan that established this life-cycle layout.
- **[Structural Refinement Plan](records/Structural%20Refinement%20Plan.md)** — the completed tooling, boundary and code-organization plan; C2 and optional Track E remain deferred.
- **[Professional Studio UI Plan](records/Professional%20Studio%20UI%20Plan.md)** — the completed phased plan for the professional studio shell: typed selection, hierarchy tree, role-aware inspector, and integrated live score workspace.

## Visual references

- **[Reference captures](reference/README.md)** — original-code screenshots for grass, desert and tree, with capture settings and caveats. These are parity targets, not Gen-Stage output.
- **[Gen-Stage captures](captures/README.md)** — fixed-seed captures of the water, fog, rock and sky packages, with settings and caveats.

## Maintaining these docs

Documents are grouped by life cycle and each carries a `> **Status:**` header:

- **Architecture** — living sources of truth. Keep them accurate as the code changes; status is "Current".
- **Planning** — in-progress process (roadmap, risks, ideas). Update as work moves.
- **Records** — completed plans and historical audits. Status is "Completed / Implemented" or "Historical record".
- **Vision** — read-once orientation. Stable; flag it as a snapshot if scope shifts.

When you do work, update the docs it touches:

- **Add a definition package** — write its package README, register it in `apps/studio/src/definitions.ts`, and add it to the root README's "What's built" summary.
- **Complete a milestone** — update the Roadmap status, re-rate the Risk Register, and revise any architecture doc the milestone changed.
- **Change the contract or file format** — update the Contract Spec / File Format Spec, the relevant ADR, and the Generator Author Guide together.
- **Finish a plan** — move it from `docs/planning/` to `docs/records/` and fix the links in this index.

When you add a new doc, place it by life cycle, give it a `> **Status:**` header, and link it from the relevant section above. Before finishing, check that `docs/` links resolve.
