# Rock Formations Implementation Plan

> **Status:** Completed / Implemented. The API v1 package, deterministic placement,
> procedural boulder/monolith/strata geometry, three presets, standalone host,
> studio compositions and fixed-seed captures are in place. Physics, collision,
> fracture and time-varying erosion remain deferred.

## Goal

Build a `generator-rock-formations` package for seeded, terrain-aware stones
and outcrops. The generator should support natural boulder scatters, deliberate
stone circles and layered desert formations while remaining deterministic,
cheap to tune and independent of the terrain implementation.

The first release is a static geometry generator. It is not a physics or
destruction system, and its stones do not collide with other composition
elements.

## Scope and role

- **Role:** generator
- **Definition id:** `rock-formations`
- **Package:** `@gen-stage/generator-rock-formations`
- **Provides:** nothing
- **Optional requirement:** `field.height`
- **Fallback:** place formations on y = `altitude` when no height field exists
- **Rendering:** instanced, opaque `MeshStandardMaterial` geometry

A generator is the correct role because each element owns visible, spatially
placed geometry. Rocks do not need a field member or a separate bundle: they
read `field.height` through capability resolution rather than importing
terrain. No contract or runtime change is needed.

This is intentionally distinct from `generator-pebbles`. Pebbles are small,
simple repeated scatter objects; rock formations own larger silhouettes,
formation-level layouts and deformed, layered geometry.

## First-release behavior

One composition element chooses a formation mode and creates a cohesive set of
rocks:

1. **Scattered boulders.** A seeded distribution with varied scale, rotation,
   aspect and separation across an area.
2. **Standing stones.** Elongated irregular monoliths placed in a ring or loose
   arc, with subtle lean and a common center.
3. **Layered outcrops.** Low groups of stratified, horizontally broadened
   masses suitable for desert scenes.

Placement and geometry are pure functions of the resolved composition and
element seed. Each rock is sampled against `field.height` at generation time.
It receives a ground offset large enough to embed its base rather than making it
appear to float. With no height field, the fallback remains flat and useful for
standalone demos.

Rocks are static after generation. Score automation can change color or
material properties cheaply; changing formation, placement, scale or geometry
regenerates the object and reconstructs cleanly at any score time. This package
does not add time-based animation.

## Form and material strategy

The pure generation stage returns plain rock records:

```ts
interface RockDatum {
  x: number;
  z: number;
  groundY: number;
  scale: number;
  width: number;
  height: number;
  depth: number;
  yaw: number;
  tiltX: number;
  tiltZ: number;
  shape: number;
  variant: number;
}
```

`create` should build a small number of shared procedural base geometries and
use one `InstancedMesh` per geometry variant. Start with three silhouettes:

- **Boulder:** a low-detail irregular rounded solid.
- **Monolith:** a tall tapered slab with an uneven top and vertical sides.
- **Strata:** a broad stepped mass with layered horizontal bands.

Geometry deformation should be deterministic and based on a fixed vertex set
plus low-frequency procedural noise. Do not generate a unique full geometry for
every rock. Large visual variety comes from instance scale, rotation, aspect,
variant selection, and a `MeshStandardMaterial` with roughness and per-instance
tone variation.

`erosion` changes geometry rather than only material. It therefore correctly
uses the `regenerate` cost tag. Color, secondary tint, roughness and
metalness-free surface response are uniform updates.

Shadows and lighting should use ordinary Three.js material behavior. The
package does not own lights and does not import the sun bundle.

## Parameters

Keep the panel focused on composition and silhouette. Provisional ranges must be
checked against the existing meadow and desert cameras before parameters are
frozen.

| Parameter | Type / range | Effect | Purpose |
| --- | --- | --- | --- |
| `seed` | seed | `regenerate` | Re-roll placement and rock variation |
| `formation` | enum: scatter, circle, arc, cluster | `regenerate` | Overall spatial pattern |
| `shape` | enum: boulders, standing-stones, outcrops, mixed | `regenerate` | Geometry family |
| `count` | integer, 1-160 | `regenerate` | Number of placed rocks |
| `area` | number, 10-2000 m | `regenerate` | Formation footprint |
| `spacing` | number, 0-100 m | `regenerate` | Minimum preferred center separation |
| `circleRadius` | number, 5-600 m | `regenerate` | Radius for circle and arc layouts |
| `arcAngle` | number, 30-360 deg | `regenerate` | Sweep for an incomplete ring |
| `scale` | number, 0.5-100 m | `regenerate` | Typical rock size |
| `scaleVariation` | number, 0-1 | `regenerate` | Seeded scale range |
| `heightRatio` | number, 0.25-8 | `regenerate` | Typical vertical proportion |
| `widthVariation` | number, 0-1 | `regenerate` | Shape/aspect irregularity |
| `lean` | number, 0-30 deg | `regenerate` | Maximum standing-stone tilt |
| `erosion` | number, 0-1 | `regenerate` | Geometry rounding and irregularity |
| `layers` | integer, 1-8 | `regenerate` | Stratification on outcrop geometry |
| `altitude` | number, -100-1000 m | `regenerate` | Flat-ground fallback or terrain offset |
| `rotationSpread` | number, 0-180 deg | `regenerate` | Per-rock yaw variation |
| `roughness` | number, 0-1 | `uniform` | Shared material roughness |
| `color` | color | `uniform` | Main rock color |
| `variationColor` | color | `uniform` | Second instanced-color tint |

