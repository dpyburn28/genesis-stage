# Manifesto

> **Status:** Canonical, stable.

We build instruments, not scenes.

**The world is shared.** Wind belongs to the world, not to the grass. Ground belongs to the world, not to the tree. Things that grow, sway or scatter ask the world what it is like and respond. Because they ask instead of reaching into each other, any new thing can join the scene and immediately feel like it belongs.

**Tuning is playing.** Changing a parameter should feel like touching a string: immediate, continuous, never a rebuild. The distance between an idea and its effect on screen should be as short as we can make it. A scene is not finished by writing it. It is finished by playing it.

**A scene is a performance.** We compose, we rehearse, we take. The same composition can be played many ways, and each take is its own thing. Because the clock is ours and the seeds are fixed, a take can be reproduced exactly, and a good moment is never lost to chance.

**Everything is data.** Parameters, presets, compositions, variations and scores are plain, readable, versioned files. Code changes, GPUs change, libraries change. The work people made must still open in five years. Saved work outlives the code that made it, so migration is a duty, not a nicety.

**Small contract, strict boundaries.** A generator knows the contract and nothing else. It never knows the studio exists. The studio loads generators and never depends on any one of them. This is what lets a new generator be built in an afternoon without touching anything else, and what lets old ones keep working.

**Organic over mechanical.** The goal is scenes that feel alive: drift, sway, growth, variation without repetition. We prefer rules that produce natural behavior over assets that imitate it. When a choice must be made, we choose the one that looks and moves like something alive.

**Built to last.** Stable public APIs, honest documentation and recorded decisions are part of the work, not an afterthought. We would rather ship fewer things that stay true than many things that rot.

## Principles in brief

1. Generators never know about the studio.
2. The world is shared through fields, not through links between generators.
3. Everything is data, and every format is versioned.
4. Same seed and same score give the same frames.
5. Saved work outlives code, so migrations are mandatory.
6. Playing comes before configuring.
7. A small contract with strict boundaries beats a large one with flexible ones.
