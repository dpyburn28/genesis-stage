# Parametric tree

The tree package provides a seeded `tree` generator. Its 3D growth uses golden-angle laterals, sympodial leaders, light-dependent growth and branch shedding, and bounded reiteration. Generation is separate from rendering, and age is a view over the generated birth/death skeleton.

The renderer derives pipe-model radii, sweeps smoothed tapered tubes for branches and roots, and draws species-specific instanced leaf cards. Changing age rebuilds only the visible geometry; frame updates are limited to terrain placement and a small wind lean.

## Roles

- `tree`: generator

## Optional capabilities

- `field.height`: places the tree base on terrain
- `field.wind`: gently influences growth direction and applies a small live crown lean
- `field.sun`: reads the shared scene lighting through the sun bundle

Missing fields fall back to flat placement and calm wind.

## Limits

- Maximum skeleton size: 24,000 nodes
- Structural growth horizon: 80 steps
- Display lifespan: 300 years
- Ground, forest, 2D view, grass and studio UI are intentionally out of scope

## Parameters

Structural parameters such as species, angle, branching and apical dominance regenerate the skeleton. `age` only derives visible growth and shedding without re-running generation. Bark and leaf colors update without regenerating the skeleton.

The Oak preset follows the audited prototype's growth values, including its broadleaf sympodial habit, reiteration, and root spread. The target for visual comparison is the mature tree capture in [`docs/reference`](../../docs/reference/README.md); the excluded studio, ground, and forest systems are not part of this package.

Presets:

- `oak`
- `poplar`
- `pine`

The package imports only the contract and Three.js.
