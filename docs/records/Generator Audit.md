# Generator Audit

> **Status:** Historical record (M0, complete), 2026-11-19. Audited from the two cloned sources in `To-Port/`. Reference captures are in [`docs/reference/`](../reference/README.md).

## Purpose and an honest limit

The audit turns old experiments into port plans. It records what each one does, what it secretly depends on, and what is messy, before any code moves into the new structure.

This is no longer a hypothesis document. Every section below was read from the source named in its heading. The old code was run at a 1920×1080 browser viewport and captured; exact image sizes and capture settings are in the [capture README](../reference/README.md). Where a claim is inferred rather than demonstrated, it says so.

## Sources and method

| Source | Version / shape | What was audited |
| --- | --- | --- |
| `To-Port/Three-World` | Three.js r128, global-script classes, CDN imports, no bundler | Wind, grass, dune terrain, sand, sun, two skies, dither, datamosh |
| `To-Port/parametric-tree` | Three.js r170, ES modules, import map | 3D tree simulation and renderer only |

Method: run the scene, capture it, read the code once without editing, search for `Math.random`, `Date.now`, `performance.now`, `new Clock`, `requestAnimationFrame`, globals and cross-object references, then map roles and write the port plan. Reference method and caveats are recorded in the capture README.

The port is a rewrite, not a copy. Three-World is r128 with `window.*` globals and a custom shader-directory loader; parametric-tree is r170 with module globals. Neither shape survives the contract unchanged. The visual result and the algorithms are the reference, not the code structure.

## Audit template

**Identity.** Name, repo or folder, line count, dependencies and Three.js version.

**What it does.** One paragraph, plus the reference capture.

**Inputs.** Every tunable value, including magic numbers buried in the code. For each: current value, sensible range, and what it costs to change (regenerate, rebuild, or uniform only).

**Outputs.** What it adds to the scene: meshes, instanced meshes, points, lights, textures. Counts and approximate sizes.

**Implicit dependencies.** Things it assumes about the world: ground height, wind, camera position, a light direction, a specific renderer setting. These become `requires`.

**Hidden provisions.** Things it exposes that others might want: a height function, a density map, a wind vector. These become `provides`.

**Time and randomness.** Every use of wall-clock time and unseeded random numbers. State that persists between frames.

**Shaders.** Custom materials, uniforms, chunks, and which hook each one acts on.

**Performance profile.** Cost per frame, cost of generation, memory, and where the ceiling is.

**Mess and smells.** Anything tangled: generation mixed with rendering, one giant file, UI mixed with logic, copy-pasted blocks, dead code.

**Role mapping.** Generator, field, modulator, effect, shading layer, simulation, or a mix.

**Port plan.** Steps, what to rewrite, what to keep, what to drop.

**Parity test.** How the port will be shown to match the original.

---

## Audit: Wind

**Identity.** `Three-World/systems/Wind.js`, 245 lines. No imports beyond the global Three.js and the project's `SystemHandle` base. It is a parameter set plus a pure sampler.

**What it does.** `evaluate(x, y, z, t)` returns a wind vector at a world position and time. It combines a traveling sine sway, localized fBm gust patches with a slow temporal envelope, anisotropic fBm turbulence, a logarithmic boundary layer, wind shear with height, and a small vertical component. It has no persistent simulation state. `applyToUniforms` pushes a subset of the same parameters to shader uniforms; the grass vertex shader reimplements the motion on the GPU.

**Inputs.** Direction (45°), speed (1.8), strength (12), wave frequency (0.019), harmonics, boundary layer on, roughness length (0.05), reference height (200), gust strength (18), gust speed (3), gust scale (0.003), gust sharpness (2), gust temporality (0.3), shear on, shear angle (25°), shear height (150), turbulence (3), 5 octaves, lacunarity 2.1, gain 0.55, base frequency 0.005, time scale 1, wind coupling 0.7, vertical strength (0.15). All are uniform-level changes.

**Outputs.** No render objects. One vector per sample, plus uniform values.

**Implicit dependencies.** None. It is a pure function of position, time and its own parameters.

**Hidden provisions.** `field.wind` with a CPU sampler and a shader chunk. `boundaryLayerAt(y)` is also exposed and is useful for dust and height-based effects.

**Time and randomness.** No randomness. Time is passed in explicitly. No state between frames.

**Shaders.** The CPU sampler is complete. The GPU face is duplicated in `shaders/grass/vert.glsl` (145 lines). It has the base sway, gust patches, turbulence, boundary layer and shear, but it has no `gustTemporality`, no vertical wind, and its boundary-layer and direction handling do not match the CPU sampler. The CPU and GPU already disagree. This is finding R7, confirmed.

