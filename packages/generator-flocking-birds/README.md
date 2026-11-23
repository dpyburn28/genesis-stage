# Flocking birds

A seeded flock of stylized bird silhouettes migrating around a circular path. This
API v1 generator has no field requirements. Bird offsets and wingbeat phases
are seeded; positions and wing motion are calculated from the performance
clock, making the same seed, parameters and time reproducible.

Controls: seed, count, spread, altitude, path radius, speed, cohesion,
separation, wander, wingbeat rate, size and color. Count and seed regenerate the flock and are not
score-automatable; the other controls update live. Presets: Distant flock,
Circling birds and Wide formation.

Run `npm run demo` and select **Bird flight** in the studio. Preview **Sample:
bird flight** to animate spread, or open `http://localhost:5173/birds.html`
for a standalone host.

Each bird follows a seeded, independent epicyclic trajectory inside the moving
flock envelope. Its heading and pitch come from its own local motion derivative,
so increasing spread exposes individual movement instead of rotating a rigid
formation. Cohesion controls adherence to the migration circle, separation
controls relative spacing, and wander controls local radial and altitude drift.
This is deterministic procedural flock motion rather than a force-integrated
boid solver. The birds do not avoid terrain or other objects,
and altitude is world-space. Changing speed, path radius or wingbeat rate can
shift animation phase abruptly because motion is calculated from current time
rather than integrated trajectories. Large counts increase CPU and rendering
cost.
