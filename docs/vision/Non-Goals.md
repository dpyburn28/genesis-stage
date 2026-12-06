# Non-Goals

> **Status:** Historical v1 scope snapshot.

This list is as important as the scope. Each item is something the project deliberately will not become, with the reason, so it can be revisited on purpose instead of by drift.

- **Not a game engine.** No physics, entity-component system, input mapping, asset pipeline or gameplay layer. The output is recorded performance, not interactive play. *Scoped exception (ADR-025):* a rigged model may be imported and shipped as its own generator package, but there is still no general asset pipeline, streaming or runtime asset browser.
- **Not a renderer.** Three.js renders. This project composes and controls. It does not replace or wrap Three.js behind an abstraction that hides it.
- **Not a general 3D editor.** No mesh sculpting, manual object placement tools, imported model editing or scene-graph outliner. Things are generated or imported as packaged generators, not hand-built. *Scoped exception (ADR-025):* you may import a finished rigged model and control its clips/materials through a generator, but you cannot edit its mesh, skeleton or materials in-app.
- **Not a node-graph shader editor.** Shading layers and effects are authored in code and tuned by parameters. A visual shader graph is a separate project. The shader backend is settled: GLSL injection first, with a neutral layer interface (ADR-010).
- **Not a video editor or compositor.** The studio records takes. Editing, cutting, grading and compositing them happens elsewhere. In-studio cuts belong to the score and rigs, not to a timeline of clips.
- **Not a multi-user or hosted service.** No accounts, collaboration, cloud storage or sharing platform in the foreseeable plan. Compositions are files and can be shared as files.
- **Not a mass-market product.** It is built for one author's workflow and craft. Features exist because they serve making and performing scenes, not because an audience might want them.
- **Not a bag of cross-wired generators.** Generators will not import or call each other. If two things need to interact, they do it through a field or a shared service. A convenient shortcut that breaks this is rejected.
- **Not wall-clock driven.** Nothing in generation or animation may depend on real elapsed time or unseeded randomness. If it cannot be reproduced from seed and score, it does not belong in a recordable performance.
- **Not a promise of every browser or device.** Chromium on a capable desktop is the target. Mobile and cross-browser parity are not goals.
- **Not stateless-versus-stateful by accident.** Simulations are out of v1. They will be admitted only once they can be replayed or checkpointed, so scrubbing and deterministic rendering are not broken. The desert's sand particles are the concrete case: the original is stateful, so v1 ships dunes, sky, sun and wind without it (ADR-019).
- **Not in v1.** Scores and automation, offline rendering, simulations, an editor timeline, and sharing. These are planned or possible, but nothing in v1 may depend on them being built.
- **Not locked in early.** Keep the contract at `apiVersion 0` through M6. Freeze in M7 only after grass, tree, wind, sun, dune terrain and a representative effect path have exercised it, and runtime API-version enforcement is in place. Separate repositories wait for the same evidence. The layer interface stays neutral and GLSL is only the first backend (ADR-010, ADR-013).