**Performance profile.** CPU sampling is a handful of fBm evaluations; cheap for thousands of calls, not free for millions. The GPU copy is fragment/vertex work inside the grass shader. No allocation per sample in `evaluate`.

**Mess and smells.** Two implementations of one physical model, already drifted. The GPU copy is embedded in grass instead of being a reusable chunk. `applyToUniforms` is presentation logic living in the wind system, and it silently skips uniforms that are absent. `_params.direction` is degrees in the CPU path but radians in some uniform paths; the conversion is repeated in several files.

**Role mapping.** Field: `field.wind`.

**Port plan.** New `field-wind` package. Keep the physical model and parameter names where they are meaningful. Write one CPU sampler and one GLSL chunk from the same equations, with a numeric agreement test on a grid of positions and times. Remove `applyToUniforms`; the runtime binds field uniforms by capability. Publish the shader chunk as a shading-layer include, not as grass code. Decide whether the first release includes the full model or a smaller base-plus-gust version; the CPU sampler is the source of truth.

**Parity test.** CPU samples at fixed positions and times match the original `WindSystem.evaluate` within tolerance. GPU chunk samples match CPU samples at the same points. A grass capture at a fixed time matches the original's silhouette and motion direction.

---

## Audit: Grass field

**Identity.** `Three-World/objects/grassField.js`, 256 lines, plus `shaders/grass/*` (145-line vertex shader, fragment shader and controls). It extends `SceneObject`.

**What it does.** Builds one `BufferGeometry` of grass blades, one `ShaderMaterial`, and one `Mesh`. A rectangular grid scatters blades and the vertex shader bends each blade with wind. The scene uses 100×100 blades, 5 segments per blade, and a 600-unit field. That is 10,000 blades, 120,000 vertices and 100,000 triangles. It is not instanced.

**Inputs.** `bladeCols` (100), `bladeRows` (100), `segments` (5), `fieldSize` (600), `bladeHeight` (80), plus the full wind uniform block: direction, speed, strength, wave frequency, harmonics, gust strength/speed/scale/sharpness, turbulence, boundary layer, roughness, reference height, shear, and the proximity/interaction uniforms. Geometry counts and field size are rebuild; wind and colors are uniform.

**Outputs.** One non-instanced `THREE.Mesh`, one `BufferGeometry`, one `ShaderMaterial`. No shadow pass, no LOD, no chunking, no frustum strategy beyond Three's default.

**Implicit dependencies.** Flat ground at `y = 0`; a wind source; a camera; screen resolution and time uniforms. The proximity field, interaction map and colliders are optional uniforms in the source but are not part of v1.

**Hidden provisions.** None. The blade layout and color are local. It does not expose height or density.

**Time and randomness.** Blade scatter uses `Math.random()` for every blade, for both axes. Time comes from the shared `u_time` uniform, driven by the scene clock. The proximity map is a texture; colliders are a uniform array. No state between frames beyond uniforms.

**Shaders.** One custom `ShaderMaterial`. The vertex shader does the wind bending, including the full duplicated wind model. The fragment shader colors the blade from UV and time. The hooks are effectively "vertex displacement" and "base color" mashed into one material, not layers.

**Performance profile.** 100k triangles in one draw call. The CPU cost of generation is a loop over 10,000 blades; the per-frame CPU work is near zero. Fill rate and vertex cost dominate. The source has no measured ceiling. The 100×100 scene reported 60 fps in headless capture; that is not a reliable performance benchmark.

**Mess and smells.** Generation and rendering are in one class. Positions are unseeded. The wind model is copied into the shader. The proximity, interaction-map and collider uniforms are dead weight for v1 and should be dropped with the rest of the interaction system. Blade count is encoded as columns × rows rather than a density and an area. The mesh is not instanced, so a much larger field would need a different render path.

**Role mapping.** Generator (`grass`) plus a shading layer (`layer.wind-sway`). Consumes `field.wind` and optionally `field.height`.

**Port plan.** Separate `generate` (blade layout, heights, width, color variation, seed) from `create` (instanced mesh, material, layer stack). Seed the scatter. Replace column/row with area, density and count while keeping a grid-plus-jitter layout. Read optional `field.height` to place blades on the dune surface. Drop the proximity field, interaction map and colliders from v1. Build the sway as a shading layer that includes the wind chunk. Start with one instanced mesh; chunk or LOD only when the measured ceiling demands it.

**Parity test.** Same blade count, field size and camera; compare a fixed-time capture. Same seed gives identical blade transforms. Wind changes bend the field without regenerating it.

---

## Audit: Dune terrain

