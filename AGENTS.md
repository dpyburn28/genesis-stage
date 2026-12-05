# AGENTS.md

## Repository shape

Gen-Stage is a contract-driven generative-scene system in an npm-workspaces monorepo.

- `packages/contract` — types, parameter schema, seed resolution, file migrations. Must not import Three.js.
- `packages/runtime` — `CompositionRuntime`, `Stage`, `DefinitionRegistry`, effects, scoring, recording.
- `packages/panel` — schema-driven controls.
- `packages/project-store` — browser/desktop project storage.
- `packages/{generator,field,bundle,effect,rig,modulator,layer,simulation}-*` — one definition package each.
- `apps/studio` — the studio app, standalone demo pages, and JSON fixtures. Not part of the TypeScript project build.
- `apps/` holds consumer applications and demos; `packages/` holds libraries and definitions.
- `desktop/` — Electron main/preload/native store, written as CommonJS.

Dependency direction: definitions → `contract` (+ Three.js peer); `runtime` → `contract`; `panel` → `contract`; studio → all. Every definition package (generator, field, bundle, effect, rig, modulator, layer, simulation) must never import `runtime`, `panel`, or `studio`, or another definition package; tests may import the runtime.

## Commands

```bash
npm install
npm run demo          # Vite studio at http://localhost:5173
npm test              # all Vitest tests
npm test -- packages/generator-grass/src/index.test.ts  # single test file
npm run lint:boundaries
npm run check:workspace  # package tsconfig <-> tsconfig.build.json consistency
npm run typecheck:studio # strict noEmit typecheck for apps/studio
npm run typecheck:desktop # checkJs typecheck for the desktop IPC surface
npm run build:types   # noEmit typecheck of every package source
npm run build         # build:types then Vite studio bundle
npm run verify        # test -> lint:boundaries -> check:workspace -> typecheck:studio -> typecheck:desktop -> build
npm run desktop       # build stale assets, then launch Electron
npm run desktop:package  # unsigned macOS app directory in desktop-dist/
```

There is no CI or pre-commit hook. `lint:boundaries` is the only lint; there is no ESLint/Prettier config or codegen step.

`build:types` exists to typecheck the workspace and uses `tsconfig.typecheck.json` with `noEmit`, so it writes nothing. Every package resolves through `"main": "./src/index.ts"`; `dist/` is not consumed at runtime or import time. Keep source-as-package until ADR-009 publishing/extraction is actually pursued; then `main`/`exports` would need to move to `dist`.

## Adding or changing a definition package

To include a package in the build:

1. Give it a `tsconfig.json` extending `../../tsconfig.base.json` with `composite: true`.
2. Add its path to `tsconfig.build.json`. `npm run check:workspace` fails if a composite package is missing from the build or the build references a non-composite package.
3. If the studio imports it, add the workspace dependency to `apps/studio/package.json` and register it in `apps/studio/src/definitions.ts`. Studio registration is static; there is no plugin discovery.
4. If it gets a new standalone `.html` demo, add that file to `rollupOptions.input` in `apps/studio/vite.config.ts`.

Package entrypoints are TypeScript source (`"main": "./src/index.ts"`). Import workspace packages by name; never import from `dist`. Only exports from `src/index.ts` are public.

## Contract rules that are easy to break

- `apiVersion` is `1`. The runtime rejects any other version.
- IDs are permanent. Generator IDs are bare (`grass`, `tree`); other roles are prefixed (`field.wind`, `effect.bloom`, `rig.orbit`, `layer.frost`).
- Every schema parameter needs an accurate `effect`: `regenerate`, `rebuild`, or `uniform`. `uniform` values must never trigger regeneration.
- `generate()` is pure: no Three.js, DOM, clock, or unseeded randomness. Use the resolved `seed` argument with `services.random(seed)`, never `params.seed`.
- `create()` owns its Three.js resources and must dispose them. Put per-frame work in shaders/`update`, not in CPU geometry rebuilds.
- Optional field requirements must have fallbacks. Read fields through `ctx.fields` / `services.fields`; never import another generator or field package.
- A multi-role element (visible object plus field) uses `defineBundle`, not two elements.
- Effects that use feedback must declare `deterministic: false`; the runtime refuses them for offline/scored rendering.

`packages/*/src` also rejects `Date.now`, `performance.now`, and `Math.random` in boundary lint. Use `ctx.time` and `ctx.random(seed)` / `services.random(seed)`.

Package code is compiled with `erasableSyntaxOnly`: avoid enums, namespaces, and constructor parameter properties there.

## Studio and test gotchas

- `apps/studio` has its own `tsconfig.json` and `npm run typecheck:studio`, wired into `npm run verify`. Vite only transpiles it, so run the typecheck when changing studio code.
- Production TypeScript excludes `*.test.ts`; `npm run build` does not typecheck test files. Vitest discovers them separately at the repository root.
- Package tests run in Node and should stay DOM/WebGL-free. The common pattern is `new CompositionRuntime(registry, scene, new THREE.Camera(), null)`.
- Composition, score, and preset fixtures live in `apps/studio/public/*.json`.
- Desktop project access is mediated by `desktop/native-store.cjs` in the Electron main process; it rejects symlinks and path escapes. Do not move filesystem access into the renderer/preload.

## Documentation

`docs/README.md` is the index; read it before changing a spec. Docs are grouped by life cycle and every file carries a `> **Status:**` header:

- `docs/architecture/` — living sources of truth (architecture, ADRs, contract, file format, glossary, author guide, definition of done).
- `docs/planning/` — in-progress process (roadmap, risk register, generator ideas).
- `docs/records/` — completed plans and historical audits.
- `docs/vision/` — read-once orientation (creative brief, manifesto, non-goals).

Keep the docs you touch current as part of the work:

- Adding a definition package → package README, `apps/studio/src/definitions.ts`, and the root README summary.
- Completing a milestone → Roadmap status, Risk Register re-rate, and any affected architecture doc.
- Changing the contract or file format → Contract Spec / File Format Spec, the relevant ADR, and the Generator Author Guide together.
- Finishing a plan → move it from `docs/planning/` to `docs/records/` and fix links in the index.

New docs go in the folder for their life cycle, carry a `> **Status:**` header, and must be linked from `docs/README.md`.

## References

- `docs/architecture/Generator Author Guide.md` — authoritative workflow and common mistakes for definitions.
- `docs/architecture/Contract Spec.md`, `docs/architecture/File Format Spec.md`, `docs/architecture/Definition of Done.md`, `docs/architecture/Architecture Overview.md`.
- Some docs (notably Roadmap status text) lag the code. Confirm API versions and behavior in `packages/contract` and the runtime.
- `To-Port/` is gitignored vendored reference source; do not edit it or include it in builds.
