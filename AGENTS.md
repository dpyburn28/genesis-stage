# AGENTS.md

## Repository shape

Gen-Stage is a contract-driven generative-scene system in an npm-workspaces monorepo.

- `packages/contract` — types, parameter schema, seed resolution, file migrations. Must not import Three.js.
- `packages/runtime` — `CompositionRuntime`, `Stage`, `DefinitionRegistry`, effects, scoring, recording.
- `packages/panel` — schema-driven controls.
- `packages/project-store` — browser/desktop project storage.
- `packages/{generator,field,effect,rig,modulator,layer,simulation}-*` — one definition package each.
- `examples/cube` — the studio app, standalone demo pages, and JSON fixtures. Not part of the TypeScript project build.
- `desktop/` — Electron main/preload/native store, written as CommonJS.

Dependency direction: definitions → `contract` (+ Three.js peer); `runtime` → `contract`; `panel` → `contract`; studio → all. Generators, fields, effects, rigs, and simulations must never import `runtime`, `panel`, or `studio`; tests may import the runtime.

## Commands

```bash
npm install
npm run demo          # Vite studio at http://localhost:5173
npm test              # all Vitest tests
npm test -- packages/generator-grass/src/index.test.ts  # single test file
npm run lint:boundaries
npm run build:types   # incremental composite TypeScript build only
npm run build         # build:types then Vite studio bundle
npm run verify        # test -> lint:boundaries -> build; standard pre-commit gate
npm run desktop       # build stale assets, then launch Electron
npm run desktop:package  # unsigned macOS app directory in desktop-dist/
```

There is no CI or pre-commit hook. `lint:boundaries` is the only lint; there is no ESLint/Prettier config or codegen step.

## Adding or changing a definition package

To include a package in the build:

1. Give it a `tsconfig.json` extending `../../tsconfig.base.json` with `composite: true`.
2. Add its path to `tsconfig.build.json`.
3. Add it to `packageRoots` in `scripts/check-boundaries.mjs`. This list is hardcoded: a package missing here silently skips boundary lint.
4. If the studio imports it, add the workspace dependency to `examples/cube/package.json` and register it in the `definitions` array in `examples/cube/src/main.ts`. Studio registration is static; there is no plugin discovery.
5. If it gets a new standalone `.html` demo, add that file to `rollupOptions.input` in `examples/cube/vite.config.ts`.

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

- `examples/cube` is not referenced by `tsconfig.build.json`, so `npm run build:types` does not typecheck the studio. Vite only transpiles it; verify studio changes by running the demo or `npm run build:desktop-assets`.
- Production TypeScript excludes `*.test.ts`; `npm run build` does not typecheck test files. Vitest discovers them separately at the repository root.
- Package tests run in Node and should stay DOM/WebGL-free. The common pattern is `new CompositionRuntime(registry, scene, new THREE.Camera(), null)`.
- Composition, score, and preset fixtures live in `examples/cube/public/*.json`.
- Desktop project access is mediated by `desktop/native-store.cjs` in the Electron main process; it rejects symlinks and path escapes. Do not move filesystem access into the renderer/preload.

## References

- `docs/Generator Author Guide.md` — authoritative workflow and common mistakes for definitions.
- `docs/Contract Spec.md`, `docs/File Format Spec.md`, `docs/Definition of Done.md`, `docs/Architecture Overview.md`.
- Some docs (notably MOC/Roadmap status text) lag the code. Confirm API versions and behavior in `packages/contract` and the runtime.
- `To-Port/` is gitignored vendored reference source; do not edit it or include it in builds.