**Identity.** `Three-World/objects/DuneTerrain.js`, 329 lines, plus `shaders/dune/*`. It extends `SceneObject`.

**What it does.** Generates a 512×512 heightmap in JavaScript from a wind-oriented dune profile plus fBm crest wander, envelope modulation and compound dunes. Uploads it as a `RedFormat`/`FloatType` `DataTexture`, builds a 256×256 `PlaneGeometry` rotated flat, and shades it with a custom material that reads the heightmap, wind ripples, sand grain and sun direction. It exposes `getHeightAt(wx, wz)` with bilinear interpolation and resizes the heightmap, texture and mesh together.

**Inputs.** `terrainSize` (1200), `hmRes` (512), `meshRes` (256); dune height (80), spacing (180), stoss length (0.68), interdune fraction (0.25), crest sharpness (2.5), crest wander (0.35), wander scale (0.004), envelope scale (0.002), envelope contrast (0.7), compound amplitude (0.18), compound ratio (0.28), ripple frequency (0.08), ripple strength (0.25 in shader controls), ambient (0.3), specular power (32), specular strength (0.4), sand colors. Dune shape and resolution are rebuild; color and lighting are uniform.

**Outputs.** One heightmap (262,144 floats), one `DataTexture`, one 256×256 plane (65,536 vertices, 131,072 triangles), one mesh. It provides sampled height.

**Implicit dependencies.** Wind direction (dune orientation and ripple direction), sun direction/color, fog color from the desert sky, camera and terrain size.

**Hidden provisions.** `field.height` through `getHeightAt`. The wind-oriented dune direction is a hidden coupling: changing wind direction changes the terrain shape, not only the surface motion.

**Time and randomness.** No randomness and no wall-clock use. The noise is a fixed sine hash; for fixed parameters it is deterministic. It has no seed parameter, so two runs with the same parameters are identical but there is no way to re-roll the dune field. Wind direction is read directly from `windSystem._params.direction`, a private field.

**Shaders.** Custom dune material: vertex shader displaces from the heightmap; fragment shader does sand color, ripples, grain, sun lighting, specular and fog. It includes `u_heightmap`, `u_terrainSize`, `u_hmRes`, `u_duneHeight`, `u_stossLength`, `u_sunDir`, `u_sunColor`, wind uniforms and fog.

**Performance profile.** Generation is 262k noise evaluations plus fBm, acceptable at load and on rebuild but not per frame. The mesh is 131k triangles. The shader is fragment-heavy at 1080p. Memory is about 1 MB for the height float array plus the texture and mesh buffers.

**Mess and smells.** Height generation, texture creation, geometry, material and GUI all live in one class. It reads the wind system's private parameters. Dune orientation and surface wind are coupled without a declared dependency. The heightmap resolution and mesh resolution are separate but easy to confuse. There is no seed. It is partly a generator and partly a field, which is exactly the multi-role case the contract now needs to name.

**Role mapping.** Generator (`terrain` or `dune`) plus field (`field.height`). Consumes `field.wind` and `field.sun`.

**Port plan.** Make a bundle: a visible terrain generator and a height field sharing one schema and one seed. Generate height data in a pure function; build the texture and mesh in `create`. Add a seed to the noise. Resolve dune orientation from `field.wind` as an explicit optional requirement, with a default direction when wind is absent. Provide `field.height` from the same data. Keep the shader's ripples and grain as a shading layer over a simpler terrain material, or keep one custom material initially. Drop the direct private access to the wind system.

**Parity test.** Fixed parameters and wind direction; sample heights at a grid of points and compare with `getHeightAt` within tolerance. Fixed camera and sun; compare a desert capture. Changing wind direction rotates the dunes, not only the ripples.

> **Update:** the dune terrain has since been overhauled — layered gradient noise, domain warping, morphological types and analytic angle-of-repose slip faces. See the [Desert Terrain Overhaul Plan](Desert%20Terrain%20Overhaul%20Plan.md).

---

## Audit: Sand particles

**Identity.** `Three-World/objects/SandParticles.js`, 622 lines, plus its shader. It extends `SceneObject`.

**What it does.** Three CPU particle groups: saltation (3,000 ballistic hoppers), creep (2,000 surface sliders) and avalanche (500 slip-face cascades). Each frame it advances positions and velocities against the wind field and the terrain height, then uploads the particles to a points mesh. It is a visual simulation, not a generator.

**Inputs.** Counts (3,000 / 2,000 / 500), launch angle (15°), speed (35), spread (0.2), threshold (6), gravity (180), drag, saltation and creep parameters, avalanche thresholds, particle size, opacity, colors, fog color, field size (1200). Most are uniform or simulation constants; changing counts rebuilds buffers.

