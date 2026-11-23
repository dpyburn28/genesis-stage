# Gen-Stage

Gen-Stage is a contract-driven generator system for building generative scenes.

## M1: Skeleton and contract v0

M1 established the monorepo skeleton, contract v0, capability registry, performance clock, stage, and bundle types.

```bash
npm install
npm run demo
```

Open `http://localhost:5173` to run the current shared-world demo.

### macOS desktop shell (experimental)

The Electron shell uses the same studio and project format, with a native project-folder picker. Run it from the workspace with `npm run desktop`, or build an unpacked macOS app with `npm run desktop:package`. The packaged app is written under `desktop-dist/`. Builds are not signed or notarized for distribution.

For local desktop launches, `npm run desktop` uses TypeScript's incremental project build and reuses the existing Vite output when its inputs have not changed. Use `npm run build:desktop-assets` to force a fresh studio bundle or `npm run build` for a normal production build of all TypeScript packages and desktop assets. Packaging always runs the full production build first.

The desktop shell keeps project access in the main process and rejects symbolic links within project paths. The user has tested opening a project folder, saving and reopening projects and scores, recording, and offline export in the packaged app. Offline exports still use the existing silent WebCodecs path; non-silent audio and native FFmpeg encoding are not included.

Audio foundations are in progress: a source interface, transport, and binary project-file access exist, but no audio source or studio playback is connected yet.

### Verification

```bash
npm run verify
npm run test
npm run lint:boundaries
npm run build
```

`npm run verify` is the standard pre-commit check. `npm run build:types` is
available when only the TypeScript project graph needs to be checked. TypeScript
production builds intentionally exclude `*.test.ts` and `*.test.tsx`; Vitest
discovers and runs those tests separately.

When adding a compilable workspace package, add its path to both
`tsconfig.build.json` and the relevant `package.json` dependencies. Keep the
package's own `tsconfig.json` composite so the root incremental build remains
effective. Do not add the package to the root build by extending the long
`npm run build` command: package membership belongs in `tsconfig.build.json`.

## M2: Fields, terrain and sun

M2 adds:

- `field-wind` with a CPU sampler and GLSL chunk
- The `terrain` bundle with `terrain` and `field.height`
- The `sun` bundle with `sun` and `field.sun`
- `scatter` as a test generator that reads optional height and wind fields
- Stable configured wind direction for dune orientation; dynamic wind strength no longer rotates the terrain

M2 tests cover required and optional capability resolution, provider-before-consumer bundle creation, bundle parameter fan-out and disposal, scatter sampling `field.height`, and numerical CPU/shader-model wind agreement across a position/time grid. The GLSL chunk was separately compiled and sampled in Chromium WebGL2.

Run the shared-world demo with:

```bash
npm run demo
```

The demo loads wind, dunes, sun and scatter cubes from the composition JSON. Wind direction, wind strength, dune height and sun elevation update the live scene.

The studio also includes **Dynamic sky** and **Night sky** scenes for the
`sky-atmosphere` generator, plus the **Sky study** score. Run `npm run demo`
and open `http://localhost:5173/sky.html` for the focused standalone renderer.
The atmosphere generator adds visual sky content only; use the sun bundle when
the scene needs lighting.

## M3: Grass

M3 adds:

- Seeded, instanced grass generation
- Optional `field.height` placement on dune terrain
- A `layer.wind-sway` vertex layer that consumes the shared wind shader chunk
- Three grass presets and live grass/wind controls

The M3 demo loads wind, dunes, sun, scatter cubes and grass from the composition JSON.

## Wildflowers

Select **Wildflower meadow** in the studio to see seeded flowers among grass on
the dunes. The flowers follow the optional height and wind fields and include
three presets. They can also be added from the element picker. Run
`npm run demo` and open `http://localhost:5173/wildflowers.html` for a
standalone demo. See [`generator-wildflowers`](packages/generator-wildflowers/README.md)
for controls and limitations.

## Rain

Select **Rainy meadow** in the studio to see rain over the meadow, and preview
**Sample: rain study** to animate its density. Rain can also be added from the
element picker. With `npm run demo` running, open
`http://localhost:5173/rain.html` for a standalone demo. See
[`generator-rain`](packages/generator-rain/README.md) for controls and
limitations.

## Fireflies

Select **Firefly dusk** in the studio for fireflies above a meadow, and preview
**Sample: firefly study** to animate brightness. Fireflies can also be added
from the element picker. Run `npm run demo` and open
`http://localhost:5173/fireflies.html` for a standalone demo. See
[`generator-fireflies`](packages/generator-fireflies/README.md) for controls
and limitations.

## Flocking birds

Select **Bird flight** in the studio for a flock above the landscape, and
preview **Sample: bird flight** to animate its spread. The flock can also be
added from the element picker. Run `npm run demo` and open
`http://localhost:5173/birds.html` for a standalone demo. See
[`generator-flocking-birds`](packages/generator-flocking-birds/README.md)
for controls and limitations.

## Water and ocean

Select **Coastal water** in the studio or open
`http://localhost:5173/water.html` after running `npm run demo`. Preview
**Sample: water study** to animate waves and foam. See
[`generator-water-ocean`](packages/generator-water-ocean/README.md) for
controls and limitations.

## M4: Panel and presets

M4 adds:

- Schema-generated live controls for elements and shading layers
- Project folder storage using the browser File System Access API
- Preset save/load for generator definitions
- Composition reload from edited project files
- v1 fixture and unknown-key migration coverage

Open a dedicated project folder from the demo, allow the browser read and write access, tune grass live and save a grass preset. Folder access requires Chrome or Edge on localhost or HTTPS; VS Code's integrated browser does not currently grant the required file-writing permission. If the browser blocks a folder, choose a project subfolder rather than a protected location such as the home directory or Desktop itself.

## M5: Tree

M5 adds:

- A seeded, pure parametric-tree growth skeleton
- Pipe-model tapered branch tubes, paired roots and species-shaped leaf cards
- Stable age scrubbing through birth/death data
- Optional terrain, wind and sun capabilities
- Oak, poplar and pine presets

The M5 composition includes dunes, wind, sun, grass and a tree.

## Author guide trial generators

Orbit Dots and Sprout Patch are available in the studio's element picker. Select the **Guide trial** scene to see both at their intended small scale. They are static and do not follow terrain height, so they can be obscured in the larger demo scenes.

## M8 in progress: effects

Use the effect picker to add Dither or Datamosh to a base composition. Effects can be enabled, mixed, reordered and removed in their panels. Dither is deterministic; Datamosh uses previous frames and is live-only. Scores and offline recording are not yet available.
