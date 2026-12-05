# Gen-Stage Professional Studio Reference

This directory is a self-contained design handoff for implementing the approved
professional Gen-Stage Studio interface in another workspace.

The files here are **reference material**, not production architecture. Keep
this directory separate from the functional Studio source and give it to the
local AI as a visual, interaction, and feature-state specification.

## Contents

| File | Purpose |
| --- | --- |
| `prototype-professional.html` | Approved application structure and representative content |
| `prototypes.css` | Shared prototype styling used by the approved screen |
| `professional-revised.css` | Main professional Studio layout and component styling |
| `professional-final.css` | Final high-fidelity visual layer |
| `professional-revised.ts` | Prototype interactions, score editing behavior, and status feedback |
| `professional-selection-inspector.ts` | Role-aware inspector reference and audited definition schemas |
| `prototype-professional-landscape.png` | Static cinematic placeholder used by the prototype viewport |

All files are intentionally stored together in this directory for easy
download. Their original repository paths are noted below if the local AI needs
to compare them with the source application.

## Original paths

```text
apps/studio/prototype-professional.html
apps/studio/src/prototypes.css
apps/studio/src/professional-revised.css
apps/studio/src/professional-final.css
apps/studio/src/professional-revised.ts
apps/studio/src/professional-selection-inspector.ts
apps/studio/public/prototype-professional-landscape.png
```

## Important implementation rules

1. Treat this prototype as a **design and behavior specification**.
2. Do not replace the production application with this static prototype.
3. Preserve the real Three.js/WebGL viewport. The included landscape image is
   only a visual placeholder.
4. Preserve the existing project store, runtime, variation, scoring, recording,
   effect, rig, layer, field, and camera behavior.
5. Do not copy the hardcoded schemas in
   `professional-selection-inspector.ts` into production. Production inspectors
   should read definitions, schemas, presets, roles, and parameter effects from
   the existing `DefinitionRegistry` and panel abstractions.
6. Every visible production control should perform its real action or be
   clearly disabled with an explanation.
7. Keep score editing integrated into the persistent bottom workspace rather
   than restoring a modal editor.

## Correct definition IDs represented by the prototype

```text
sun
field.wind
field.density
grass
rock-formations
fireflies
simulation.sand
rig.orbit
effect.bloom
effect.color-grade
layer.snow
```

## Production modules the local AI should inspect

The exact files may evolve, but in the Gen-Stage repository the relevant
functional sources are:

```text
AGENTS.md
docs/README.md
apps/studio/src/main.ts
apps/studio/src/panel.ts
apps/studio/src/project.ts
apps/studio/src/camera.ts
apps/studio/src/scoring.ts
apps/studio/src/score-editor.ts
apps/studio/src/recording.ts
apps/studio/src/definitions.ts
packages/panel
packages/runtime
packages/contract
packages/project-store
```

## Recommended implementation phases

### 1. Application shell

Adapt the functional Studio to the approved layout:

- Top application bar
- Left composition hierarchy
- Real central viewport
- Right inspector
- Persistent bottom score workspace
- Status and recording bar

Move existing functionality into the shell before changing its internal
behavior.

### 2. Selection model

Create one typed selection state that distinguishes elements, layers, effects,
and rigs. The hierarchy and inspector should consume the same selection state.
Do not infer behavior from display names or CSS classes.

An appropriate conceptual shape is:

```ts
type StudioSelection =
  | { kind: "element"; id: string }
  | { kind: "layer"; elementId: string; layerId: string }
  | { kind: "effect"; id: string }
  | { kind: "rig"; id: string };
```

### 3. Composition hierarchy

Render the tree from live composition state:

```text
composition.elements
composition.elements[].layers
composition.rigs
composition.effects
```

Resolve titles, roles, and schemas through the registry. Show real enabled,
mix, variation, and ordering state.

### 4. Role-aware inspector

Adapt the existing panel/schema renderer instead of building a second control
system.

- Elements, bundles, fields, and simulations: transform, variation state,
  preset, schema, layers where supported, ordering, removal