**Outputs.** Three point clouds / buffer sets, about 5,500 particles total, plus a custom shader material.

**Implicit dependencies.** `field.wind` (via the live `WindSystem` instance), `field.height` (via `DuneTerrain.getHeightAt`), terrain size, sun/fog colors for shading, and the frame delta.

**Hidden provisions.** None.

**Time and randomness.** **This is the critical finding.** It advances from `dt = t - this._lastTime`, clamped to 0.05, where `t` comes from the scene's wall clock. Launch decisions, spread and launch speed use `Math.random()`. It keeps particle state between frames. Its output at time t depends on the exact sequence of frame deltas and random draws since the first frame. It cannot be reproduced from seed and score without a fixed step and a seeded random stream, or a checkpoint.

**Shaders.** Custom points material. Colors by speed/height, fog and sun uniforms; per-particle attributes. No post-process.

**Performance profile.** 5,500 CPU particles updated per frame; measured cost not yet benchmarked. The per-frame loop is the ceiling, not the GPU point count.

**Mess and smells.** Simulation, rendering and GUI in one class. Unseeded randomness and wall-clock dt. Direct dependency on a specific terrain instance and a specific wind system. Resize wiring is manual. It is exactly the stateful case the non-goals defer.

**Role mapping.** Simulation (`simulation.sand`). Not a v1 generator.

**Port plan.** **Defer the original implementation past v1.** The desert still ships in v1 with dunes, sky, sun, wind and effects. If the visual density is required earlier, build a stateless GPU lookalike (closed-form ballistic hops driven by time and seed) rather than porting the stateful loop. If the original is wanted later, port it as a simulation with a fixed timestep, seeded random, replay or checkpointing, and a declared non-deterministic/live boundary.

**Parity test.** For a deferred item, none in v1. If a stateless lookalike is built, compare a fixed-time capture and confirm it responds to wind and terrain height without carrying frame-to-frame state.

---

## Audit: Sun

**Identity.** `Three-World/objects/Sun.js`, 330 lines. It extends `SceneObject` and is the canonical sun for the desert, city and building scenes.

**What it does.** Holds direction as azimuth/elevation, color, intensity, disk size, bloom, distance and a visible additive sphere. It writes direction, color, intensity, size, bloom, position and angular radius into any matching uniforms; the visible mesh is an additive sphere at a far distance, hidden below the horizon by default. It does not use a Three.js light; shaders read its uniforms.

**Inputs.** Azimuth, elevation, distance (8,500), intensity (1), sun size (0.03), sun bloom (0.4), color RGB (1.0, 0.95, 0.75), mesh radius (120), mesh visible, hide mesh below horizon. Direction and color are uniform; mesh radius is rebuild; visibility is uniform.

**Outputs.** One sphere mesh (24×16 segments), one additive `MeshBasicMaterial`, and a uniform block consumed by sky, terrain, sand and city shaders.

**Implicit dependencies.** None for the data. The visible mesh needs a camera and a scene. Consumers need the sun's uniforms before their own pre-frame work.

**Hidden provisions.** `field.sun`: a global direction/colour/intensity value. `getSunData`, `applyToUniforms`, `importFromShaderUniforms` and preset import/export. The directional value is a shared world service; the disk is a generator.

**Time and randomness.** None. It is a pure function of its parameters.

**Shaders.** No shader of its own beyond the basic additive material. It is a uniform provider to other shaders.

**Performance profile.** One small sphere; negligible. The important cost is the number of consumers reading its uniforms every frame.

**Mess and smells.** One class plays two roles: visible sun disk and global lighting data. `applyToUniforms` is a per-consumer push API. `importFromShaderUniforms` lets a sky preset overwrite the canonical sun state, which inverts the intended ownership. The scene has to call the sun first and then push it into other objects, an ordering rule expressed only in comments.

**Role mapping.** Generator (`sun`, visible disk) plus field (`field.sun`, direction/colour/intensity). This is the multi-role bundle case.

**Port plan.** New `sun` bundle: one schema, a generator member that creates the disk and a field member that provides the global direction/colour/intensity. One composition element activates both. Consumers declare `field.sun` as a requirement and read it through the field service; no per-object push calls and no scene ordering rule. Keep the visible disk optional. Resolve the preset-import ownership question in favour of the field: a sky preset may set colours, but the sun bundle remains the source of direction.

**Parity test.** At fixed angles, direction, colour and intensity match the original. A desert capture at the same camera matches the disk position and sky lighting. Consumers receive the same values through the field as the original pushed through uniforms.

## Fidelity follow-up: grass, wind, dunes and sun