Prefer `formation` and `shape` as independent controls. A standing-stone circle
is a combination, while a layered desert cluster can use the same panel without
introducing preset-specific hidden behavior.

Presets:

1. **Scattered boulders** — medium mixed-size boulders over a broad area.
2. **Stone circle** — an aligned ring of tall standing stones with controlled
   lean and low rotation spread.
3. **Desert outcrop** — broad layered masses in a loose cluster with warm tint.

At least the first preset should place well over the existing grass meadow;
the desert preset should be the primary check for terrain silhouette.

## Placement algorithms

### Scatter

Use a low-discrepancy or rejection approach with the configured `spacing`:

- generate a normalized candidate from the seeded random stream;
- keep it if outside the preferred footprint of existing rocks;
- retry with a bounded count, then accept the best candidate;
- never loop until the requested count is impossible.

Spacing is artistic, not collision-safe. It controls minimum center separation
but cannot account for arbitrary rotated shape extents.

### Circle and arc

Distribute `count` positions around `circleRadius`, optionally breaking a full
circle according to `arcAngle`. Add only a small seeded radial and angular
jitter so the formation remains readable. Standing-stone yaw may face the
formation center or follow `rotationSpread`; do not mix these accidentally.

### Cluster

Create several seeded subcenters inside the configured area, then place rocks
around those centers. This is intended for outcrops rather than uniform scatter.
Keep the generator deterministic and cap retries so regeneration remains
interactive.

## Terrain placement

During `generate`, sample `field.height(x, 0, z, 0)` for every accepted
position. Save that result in generated data so `create` remains free of world
sampling. This is valid because terrain is a static, deterministic field; if
terrain parameters regenerate, runtime reload behavior creates a new generator
state with the updated field.

Use an embedding fraction derived from the lower portion of the rock:

```text
centerY = sampledHeight + altitude - burialDepth + rockHeight / 2
```

Burial should scale with rock geometry but never exceed a fraction of its
height. It hides the seam between an irregular bottom and a sloped surface
without introducing terrain clipping guarantees.

## Rendering and performance

Use `InstancedMesh` for each shared geometry variant. Batch all stones of a
variant into one draw call and create at most three meshes. Avoid a custom
shader for the first release; a standard material is easier to light and is
already compatible with the studio's environment.

Generated instance color can provide a blend between `color` and
`variationColor`. Material color itself should remain unchanged as a neutral
multiplier so live color edits are predictable. Use deterministic grayscale
or RGB variation stored as instance attributes during creation.

Initial limits:

- at most 160 instances;
- three shared base geometries;
- geometry detail chosen by one fixed prototype, not a schema control;
- no more than three instanced draw calls for rocks plus any existing stage
  lighting.

If performance is adequate, do not add LOD in the first release. If base
geometry generation becomes expensive, cache generated geometry by
`shape + erosion + layers`, but only within one instance and dispose it on
rebuild.

## Milestones

### 1. Package contract and placement generation

Create:

```text
packages/generator-rock-formations/
  package.json
  tsconfig.json
  README.md
  src/
    generate.ts
    geometry.ts
    index.ts
    index.test.ts
```

Tasks:

- Define the API v1 schema and three presets.
- Implement deterministic scatter, circle, arc and cluster placement.
- Return only serializable generated data.
- Test resolved-seed behavior and bounded spacing retries.
- Sample optional `field.height`, with a tested flat fallback.
- Add the package to `tsconfig.build.json` and boundary lint.

Exit: generation runs in Node, is repeatable, obeys requested counts, and keeps
every rock above or deliberately embedded at sampled terrain.

### 2. Procedural geometry and render lifecycle

Tasks:

- Build boulder, monolith and strata prototype geometries with deterministic
  erosion.
- Batch records into at most three `InstancedMesh` objects.
- Apply scale, aspect, yaw, lean and instance tint.
- Update `color`, `variationColor` and `roughness` without regeneration.
- Recreate geometry for structural controls according to their cost tags.
- Dispose each mesh, geometry and material exactly once.
- Guard against invalid zero-height or zero-scale geometry.

Exit: all formation/shape combinations render, structural edits rebuild, color
edits preserve instance identity, and repeated create/dispose leaves no leaked
resources.

### 3. Studio and demo integration

Tasks:

