# Gen-Stage

Gen-Stage is a contract-driven generator system for building generative scenes. Definition
packages — generators, fields, effects, rigs, modulators, shading layers, simulations and
bundles — implement a shared contract and run in one studio, with seeded/deterministic
generation, saved compositions, scores and offline rendering.

## Quickstart

```bash
npm install
npm run demo      # studio at http://localhost:5173
npm run verify    # test + lint + typechecks + build
```

Standalone demo pages (for example `/sky.html`, `/water.html`, `/birds.html`) run from the
same studio server.

## Documentation

The source of truth lives in [`docs/`](docs/README.md), grouped by life cycle. Start with the
[docs index](docs/README.md); milestone status lives in the
[Roadmap](docs/planning/Roadmap%20With%20Milestones.md).

- [`docs/architecture/`](docs/architecture/) — current specs: architecture, ADRs, contract, file format, glossary, author guide, definition of done
- [`docs/planning/`](docs/planning/) — living process: roadmap, risk register, generator ideas
- [`docs/records/`](docs/records/) — completed plans and historical audits
- [`docs/vision/`](docs/vision/) — creative brief, manifesto, non-goals

## What's built

- **Contract & runtime:** `contract` (types, schema, migrations), `runtime` (stage, clock, composition, scoring, recording), `panel` (schema-driven controls), `project-store` (browser/desktop storage).
- **Generators:** grass, tree, wildflowers, rain, fireflies, fog banks, water/ocean, rock formations, flocking birds, sky, sky-atmosphere, scatter, pebbles, orbit dots, sprout patch, cube, and default man (an imported, rigged model).
- **Fields & bundles:** wind, turbulence, density; sun and terrain bundles.
- **Effects:** dither, datamosh, color grade, bloom.
- **Rigs, modulators, layers, simulations:** orbit / path / drift / three-point / ambient-hemi rigs, noise and envelope modulators, snow / emissive-pulse / color-tint layers, sand simulation.

Every definition owns its Three.js resources, is deterministic from a resolved seed, and
registers in [`apps/studio/src/definitions.ts`](apps/studio/src/definitions.ts).

## Desktop shell (experimental)

The Electron shell reuses the studio and project formats with a native project-folder picker.
Run it with `npm run desktop`, or build an unpacked macOS app with `npm run desktop:package`
(written to `desktop-dist/`; unsigned and not notarized). Project access stays in the main
process, which rejects symlinks and path escapes. Offline exports use the silent WebCodecs
path; non-silent audio and native FFmpeg encoding are not included.

## Verification

```bash
npm run verify
```

`verify` is the standard check: it runs tests, boundary lint, the workspace-consistency check,
studio and desktop typechecks, and the production build. Package sources resolve from `src/`;
production TypeScript excludes `*.test.ts`, which Vitest discovers separately. See
[`AGENTS.md`](AGENTS.md) for workspace rules and how to add a package.