The first ports were reduced prototypes rather than full visual-parity implementations. The follow-up restores the audited dune defaults and profile controls, crest wandering/envelope/compound shaping, sand grain and wind-aligned ripple shading; restores wind harmonics, gust timing, shear, the logarithmic boundary layer and configurable turbulence; and makes the sun disk use the audited distance/radius model with horizon visibility and directional lighting. The unused sun seed control was removed. Grass now uses a seeded jittered grid, tapered blades, a height/color gradient and the full wind displacement. Its unlit material is intentional: the original grass shader uses a fixed lighting approximation, not the global sun, so raising the sun no longer darkens edge-on blades.

The panel now applies range bounds before assigning the initial value; previously, the browser clamped larger schema defaults to each slider's minimum. This affected demo values such as blade count and terrain size even when the composition did not override them.

This improves source-level parity but does not certify pixel parity. The current dune surface shader approximates the original grain/ripple treatment, and the wind test compares CPU evaluation with a TypeScript mirror of the GLSL equations rather than reading values back from a GPU shader. A browser smoke check confirms that intended control defaults render and grass stays bright under high-noon lighting; a fixed-camera reference comparison is still needed. The sky generators now provide desert haze and sun bloom; scene-fog colour sharing and stateful sand remain deferred.

---

## Audit: Skies

**Identity.** `Three-World/objects/skyDome.js` (26 lines) and `objects/DesertSky.js` (62 lines), plus `shaders/sky` and `shaders/sky_desert`. Both are shader domes on a sphere.

**What it does.** The temperate sky is a gradient with spherical-UV clouds, horizon offset, cloud speed/scale/density/softness/brightness. The desert sky adds zenith/horizon/ground colours, horizon sharpness and offset, haze, stars, a sun disk tied to `u_sunDir`, and an automatic night blend driven by the sun's elevation. Both render on a large back-side sphere with `depthWrite: false` and `renderOrder: -1`.

**Inputs.** Temperate: top/bottom colours, horizon offset, cloud speed/scale/density/softness/brightness. Desert: zenith/horizon/ground/haze colours, horizon sharpness/offset, haze strength, cloud parameters, star density/brightness, sun colour/size/bloom, night blend, auto-night. All are uniform-level except the sphere radius, which is rebuild.

**Outputs.** One sphere mesh each (12,000 and 9,000 radius, 32×16 segments), one `ShaderMaterial` each.

**Implicit dependencies.** The desert sky requires `field.sun` and computes night from its elevation. Both need time for cloud motion. The desert scene also copies the sky's horizon colour into scene fog and the sand shader.

**Hidden provisions.** The desert sky's horizon colour is the de facto fog source. The temperate sky has no sun dependency; it is a pure backdrop.

**Time and randomness.** No randomness. Clouds are deterministic hash noise driven by `u_time`. The desert night blend is a pure function of sun elevation. No state beyond uniforms.

**Shaders.** Two custom fragment shaders. They are presentation, not layers: whole-dome materials with their own uniforms.

**Performance profile.** Fragment-heavy at full screen, but only visible sky pixels; a full-screen dome at 1080p. Cheap geometry.

**Mess and smells.** DesertSky accepts a `windSystem` option but never uses it. The scene reaches into the sky's uniforms to set fog and sand colours, creating an undeclared coupling. The auto-night state is stored on the object, not in the schema. The two skies share noise code by copy.

**Role mapping.** Generator each: `sky-temperate`, `sky-desert`. Desert consumes `field.sun`.

**Port status.** Implemented as two preserved generator definitions in `@gen-stage/generator-sky` and a new `sky-atmosphere` definition in `@gen-stage/generator-sky-atmosphere`. The legacy generators retain their existing schemas and behavior. The new art-directed atmosphere combines one dome, optional sun/wind fields, a sun-derived or manual night blend, moon, seam-free 3D stars, and two deterministic cloud fields. The studio and standalone demo include four presets plus dynamic and night compositions.

**Validation.** Unit tests cover cloud-control uniform updates, noise continuity around the former seam and poles, the hard sun-field requirement and automatic/manual night blending. Browser smoke checks confirm both shaders render and the desert sky transitions to stars/night when the sun drops below the horizon. Reference-capture comparison remains outstanding.

---

## Audit: Dither effect

**Identity.** `Three-World/effects/dither.js`, 62 lines, plus `shaders/dither/*`. It extends `PostProcessEffect`.

**What it does.** A full-screen `ShaderPass` that quantizes/dithers the rendered image. It has dither scale, strength and keep-colour. It is stateless and resolution-dependent.

**Inputs.** Dither scale (8), strength (1), keep colour (0), enabled. All uniform.

