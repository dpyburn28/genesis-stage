# Pebbles

An independent instanced pebble generator with seeded placement and an optional `field.height` requirement. It provides no fields.

| Parameter | Meaning | Default |
| --- | --- | --- |
| seed | Editable seed combined with the composition seed | 1 |
| count | Number of pebbles | 100 |
| area | Width of the square placement area | 100 |
| size | Base pebble size | 2 |
| color | Pebble color | `#8a8478` |

Register `pebbles` with a host's `DefinitionRegistry` and reference `pebbles` in a composition. The lifecycle test is a runnable example: `npm test -- packages/generator-pebbles/src/index.test.ts`. The schema offers up to 5,000 instances; this is a UI range, not a measured performance guarantee.
