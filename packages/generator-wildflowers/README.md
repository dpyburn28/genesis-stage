# Wildflowers

A seeded patch of stylized flowers for Gen-Stage. It is an API v1 generator;
it optionally reads `field.height` for ground placement and `field.wind` for
sway. Without those fields it uses flat ground and still flowers. Wind is
sampled on an 8-by-8 grid per update, so nearby flowers share an approximate
breeze rather than each sampling the field separately.

Controls: seed, count, field size, clustering, height, bloom size, two bloom
colors, stem color and sway. Count, field size and clustering regenerate the
patch and are not score-automatable; appearance and sway update without
regeneration. The three shipped presets are Meadow mix, Scattered daisies and
Windswept blooms.

Run `npm run demo` from the workspace and select **Wildflower meadow** for the
studio scene, or open `/wildflowers.html` for a standalone host. The standalone
host registers the generator independently of the studio.

The flowers are stylized rather than botanical models; stems bend as a whole,
and blooms do not collide with grass or other objects. High counts increase CPU
and rendering cost.
