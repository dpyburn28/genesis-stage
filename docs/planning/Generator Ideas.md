# Generator Ideas

> **Status:** In progress.

A place to collect generator and package ideas worth exploring. Add ideas when
they are proposed or selected for keeping; inclusion is not a commitment to
build them. Move entries between sections as their status changes. When an
idea is implemented, keep its original description, link its package and demo,
and note major deferred features. Keep detailed plans and milestones elsewhere.

## Ideas

New generator, effect, layer, field and simulation ideas are collected in the
[Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md).

## In progress

### Mushroom colonies

Clusters with varied caps and stems that grow through both age and a scored
performance. Controls include species, density, age and palette.

- Plan: [Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md)

### Falling leaves

Wind-coupled drifting leaves for a seasonal look. Controls include count, leaf
shape, wind coupling, fall speed and palette.

- Plan: [Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md)

### Crystals

Clustered crystal or ice formations. Controls include cluster size, elongation,
color and reflectivity.

- Plan: [Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md)

### Aurora

Shader-driven aurora curtains for night scenes. Controls include band count,
color, intensity and motion.

- Plan: [Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md)

### Storm (bundle)

A lightning generator, a deterministic flash light and a shared flow field in
one bundle, matching the sun and terrain bundle pattern.

- Plan: [Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md)

### Flocking birds (simulation)

The time-based bird generator is replaced by a seeded boid simulation with
checkpoint replay, keeping the `flocking-birds` ID.

- Plan: [Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md)

### Smoke

A rising plume and embers advected by the shared wind, with a campfire bundle as
a follow-on.

- Plan: [Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md)

### Ripple

Expanding surface waves that feed the water surface.

- Plan: [Visual and Weather Packages Plan](Visual%20and%20Weather%20Packages%20Plan.md)

### Versatile sky and atmosphere

A comprehensive, highly tunable sky for day, night and transitions between
them, designed for both realistic and expressive, stylized looks. Rather than
relying only on fixed presets, its components could be adjusted independently:

- Atmosphere and horizon: color, haze, visibility, scattering and gradients.
- Daylight and twilight: sun position, size, glow, colors and time of day.
- Night sky: stars, density, brightness, color, twinkle and a configurable moon.
- Clouds and weather: coverage, shapes, layers, color, movement and mood.

Controls could support animated changes and smooth day-to-night transitions,
while allowing deliberately nonphysical palettes and combinations. The sky
could coordinate with shared sun and wind fields where available, with presets
as starting points rather than limits on its look.

- Plan: [Versatile Sky and Atmosphere Implementation Plan](../records/Versatile%20Sky%20and%20Atmosphere%20Implementation%20Plan.md)

## Implemented

### Water and oceans

Water surfaces ranging from calm coastal water to open ocean and stormy seas,
with styles from naturalistic to highly stylized. Controls could include
water color and clarity, depth, wave height, scale, direction and speed,
surface detail, reflections and foam. Shoreline interaction, shallow water
and breaking waves could add variety where water meets terrain.

The surface could respond to shared wind and animate over time, with presets
for different sea states and artistic looks.

- Package: [Water and ocean](../../packages/generator-water-ocean/README.md)
- Demo: [Coastal water](../../apps/studio/public/water-composition.json)
  and [Water study score](../../apps/studio/public/water-score.json)
- Plan: [Water and Oceans Implementation Plan](../records/Water%20and%20Oceans%20Implementation%20Plan.md)
- Limits: Finite opaque surface with approximate depth, foam and reflection;
  no refraction, breaking surf, buoyancy or fluid simulation.

### Rock formations

Seeded standing stones, boulders or layered desert outcrops placed on terrain.
Controls could include shape, scale, spacing and erosion, with presets ranging
from scattered rocks to a stone circle.

- Package: [Rock formations](../../packages/generator-rock-formations/README.md)
- Demo: [Stone circle](../../apps/studio/public/rocks-circle-composition.json)
  and [Desert outcrops](../../apps/studio/public/rocks-desert-composition.json)
- Plan: [Rock Formations Implementation Plan](../records/Rock%20Formations%20Implementation%20Plan.md)
- Limits: Static geometry with approximate terrain embedding; no physics,
  collisions, fracture or time-based destruction.

### Fog banks

Low banks of fog that drift over terrain, revealing and obscuring the
landscape. Controls could include density, altitude, color and drift.

- Package: [Fog banks](../../packages/generator-fog-banks/README.md)
- Demo: [Foggy meadow](../../apps/studio/public/fog-composition.json) and
  [Fog drift study score](../../apps/studio/public/fog-score.json)
- Plan: [Fog Banks Implementation Plan](../records/Fog%20Banks%20Implementation%20Plan.md)
- Limits: Transparent billboards rather than volumetric lighting; no fog
  shadows, scattering or scene-wide distance fog.

### Flocking birds

Distant silhouettes that sweep across the sky in loose groups. Controls could
include flock size, spread, speed and flight path. A time-based approach could
be a simpler first version than a full simulation.

- Package: [Flocking birds](../../packages/generator-flocking-birds/README.md)
- Demo: [Bird flight](../../apps/studio/public/birds-composition.json) and
  [Bird flight score](../../apps/studio/public/birds-score.json)
- Deferred: Individual flock interactions and obstacle avoidance.

### Fireflies

Glowing points that drift through the scene with synchronized or scattered
pulses. Controls could include population, drift, pulse rate and glow color.

- Package: [Fireflies](../../packages/generator-fireflies/README.md)
- Demo: [Firefly dusk](../../apps/studio/public/fireflies-composition.json) and
  [Firefly study score](../../apps/studio/public/fireflies-score.json)
- Limits: The glow does not light the scene; altitude does not follow terrain.

### Wildflowers

Seeded clusters among the grass that follow terrain and sway in the shared
wind. Controls could include density, palette, bloom size and clustering.

- Package: [Wildflowers](../../packages/generator-wildflowers/README.md)
- Demo: [Wildflower meadow](../../apps/studio/public/wildflowers-composition.json)
- Limits: Stylized flowers; no collisions with grass or other objects.

### Rain

Wind-blown streaks with adjustable intensity and angle. An initial version
could focus on the rain itself rather than wet surfaces.

- Package: [Rain](../../packages/generator-rain/README.md)
- Demo: [Rainy meadow](../../apps/studio/public/rain-composition.json) and
  [Rain study score](../../apps/studio/public/rain-score.json)
- Deferred: Terrain collisions, splashes and wet surfaces.