- Register `rockFormations` in the studio and shipped presets.
- Add the workspace dependency to the cube demo.
- Add a **Stone circle** composition with terrain, sun, grass and a circle of
  standing stones.
- Add a **Desert outcrops** composition using the desert sky and layered rocks.
- Add standalone `rocks.html` with a preset selector or formation controls.
- Add demo scene selector entries for both compositions.
- Add a fixed-seed capture for the stone-circle and desert-outcrop looks.

Likely integration surfaces:

- `examples/studio/package.json`
- `examples/studio/src/main.ts`
- `examples/studio/index.html`
- `examples/studio/src/rocks-demo.ts`
- `examples/studio/rocks.html`
- `examples/studio/public/rocks-circle-composition.json`
- `examples/studio/public/rocks-desert-composition.json`

Exit: both compositions render, save and reopen in the studio, and the
standalone host works without terrain or sun capabilities.

### 4. Quality and regression verification

Automated tests:

- same resolved seed produces identical generated data and geometry;
- changing only the raw `params.seed` does not change resolved output;
- different resolved seeds change placement/shape selection;
- every formation reaches the requested count;
- bounded retries terminate for tight spacing;
- height-field and no-field results follow the placement rule;
- all presets are within schema ranges;
- material uniform edits do not rebuild;
- structural edits rebuild and dispose prior resources;
- all `InstancedMesh`, geometry and material resources are disposed;
- generated triangle data has finite positions and normals;
- generation contains no Three.js, DOM or clock access.

Manual/browser checks:

- scattered rocks do not appear on regular grid lines;
- a stone circle reads as intentional from multiple camera angles;
- outcrops show clear layered stratification without repeated-copy artifacts;
- no rock visibly floats on rolling terrain, and no excessive clipping is
  visible at the base;
- preset colors work in temperate and desert lighting;
- the 160-instance limit remains interactive at 1080p;
- composition reload and score scrubbing restore identical geometry;
- adding and removing a height field degrades gracefully rather than crashing.

Exit: `npm run verify` passes, the fixed-seed captures are recorded, and package
limits are documented honestly.

## Score use

Rocks are static geometry, so scores should primarily automate `color`,
`variationColor` and `roughness`. Regenerate controls remain valid score targets
when the performance intentionally reconstructs the formation, but they should
not be recommended for continuous frame-by-frame animation.

Scores must not try to make rocks grow, crumble or change topology unless a
later design introduces a pure time-based reveal. The ordinary composition
reconstruction path is sufficient for deterministic seeks.

## Performance target

Use one to three draw calls and no per-frame update for the default 24-48 rock
formation. Record:

- generation time for each preset;
- frame rate at 1920x1080 with the default 48-instance mixed scene;
- frame rate at the 160-instance limit;
- triangle count and memory by geometry variant.

Optimize geometry density or instance count before introducing a shadow/LOD
system. The static data should be cheap enough that score-driven regeneration
remains acceptable, even if not suitable at 60 live updates per second.

## Risks and responses

1. **The result looks like scaled pebbles.** Keep taller and more architectural
   silhouettes, use separate monolith and strata geometry, and make the stone
   circle a required review preset.
2. **Repeated vertices reveal copied rocks.** Combine seeded scale, aspect,
   yaw, tilt, variant geometry and two-color instance tint; validate a broad
   camera view rather than a single close-up.
3. **Terrain bases float or clip.** Generate from the same height sampler,
   embed a bounded fraction and inspect rolling terrain at low angles.
4. **Spacing becomes an expensive rejection loop.** Bound retries and accept a
   best candidate after the cap; document that spacing is not collision.
5. **Erosion creates holes, inverted normals or spikes.** Clamp displacement,
   regenerate normals, and test finite positions/normals for extreme erosion.
6. **Material colors are confusing to play.** Use `color` as the primary tint and
   `variationColor` as the per-instance alternate, with neutral material
   multiplication and tested live updates.
7. **Stone circles look rigid.** Keep small seeded angular/radial jitter,
   variation in height and lean, and an uneven rather than perfectly repeated
   top line.
8. **A forest or physics feature grows from the idea.** Keep collisions,
   destruction, vegetation placement and rock movement deferred. Add only
   formation geometry needed for the three planned presets.

## Deferred work

- Physics, rigid bodies and collisions with other elements
- Fracture, erosion over time and destruction
- Rock pools, moss, snow or biome-driven material selection
- Boolean carving, holes and authored meshes
- GPU displacement and tessellation
- LOD, cliff meshes and very large landscapes
- Automatic exclusion zones around trees, buildings or paths
- Importing scan assets or external 3D models

## Done when

Rock formations are **Usable** under the generator definition of done: API v1
compliant, deterministic, terrain-aware, instanced, disposable, covered by the
three presets, registered in the studio, saved/reloaded in compositions,
documented with limits, verified at 1080p, and backed by fixed-seed captures for
the stone circle and desert outcrop.