**Outputs.** One `ShaderPass` in the `EffectComposer`.

**Implicit dependencies.** The current render target and screen resolution.

**Time and randomness.** None. It is a pure function of the incoming image and its parameters.

**Shaders.** One full-screen fragment shader using a deterministic Bayer-like/hash pattern. No feedback.

**Performance profile.** One full-screen pass; cheap relative to scene rendering.

**Mess and smells.** The r128 `ShaderPass` API and the custom shader loader are port-specific. `collectParams`/`applyParams` are the old studio's serialization, not a contract.

**Role mapping.** Effect (`effect.dither`), deterministic.

**Port plan.** New `effect-dither` package behind the Effect contract. Keep the shader logic; rewrite the pass to the chosen effect stack (ADR-011). Make scale/strength/keep-colour parameters with uniform cost. Keep it deterministic; it is safe for offline rendering.

**Parity test.** At the same input frame and parameters, compare the output at 1080p and at a second aspect ratio.

---

## Audit: Datamosh effect

**Identity.** `Three-World/effects/datamosh.js`, 160 lines, plus `shaders/datamosh/*`. It extends `PostProcessEffect` and implements its own ping-pong render targets.

**What it does.** Feeds the current frame and the previous datamosh output into a fragment shader that smears and corrupts moving regions. It allocates two render targets on first render, swaps them every frame, and keeps the feedback state between frames.

**Inputs.** Threshold max (0.15), threshold ramp (0.5), spawn rate (0.98), spawn scale (8), spawn speed (1), spawn seed (42), luminance weights, delta scale, time, frame, resolution, enabled. Most are uniform, but their effect depends on the previous frame.

**Outputs.** Two ping-pong render targets and one custom pass.

**Implicit dependencies.** Previous frame's output, current scene render, frame index and time. The pass must remain in a fixed position in the effect order.

**Time and randomness.** Wall-clock/frame-driven feedback. The `u_spawnSeed` parameter is not a determinism guarantee: the pass reads `u_prev` and advances from the live frame sequence. Resetting it and replaying with a fixed timestep might make it reproducible, but the source does not do that.

**Shaders.** Custom full-screen shader with `u_tex` and `u_prev`. The feedback is the point.

**Performance profile.** Two extra full-screen targets and passes at 1080p; memory is two RGBA targets. It is one of the more expensive effects.

**Mess and smells.** The old `THREE.Pass.FullScreenQuad` workaround, manual render-target sizing, and feedback state hidden inside the pass. It cannot be described as a pure function of the current frame.

**Role mapping.** Effect (`effect.datamosh`), **non-deterministic**.

**Port plan.** Keep it live-only for v1. Add `deterministic: false` to the effect definition; the runtime warns, and offline/scored rendering refuses it. Rewrite the pass for the chosen effect stack, keeping the ping-pong feedback. Reset the feedback on play, seek, composition change and resize. A later offline implementation may support it only with a fixed-step replay and an explicit checkpoint, which is a different project.

**Parity test.** Live visual comparison only. There is no frame-identical offline test in v1.

---

## Audit: Parametric tree

**Identity.** `To-Port/parametric-tree`. The growth algorithm is `3d-prototype/simulation.js` (931 lines); the renderer and studio are `3d-prototype/main.js` (5,261 lines); shared parameters and environment are `shared/params.js`, `shared/environment.js` and `shared/grammar.js`. Three.js r170 via import map. This audit covers the tree only: not its ground, grass, rocks, forest environment, studio UI, 2D view or wind visualisation.

**What it does.** Grows a 3D tree skeleton year by year. Each node stores parent, birth year, death year (or `NEVER`), order and bud identity. Growth uses a botanical grammar with apical/lateral buds, bifurcation, reiteration, shade shedding, a light field, mechanical load, root system and species traits. The renderer builds pipe-model branches, bark and leaf materials, roots and leaf motion. The UI changes parameters and the skeleton is regenerated. Age is a display-time view over the stored `birth`/`death` years.

**Inputs.** Lifespan (300), angle, branch, apical, sympodial, photo, droop, shade, shed, angle-order bias, plagiotropism, tortuosity, reiteration, root flare/count/spread, phenology (leaf-out/drop, autumn, flower/fruit), environment (wind, obstacle, trees), solar/sky (solar model, latitude, day, hour, sky preset, samples, light, exposure, fog), wind field (direction, gust, shelter, lean, taper), forest ecology (spacing, species mix, age mix, edge lean, crown shyness), soil/slope/water, species render traits (bark hue/sat/light/fissure/moss/lenticel, leaf shape), leaves, speed. Growth parameters are regenerate; mesh resolution and leaf density are rebuild; colours are uniform.

