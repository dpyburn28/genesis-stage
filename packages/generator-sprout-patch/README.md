# Sprout Patch

A seeded scatter of small, upright instanced sprouts, with no field dependencies.

| Parameter | Default | Range | Change cost |
| --- | --- | --- | --- |
| count | 24 | 4-96 | Regenerate |
| spread | 4 | 0.5-12 | Regenerate |
| seed | 1 | - | Regenerate |
| color | `#79b86c` | - | Uniform |

Select **Guide trial** in the studio to view Sprout Patch alongside Orbit Dots. These are small, static shapes centered at the origin; they may be hidden by terrain in larger scenes. Run `npm test -- packages/generator-sprout-patch/src/index.test.ts` for the runtime example and tests.
