# Orbit Dots

A seeded ring of small instanced spheres, with no field dependencies.

| Parameter | Default | Range | Change cost |
| --- | --- | --- | --- |
| count | 48 | 8-160 | Regenerate |
| radius | 3 | 0.5-8 | Regenerate |
| seed | 1 | - | Regenerate |
| color | `#e9c46a` | - | Uniform |

Select **Guide trial** in the studio to view Orbit Dots alongside Sprout Patch. These are small, static shapes centered at the origin; they may be hidden by terrain in larger scenes. Run `npm test -- packages/generator-orbit-dots/src/index.test.ts` for the runtime example and tests.
