# Rain

A seeded, bounded volume of falling line streaks for Gen-Stage. This API v1
generator reads `field.wind` optionally; without it, rain falls vertically.
Wind is sampled on an 8-by-8 horizontal grid, and the current sample controls
each streak's lean and approximate lateral drift.

Controls: seed, capacity, density, field size, volume height, base height, fall
speed, streak length, wind influence, opacity and color. Density and appearance
can be adjusted live or driven by a score; seed and capacity regenerate the
volume and are not score-automatable. Presets: Drizzle, Steady rain and
Wind-driven rain.

Run `npm run demo` and select **Rainy meadow** in the studio; select **Sample:
rain study** and preview it to see the density change over time.
Open `http://localhost:5173/rain.html` for a standalone host.

Streaks wrap within a fixed world-space volume and do not collide with terrain
or create splashes or wet surfaces. They use one-pixel WebGL lines. Motion is
calculated directly from the current time, speed and wind sample, not from
integrated trajectories: changing speed or wind can reposition drops abruptly.
This keeps repeated seeks deterministic but is not a physical rain simulation.
Large capacities increase CPU and rendering cost.
