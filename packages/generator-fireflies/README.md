# Fireflies

A seeded field of drifting, softly pulsing firefly sprites. This API v1
generator has no field requirements. Its animation uses the performance clock,
so the same seed, parameters and time reproduce the same state on a given
graphics setup.

Controls: seed, count, area, altitude, height, drift, drift rate, pulse rate,
synchronization, glow size, brightness and color. Count and seed regenerate the
field and are not score-automatable; the other controls update live. Presets:
Scattered sparks, Synchronized glow and Quiet dusk.

Run `npm run demo` and select **Firefly dusk** in the studio. Preview **Sample:
firefly study** to animate brightness, or open
`http://localhost:5173/fireflies.html` for a standalone host.

The glow is an additive sprite, not a light cast on nearby objects. Glow size
is in screen pixels and may be limited by the graphics device. Altitude is
world-space and does not follow terrain; drift can carry sprites outside the
initial area. Changing drift or pulse rate can shift animation phase abruptly
because motion is calculated directly from the current time. Large counts or
glow sizes increase rendering cost.
