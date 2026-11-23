# Fog banks

A seeded field of low, soft fog billboards for Gen-Stage. Banks drift through a
bounded world-space area and repeat their shape and position from the absolute
score time. The API v1 generator reads `field.height` and `field.wind`
optionally; without them it drifts at world-space altitude in the configured
direction.

Controls: seed, bank count, area, bank size, bank height, altitude, density,
softness, drift speed, drift direction, wind influence, turbulence and color.
Only seed and bank count regenerate; all appearance and motion controls update
live. Presets: Ground mist, Rolling fog and Desert haze.

Run `npm run demo` and select **Foggy meadow** in the studio. Preview
**Sample: Fog drift study** to animate density and drift, or open
`http://localhost:5173/fog.html` for the standalone host.
An earlier fixed-seed studio look is captured in
[`docs/reference/fog-banks-ground-mist.png`](../../docs/reference/fog-banks-ground-mist.png).

Fog uses transparent, camera-facing quads with layered seeded noise and
irregular feathered edges rather than a volumetric simulation. It does not cast or receive shadows, scatter light, or
apply a shared scene-depth fog. Height is sampled from the optional terrain
field at each update. Motion is calculated directly from current time and
wind, so changing speed can reposition a bank abruptly while preserving
deterministic seeks. High density and large banks increase transparent
overdraw. The initial limit is 48 banks in one instanced draw call.