**Outputs.** A flat node array capped at `MAX_NODES = 24,000`, with a growth horizon of 80 structural steps and a 300-year display lifespan. At year 180 the reference capture reports 2,337 branch segments and 257 tips in the 3D view. Renderer output: branch tubes, roots, leaf cards/instances, bark and leaf materials. The studio also builds ground, rocks, grass and sky, which are **not** in scope.

**Implicit dependencies.** Ground height (`environmentGroundHeight`), optional wind (`environmentWind`), solar direction and sky light, obstacle volume, species grammar, and the renderer's camera/light. The tree base is at the origin in simulation and is placed on the environment ground. It reads module-level `P`, `seed`, `nodes`, `treeRoots`, `treeSpecies` and `treeTraits`; these are globals, not a context.

**Hidden provisions.** A deterministic skeleton with birth/death years, which is the key to age scrubbing without re-simulation. A species grammar and traits. A root system. A mesher that can be separated from growth.

**Time and randomness.** Growth randomness is `hashRandom(a, b, c)` seeded by a module-level `seed`; no `Math.random` was found in `simulation.js`. The renderer uses `performance.now` for profiling and `THREE.Clock` for animation. `main.js` uses `Math.random` only for the “New seed” UI button. Age is display time, not wall-clock growth. The simulation is deterministic for a fixed seed and parameter set, but it is a full replay from year zero, not an incremental scrub.

**Shaders.** Bark and leaf materials in `main.js` (custom shaders, color, normal/lighting, leaf motion). Branch geometry is CPU-built; leaf motion is a shader/uniform concern. The tree's own wind sway is in the renderer, not in the growth model.

**Performance profile.** Generation is a year-by-year loop with a 24k-node cap; the reference tree reached 2,337 segments at year 180. The renderer is large and does per-frame branch/leaf motion; exact generation and frame times were not measured in M0. Generation is a candidate for a worker because it is pure in principle. The studio's 5.2k-line renderer includes environment work that must not be ported.

**Mess and smells.** Module-level globals and a shared mutable `P`. Growth is coupled to environment functions. The renderer is a studio, not a generator. The UI and scene (ground, grass, rocks, sky) are mixed with the tree. The 2D and 3D prototypes share parameters but have separate code paths. There is a hard node cap and a compressed growth horizon, both of which are algorithmic decisions that must be preserved or deliberately changed.

**Role mapping.** Generator (`tree`). Optional consumer of `field.height`, `field.wind` and `field.sun`.

**Port plan.** Extract a pure `generate(params, seed, services)` that returns nodes, branches, roots, birth/death and species data, with no globals and no Three.js. Keep `hashRandom` and the birth/death skeleton; drop the studio environment, 2D view, forest/ground/grass and UI. Build a separate mesher (`create`) for branch tubes, roots and leaves. Make age a view parameter: generate the skeleton to lifespan, then either drive age in the shader or rebuild cached geometry only when the age bucket changes. Declare optional `field.height` and `field.wind`; use the project's sun for lighting. Move generation to a worker if measurement shows a freeze. Record the contract pain points, especially the multi-role bundle and the age/regeneration split.

**Parity test.** Same seed, species and parameters; compare a fixed-age capture in silhouette and branch structure. Age 0, 90 and 180 scrub to the same segments in both. Node counts and birth/death arrays match the original within tolerance. Generation time is recorded for a typical tree.

---

## Cross-cutting findings