- Layers: parent and shader context, variation state, preset, schema, ordering,
  removal
- Effects: enabled, mix, variation state, preset, schema, stack ordering,
  removal
- Rigs: variation state, preset, schema, ordering, removal

Camera, Stage, Bindings, and Field remain global inspector tabs. They do not
replace the selected entry's definition inspector.

### 5. Real structural editing

Connect all controls to existing runtime and project APIs:

- Parameter updates
- Transform updates
- Preset application and saving
- Variation overrides
- Add, remove, and reorder operations
- Effect enabled state and mix
- Layer management
- Base-composition versus variation behavior

### 6. Integrated score editing

Move the existing score functionality into the persistent bottom timeline:

- Track list
- Keys and cues
- Playhead
- Key/cue inspector
- Live viewport evaluation
- Score metadata
- Autosave
- Offline export

Derive automatable targets from live schemas. Do not hardcode the example
target used by the prototype.

### 7. Top-level workflows

Connect project, composition, variation, save, undo/redo, problems, recording,
export, and clean-view controls to their real implementations.

### 8. Visual polish and verification

Apply the final typography, spacing, colors, focus states, scrolling behavior,
and compact layout only after the functional structure is stable.

Add targeted tests for selection, mutations, variations, effect/rig/layer
actions, score editing, save scheduling, and editing locks. Run the repository's
prescribed checks before completion.

## Prompt for the local AI

Copy the following prompt into the local AI session:

```text
Implement the approved professional Gen-Stage Studio design using the reference
files in this directory.

Read the repository's AGENTS.md and docs/README.md before editing. Inspect the
existing functional Studio, runtime, project store, panel renderer, camera,
scoring, recording, and definition registry before proposing changes.

The reference directory is a visual, interaction, and feature-state
specification. It is not production architecture.

Requirements:

1. Adapt the existing functional Studio rather than replacing it with the
   static prototype.
2. Keep the real Three.js/WebGL viewport. Do not use the included landscape
   image as the production viewport.
3. Preserve all existing project, composition, variation, preset, binding,
   score, recording, effect, rig, layer, field, simulation, and camera
   functionality.
4. Use DefinitionRegistry and existing schema/panel abstractions in production.
   Do not duplicate the hardcoded schema table from the reference inspector.
5. Build the hierarchy from live composition state.
6. Use a typed selection model for elements, layers, effects, and rigs.
7. Make the inspector role-aware and ensure a selection never shows controls
   belonging to another definition.
8. Keep Camera, Stage, Bindings, and Field Visualizer as global inspector tabs.
9. Integrate the real score editor into the persistent bottom workspace.
10. Every visible control must perform its real action or be clearly disabled
    with an explanation.
11. Preserve base-composition and variation editing semantics.
12. Follow the repository's exact test, typecheck, build, and formatting
    instructions.

Before editing, respond with:

- Your understanding of the current architecture
- The files and modules you expect to modify
- A phased implementation plan
- Major regression risks
- The narrow verification planned for each phase

Implement in small coherent phases. Reuse existing APIs and abstractions. Do not
begin with a broad rewrite.
```

## Acceptance criteria

- The functional Studio visually matches the approved reference.
- The actual rendered scene remains visible and interactive.
- Every hierarchy selection displays its own live schema.
- Parameter edits update the runtime and use the correct persistence path.
- Base composition and variation edits remain distinct.
- Effects expose enabled state, mix, presets, schema, ordering, and removal.
- Rigs expose variation state, presets, schema, ordering, and removal.
- Layers expose parent context, presets, schema, ordering, and removal.
- Score editing is persistent, integrated, and reevaluates the viewport.
- Project, recording, and export behavior is not regressed.
- Keyboard navigation and focus behavior remain accessible.
- The repository's required verification commands pass.

## Viewing note

Because the files have been flattened into one reference directory, their
original absolute-style HTML and TypeScript imports are not intended to run
directly here. Open the HTML and source files for inspection, or copy them back
to their original repository-relative paths if a runnable prototype is needed.
