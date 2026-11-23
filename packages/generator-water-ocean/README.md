# Water and ocean

A seeded, animated finite water surface for Gen-Stage. It reads `field.wind`,
`field.sun` and `field.height` optionally, and works without them. The generator
provides no water-height field or physics.

Controls include surface size and resolution, water level, wave height, length,
speed and direction, wind influence, choppiness, directional spread, wind speed
response, ripples, crest and shoreline foam, shallow depth range, four colors
and reflection strength. Visual controls update live;
resolution rebuilds the surface and seed regenerates its wave phases. Numeric
controls can be used in scores. Presets: Calm sea, Coastal shallows and Stormy
ocean.

| Controls | Purpose |
| --- | --- |
| `seed` | Seeded wave phases and direction offsets |
| `size`, `resolution`, `waterLevel` | Surface footprint, mesh subdivisions and height |
| `waveHeight`, `waveLength`, `waveSpeed`, `waveDirection`, `windInfluence` | Large-wave shape and wind-aligned motion |
| `waveChoppiness`, `waveSpread`, `windSpeedResponse` | Lateral wave flow, directional variety and wind-energy response |
| `rippleStrength`, `foamStrength`, `shoreFoam`, `shoreWidth` | Surface detail and approximate foam |
| `waterColor`, `shallowColor`, `foamColor`, `reflectionColor`, `reflectionStrength` | Surface styling |

Run `npm run demo` and select **Coastal water** in the studio, or open
`http://localhost:5173/water.html` for a standalone preview. **Sample: Water
study** animates wave height, speed and foam.

Fixed-seed previews: [Coastal water](../../docs/reference/water-coastal.png)
and [Stormy ocean](../../docs/reference/water-stormy.png).

The surface is opaque: depth colors are approximate and underwater objects are
not visible. Reflection is an art-directed tint and sun highlight, not a
reflection of the sky or scene. Foam and shallows use a 65 x 65 sampled terrain
grid refreshed on updates, so narrow shorelines may be missed. The dune field
returns zero outside its footprint; its bounds are not available to the water,
so keep a coastal surface within the terrain footprint to avoid false shallows.
The minimum effective wave length is four times the mesh spacing
(`4 * size / resolution`), even if the configured value is smaller.

The mesh uses three seeded, horizontally displaced Gerstner-style wave bands.
When a wind field exposes direction metadata, the stable configured heading is
used instead of rotating the ocean from each animated velocity sample; velocity
magnitude controls propagation energy. Without metadata, the sampled horizontal
direction is used. This remains an art-directed bounded surface, not a fluid
solver.

Waves are calculated from absolute time. Changing speed, direction or wind can
change their phase abruptly, but backward seeks remain reproducible. The mesh
is finite; true reflections, refraction, breaking surf, buoyancy, wakes and
fluid simulation are not implemented. A 1920 x 1080 performance measurement
is not a guarantee of performance on other hardware.

On an Apple M2 using the integrated browser's ANGLE Metal renderer, a brief
20-frame `requestAnimationFrame` smoke check at a 1920 x 1080 drawing buffer
showed a 16.7 ms median interval for both 128 and 256 subdivisions, with and
without the coastal terrain. Maximum observed intervals were 17.2-17.7 ms.
One synchronous resolution edit took 5.8 ms to switch to 256 with terrain and
1.1 ms to switch back to 128 without terrain. These are short, vsync-limited
browser observations, not GPU timings or a sustained 60 fps benchmark.
