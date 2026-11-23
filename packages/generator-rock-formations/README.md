# Rock formations

Seeded, terrain-aware stones and outcrops for Gen-Stage. This API v1 generator
supports scattered boulders, standing-stone circles and arcs, and layered
outcrop clusters. It reads `field.height` optionally and otherwise places the
formation on a flat y = altitude plane. Optional `field.sun` supplies the
direction of a soft built-in light, so rocks remain visible in scenes without
Three.js lights; conventional scene lights also contribute.

Controls: formation, shape, count, area, spacing, circle radius, arc angle,
scale, variation, aspect, lean, erosion, layers, altitude, yaw spread,
roughness and two tint colors. Structural and placement controls regenerate.
The material controls update live and can be used in scores. Presets:
Scattered boulders, Stone circle and Desert outcrop.

Run `npm run demo` and select **Stone circle** or **Desert outcrops** in the
studio. Open `http://localhost:5173/rocks.html` for a standalone host that
works without terrain.
Earlier fixed-seed captures are stored in
[`rock-formations-stone-circle.png`](../../docs/reference/rock-formations-stone-circle.png)
and
[`rock-formations-desert-outcrop.png`](../../docs/reference/rock-formations-desert-outcrop.png).

Rocks use deterministic, grounded procedural geometries, including slab-like
standing stones and stepped outcrops, and at most three instanced draw calls.
Scatter spacing is an artistic guide rather than collision handling. Rocks
do not move, fracture, cast shadow onto each other by custom logic, or receive
physics. Terrain contact is an embedded base approximation, not a collision
surface. The first release limits a formation to 160 instances.
