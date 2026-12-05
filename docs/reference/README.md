# Reference captures

These are captures of the **original** port targets, kept so the rewritten generators have something real to match. They are not screenshots of Gen-Stage. Full analysis is in [`../records/Generator Audit.md`](../records/Generator%20Audit.md); the one-page summary is [`../records/M0 Findings.md`](../records/M0%20Findings.md). Gen-Stage's own output captures live in [`../captures/`](../captures/README.md).

## How they were made

- **Sources:** the cloned originals in `To-Port/Three-World` and `To-Port/parametric-tree`, served locally with `python3 -m http.server` on ports **8011** and **8012**.
- **Browser:** headless Chrome driven over the DevTools protocol on ports **9223** (Three-World) and **9224** (tree). Requested viewport **1920×1080**.
- **Scenes:** Three-World loads scene `gf` (grass field) by default; the desert was switched to with `manager.create('desert')` in the page. Both scenes enable Dither and Datamosh on load.
- **Clean vs effects:** the `-clean` images were taken after toggling Dither/Datamosh off in the scene's Tweakpane panel. The `-effects` / `-datamosh` images use the effects as the scene enables them.
- **Tree:** seed **1234**, lifespan **300**. Age was set with the `#time` control; 0 is the initial state and 180 was set directly in the page before capture.

The originals load Three.js r128 (Three-World) / r170 (tree), Tweakpane and shader includes from CDNs at page load, so the captures depend on those external files as served at capture time.

## Files

| File | Source scene | Settings | Effects | Why it is kept |
| --- | --- | --- | --- | --- |
| [`three-world-grass-clean.png`](three-world-grass-clean.png) | `gf` | Scene defaults, fixed camera | Dither + Datamosh **off** | Blade density, ground plane and lighting without feedback artifacts; the parity target for `grass`. |
| [`three-world-grass-datamosh.png`](three-world-grass-datamosh.png) | `gf` | Scene defaults, early frame | Both **on** (as loaded) | Shows the live look of the scene, including the first datamosh artifacts. |
| [`three-world-grass-datamosh-5s.png`](three-world-grass-datamosh-5s.png) | `gf` | Same scene after roughly 5 s | Both **on** | Evidence that datamosh output depends on frame history: same settings, different corruption. It is a second state, not a duplicate of the first capture. |
| [`three-world-desert-clean.png`](three-world-desert-clean.png) | `desert` | Scene defaults, fixed camera | Dither + Datamosh **off** | Dune shape, sky, fog, sun disk and original sand particles without feedback; the parity target for `terrain` + `field.height`, the skies and the `sun` bundle. |
| [`three-world-desert-effects.png`](three-world-desert-effects.png) | `desert` | Scene defaults | Both **on** (as loaded) | Shows the effect pass over the desert, including the black datamosh rectangles seen in the raw capture. |
| [`parametric-tree-age-0.png`](parametric-tree-age-0.png) | Grow studio, 3D view | Seed 1234, lifespan 300, age 0 | n/a | Young-tree form to compare the seeded growth output. |
| [`parametric-tree-age-180.png`](parametric-tree-age-180.png) | Grow studio, 3D view | Seed 1234, lifespan 300, age 180 | n/a | Mature form; with age 0 it demonstrates that age is a view over the same skeleton. |

## Caveats

- **Not pixel-perfect targets.** The grass scatters with `Math.random()` and the original runs on Three.js r128 with old colour management. Match composition, silhouette, motion direction and fixed-sample state, not individual pixels.
- **Not performance benchmarks.** Headless captures say nothing about 60 fps on real hardware.
- **Viewport sizes differ.** The requested viewport was 1920×1080, but the CDP screenshots are 1920×993 in several captures because of headless window sizing. Compare composition, not crop.
- **Sand is in the desert captures but out of v1.** The original desert scene runs the stateful `SandParticles`; ADR-019 defers it. Parity for v1 is dunes + sky + sun + wind + effects.
- **The tree studio UI is visible.** Only the growth algorithm, mesher and materials port; the panel, layout buttons, 2D view and environment are out of scope.
- **Datamosh is inherently non-deterministic.** The two grass captures make that visible. It is live-only in Gen-Stage (ADR-017) and must never be compared in an offline/scored render.
