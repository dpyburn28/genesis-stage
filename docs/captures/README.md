# Gen-Stage captures

These are screenshots of Gen-Stage's own output, kept as fixed-seed visual checks for the delivered packages. They are not parity targets; the original port-target captures live in [`../reference/`](../reference/README.md). Completed implementation plans are in [`../records/`](../records/).

## Package captures

| File | Composition | Settings | Purpose |
| --- | --- | --- | --- |
| [`water-coastal.png`](water-coastal.png) | [`Coastal water`](../../apps/studio/public/water-composition.json) | Seed 17, Coastal shallows preset, studio camera, early live frame | Shoreline and shallow-water appearance. |
| [`water-stormy.png`](water-stormy.png) | Standalone water demo | Seed 17, Stormy ocean preset, early live frame | Open-water waves and crest foam without fields. |
| [`fog-banks-ground-mist.png`](fog-banks-ground-mist.png) | [`Foggy meadow`](../../apps/studio/public/fog-composition.json) | Seed 7, Ground mist preset, fixed studio camera | Fixed-seed visual check for terrain-following fog and soft bank edges. |
| [`rock-formations-stone-circle.png`](rock-formations-stone-circle.png) | [`Stone circle`](../../apps/studio/public/rocks-circle-composition.json) | Seed 7, Stone circle preset, fixed studio camera | Formation layout, monolith variation, grass interaction and terrain embedding. |
| [`rock-formations-desert-outcrop.png`](rock-formations-desert-outcrop.png) | [`Desert outcrops`](../../apps/studio/public/rocks-desert-composition.json) | Seed 13, Desert outcrop preset, fixed studio camera | Layered broad silhouettes, tint variation and dune placement. |

## Sky and atmosphere

Fixed captures use composition seed **1701**. They cover the four presets plus early and late frames of the Sky study score. See the [Versatile Sky and Atmosphere Implementation Plan](../records/Versatile%20Sky%20and%20Atmosphere%20Implementation%20Plan.md) for the validation notes.

| File | Preset / state | Purpose |
| --- | --- | --- |
| [`sky-atmosphere/clear-day-seed-1701.png`](sky-atmosphere/clear-day-seed-1701.png) | Clear day | Daylight balance, sun disk and horizon haze. |
| [`sky-atmosphere/clear-night-seed-1701.png`](sky-atmosphere/clear-night-seed-1701.png) | Clear night | Moon, stars and night palette. |
| [`sky-atmosphere/dramatic-sunset-seed-1701.png`](sky-atmosphere/dramatic-sunset-seed-1701.png) | Dramatic sunset | Warm low-sun gradient and cloud lighting. |
| [`sky-atmosphere/overcast-weather-seed-1701.png`](sky-atmosphere/overcast-weather-seed-1701.png) | Overcast weather | Soft diffuse light and cloud cover. |
| [`sky-atmosphere/sky-study-early-seed-1701.png`](sky-atmosphere/sky-study-early-seed-1701.png) | Sky study, early frame | Score-driven transition at the start of the study. |
| [`sky-atmosphere/sky-study-late-seed-1701.png`](sky-atmosphere/sky-study-late-seed-1701.png) | Sky study, late frame | Score-driven transition at the end of the study. |

## Caveats

- **Fixed-seed checks, not benchmarking.** These captures show appearance at a single composition seed; they say nothing about sustained frame rate.
- **Composition settings matter.** Compare against the linked composition and preset, not only the image.
- **Live-only effects stay live.** Feedback effects such as datamosh declare `deterministic: false` and must not be compared in offline or scored renders.
