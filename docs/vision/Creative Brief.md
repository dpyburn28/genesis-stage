# Creative Brief: [Working title]

> **Status:** Historical v1 scope snapshot.

**One-line pitch:** A studio for composing procedural natural scenes in Three.js, tuning them live, and recording them as performances.

**Purpose:** To make procedural generation expressive and reusable. Today, grass fields, tree growth, and wind live as isolated experiments. This project turns them into interchangeable generators that share one world, so a new scene takes minutes to compose instead of a new codebase.

**Audience:** One person: the author, as both generator-builder and performer. The design bar is longevity and craft, not mass adoption.

## What it is

- A studio where generators, fields, effects, and modulators are placed as elements in a composition
- A library of independently usable packages (grass, tree, wind...), each shipping with its own demo
- A recording tool that captures a composition as a performance, saved as a take

**Experience goals:** Tweaking should feel like playing an instrument: immediate, continuous, no rebuilds. Output should feel organic and alive (wind, growth, drift) rather than mechanical. Starting a new generator should feel easy.

## Principles

- **Generators never know about the studio.**
- **Everything is data:** parameters, presets, and compositions are versioned, human-readable files.
- **Determinism:** same seed and score give the same frames.
- **Saved work outlives code,** so migrations are mandatory.
- **Small contract, strict boundaries.**

**Scope (v1):** Contract, runtime, parameter panel, wind, dune terrain, sun, grass, tree, temperate and desert skies, dither, live-only datamosh, preset save/load to a project folder, and live recording at 1920×1080, 60 fps, WebM.

**Not in v1:** Scores and automation, offline rendering, simulations (including the original sand particles), an editor timeline, sharing.

**Success looks like:** Adding a grass field and a tree to a scene takes under ten lines, a new generator can be built without touching the studio, and a performance recorded today still opens in five years.

**Open decisions:** offline rendering path, the effect-stack library, and when to split packages into separate repos. The layer interface and first GLSL backend are settled (ADR-010); the target output is settled (ADR-018).
