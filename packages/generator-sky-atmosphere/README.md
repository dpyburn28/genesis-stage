# Versatile Sky and Atmosphere

`@gen-stage/generator-sky-atmosphere` provides the `sky-atmosphere` definition:
an art-directed day, twilight, and night dome with a sun disc, moon, procedural
stars, and two bounded procedural cloud layers.

The flat v1 schema is score-friendly. Its four presets (`clear-day`,
`dramatic-sunset`, `clear-night`, and `overcast-weather`) are ordinary parameter
overrides. `seed` regenerates cloud offsets and the star seed; all visual
controls update the existing material in place.

`field.sun` and `field.wind` are optional. With `sunSource: field`, field sun
direction is sampled at the origin and field color/intensity multiply the
generator controls. Missing, zero, or invalid fields use the explicit internal
sun. Wind direction blends into each cloud direction according to
`windInfluence`. Selecting manual modes never depends on provider presence.

Cloud drift and twinkling use absolute `ctx.time.t`. The effective time is
`ctx.time.t * timeScale`, so seek operations are deterministic; changing speed,
direction, or time scale at a fixed time intentionally causes a phase jump.

The generator supplies visual sky content only. It does **not** add a
`DirectionalLight`, alter scene background, or light scenery; pair it with the
`sun` bundle when scene lighting is needed. This is not a radiometric solver,
volumetric-cloud model, astronomical catalog, or weather simulation.
