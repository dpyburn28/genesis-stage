# Grass

The grass package provides a seeded `grass` generator and a `layer.wind-sway` shading layer.

## Roles

- `grass`: generator
- `layer.wind-sway`: vertex shading layer

## Requirements

- Optional `field.height`: places blade roots on the terrain
- Optional `field.wind`: bends blades through the shared wind shader chunk

Without either field, grass falls back to a flat field with no sway.

## Parameters

| Parameter | Effect | Description |
| --- | --- | --- |
| `seed` | regenerate | Rerolls blade positions and variation |
| `count` | regenerate | Number of instanced blades |
| `fieldSize` | regenerate | Area covered by the blade field |
| `bladeHeight` | rebuild | Maximum blade scale |
| `bladeWidth` | rebuild | Blade width |
| `heightVariation` | rebuild | Per-blade height variation |
| `color` | uniform | Base blade color |

The sway layer has `sway` and `tipScale` uniform parameters.

## Presets

- `meadow`
- `dense-turf`
- `windswept`

Grass uses one instanced mesh and never imports terrain or wind packages. The height and wind capabilities are resolved by the runtime.