1. **Wind is duplicated and already divergent.** The CPU sampler has gust temporality and vertical wind; the GPU copy does not, and their boundary-layer/direction handling differs. The port needs one definition with two faces and a numeric agreement test (R7).
2. **Unseeded randomness is real.** Grass blade scatter and sand launches use `Math.random()`. The tree's growth is seeded, but its “New seed” UI is not. Every generation path must take the resolved seed.
3. **Wall-clock time is everywhere in the old engines.** Three-World uses `THREE.Clock` and `requestAnimationFrame`; sand uses frame deltas; parametric-tree's renderer uses `performance.now` and `THREE.Clock` for animation. Only profiling timestamps are harmless in the tree simulation.
4. **State is not hypothetical.** Sand particles and datamosh are stateful; datamosh is inherently feedback-based. The tree's growth is a deterministic replay, and its birth/death skeleton makes age a view. The audit confirms the split in the non-goals: ship the deterministic tree and wind, defer sand, keep datamosh live-only.
5. **The sun is a global service disguised as an object.** It is the canonical direction/colour/intensity for several shaders, and its visible disk is a generator. This is the first real multi-role bundle (`sun` + `field.sun`), and it exposes the contract's missing bundle shape.
6. **Terrain is the second multi-role bundle.** Dune terrain is both a visible generator and `field.height`. The height field must be available to grass and tree without importing the terrain package.
7. **Dune shape is coupled to wind direction.** Wind is not just an animation input; it rotates the dunes. The port must resolve this through an explicit optional `field.wind`/default direction, not by reading a private `_params`.
8. **Sky and fog are coupled through uniforms.** The desert scene copies the sky's horizon colour into fog and sand. That relationship should become a declared field or a small resolved interface, not a reach into another object's uniforms.
9. **Three-World is r128 and global-script.** The port targets a current Three.js with modules and a bundler. Every shader/material has to be re-hosted, and colour management/lighting differences must be checked in captures.
10. **The custom shader directory is a mini-format.** `controls.json`, `presets/`, `#include` and `ShaderControls` are not the contract schema. They must be converted to typed schemas and presets during the port.
11. **Effects are only Dither and Datamosh in these scenes.** Sun bloom is a shader uniform, not a composer pass. The port's effect stack starts with these two, not with a general bloom library.
12. **Grass is flat, non-instanced and unseeded.** The v1 port should instance, seed, and optionally read `field.height`; the proximity field, interaction map and colliders are dropped.
13. **The tree renderer is a studio.** Only the growth algorithm, mesher and tree materials port. The ground, rocks, grass, forest, 2D view and UI are out of scope.

## Port map and sequence

| Source | Target package / role | Provides | Requires | v1 |
| --- | --- | --- | --- | --- |
| `WindSystem` | `field-wind` / `field.wind` | CPU sampler, GLSL chunk | none | Yes |
| `DuneTerrain` | `terrain-dune` bundle / `terrain` + `field.height` | height sampler, mesh | `field.wind` optional, `field.sun` | Yes |
| `Sun` | `sun` bundle / `sun` + `field.sun` | disk, direction/colour/intensity | none | Yes |
| `SkyDome` | `sky-temperate` / `sky` | dome | none | Yes |
| `DesertSky` | `sky-desert` / `sky` | dome, night blend | `field.sun` | Yes |
| `GrassField` | `grass` + `layer.wind-sway` | instanced blades, sway layer | `field.wind`, `field.height` optional | Yes |
| `parametric-tree` | `tree` / `tree` | skeleton, mesher, materials | `field.height` optional, `field.wind` optional, `field.sun` optional | Yes |
| `DitherEffect` | `effect-dither` / `effect.dither` | full-screen pass | none | Yes |
| `DatamoshEffect` | `effect-datamosh` / `effect.datamosh` | feedback pass, `deterministic: false` | none | Live only |
| `SandParticles` | `simulation-sand` / `simulation.sand` | stateful particles | `field.wind`, `field.height` | No (deferred) |
| `WindVisualizer`, tree ground/grass/rocks, old studio/UI, city/eye/feather/building scenes, audio/MIDI | none | none | none | No |

**Sequence.**

1. Contract and runtime skeleton, including bundles and the performance clock.
2. `field-wind`, with CPU/GPU agreement tests.
3. `terrain-dune` bundle and `field.height`.
4. `sun` bundle, then the two skies.
5. `grass` and the wind-sway shading layer.
6. `tree` (generate/mesh split, age view, worker if needed).
7. `effect-dither`; `effect-datamosh` live-only.
8. Sand only after a deterministic simulation/replay design exists.

## Definition of done for a ported generator

- [ ] Passes the contract rules (no forbidden imports, no wall-clock, no unseeded randomness)
- [ ] Pure generate step with unit tests, including a fixed-seed snapshot
- [ ] Parameter schema with ranges, defaults and cost tags
- [ ] At least three shipped presets
- [ ] Declares `provides` and `requires` correctly
- [ ] `dispose()` verified to free everything
- [ ] Demo built from runtime, panel and the generator only
- [ ] Visual parity with the reference capture, within agreed tolerance
- [ ] Documentation: a short page, TSDoc on public items, one runnable example
- [ ] Works alongside at least one other generator in a shared composition

## M0 exit checklist

- [x] Every target above has an identity, role mapping and port plan
- [x] Cross-cutting findings are recorded
- [x] Reference captures exist for grass, desert and tree
- [x] Target output is decided: 1920×1080, 60 fps, WebM/VP9 + Opus, 30–180 s (ADR-018)
- [x] Decisions recorded: ADR-010 option C, multi-role bundles, deterministic effects/datamosh live-only, sand deferred
- [x] Scope changes reflected in the contract, file format, glossary, roadmap, author guide and risk register
