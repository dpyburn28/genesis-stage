import type { CompositionFile } from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, PerformanceClock, Stage } from "@gen-stage/runtime";
import { Color } from "three";
import { createCameraController } from "./camera";
import { createProjectStore } from "./desktop-store";
import { demoSceneFiles, type DemoSceneId } from "./demo-scenes";
import { definitions } from "./definitions";
import { createHistoryController } from "./history";
import { createHierarchyController } from "./hierarchy";
import { createPanelController } from "./panel";
import { createProjectController } from "./project";
import { createRecordingController } from "./recording";
import { createScoringController } from "./scoring";
import { createSelectionController } from "./selection";
import { StudioState, queryStudioElements, type StudioContext } from "./studio-context";
import { createViewportController } from "./viewport";
import "./style.css";

const elements = queryStudioElements();
const state = new StudioState();
const registry = new DefinitionRegistry();
for (const definition of definitions) registry.register(definition);
const stage = new Stage(elements.canvas, [1920, 1080]);
stage.scene.background = new Color("#111827");
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);
const store = createProjectStore();

const ctx = {
  elements,
  registry,
  stage,
  runtime,
  store,
  definitions,
  shippedPresets: definitions.flatMap((definition) => definition.presets ?? []),
  state,
} as unknown as StudioContext;

ctx.history = createHistoryController(ctx);
ctx.camera = createCameraController(ctx);
ctx.selection = createSelectionController(ctx);
ctx.viewport = createViewportController(ctx);
ctx.panel = createPanelController(ctx);
ctx.hierarchy = createHierarchyController(ctx);
ctx.project = createProjectController(ctx);
ctx.scoring = createScoringController(ctx);
ctx.recording = createRecordingController(ctx);

function status(message: string): void {
  elements.projectStatus.textContent = message;
}

async function main(): Promise<void> {
  const response = await fetch("/composition.json");
  const initialComposition = await response.json() as CompositionFile;
  status("Loading scene assets…");
  await runtime.preloadAssets(initialComposition);
  state.composition = structuredClone(initialComposition);
  state.baseComposition = structuredClone(initialComposition);
  ctx.project.initializeElementDefinitions();
  if (ctx.project.applyBaseComposition(initialComposition)) {
    status("Demo only — open a project folder to save, create variations, or record.");
  }
  await ctx.scoring.refreshChoices();
  const stageClock = new PerformanceClock();
  stage.start(stageClock, (clock) => {
    if (state.offlineAbort) return;
    if (state.scorePlayer) {
      ctx.scoring.tick(clock.dt);
    } else if (!state.scoreBusy) {
      if (state.cameraLookAtMode === "element") ctx.camera.applyLookAtElementTarget();
      runtime.clock.advance(clock.dt);
      runtime.update();
    }
    ctx.camera.updateTargets();
    ctx.viewport.updateFieldVisualizer();
    ctx.camera.syncPanel();
  }, () => { if (!state.offlineAbort) runtime.render(); });

  elements.openProjectButton.addEventListener("click", () => void ctx.project.openProject());
  elements.saveCompositionButton.addEventListener("click", () => void ctx.project.writeActiveComposition());
  elements.saveCompositionAsButton.addEventListener("click", () => void ctx.project.saveCompositionAs());
  elements.addElementButton.addEventListener("click", () => {
    const definition = registry.get(elements.addDefinitionSelect.value);
    if (!definition || (!("members" in definition) && definition.role !== "generator" && definition.role !== "field" && definition.role !== "simulation")) {
      status("Choose a generator, field, simulation, or bundle to add");
      return;
    }
    void (async () => {
      try {
        await runtime.preloadDefinitions([definition]);
        ctx.project.editBaseComposition((draft) => {
          draft.elements.push({
            id: ctx.project.createElementId(definition.id),
            definition: definition.id,
            params: {},
          });
        });
      } catch (error) {
        status(error instanceof Error ? error.message : "Could not add element");
      }
    })();
  });
  elements.addEffectButton.addEventListener("click", () => {
    const definition = registry.get(elements.addEffectDefinitionSelect.value);
    if (!definition || "members" in definition || definition.role !== "effect") {
      status("Choose an effect to add");
      return;
    }
    ctx.project.editBaseComposition((draft) => {
      draft.effects ??= [];
      draft.effects.push({ id: ctx.project.createElementId(definition.id), definition: definition.id });
    });
  });
  elements.addRigDefinitionSelect.addEventListener("change", ctx.project.updateStudioControls);
  elements.addRigButton.addEventListener("click", () => {
    const definition = registry.get(elements.addRigDefinitionSelect.value);
    if (!definition || "members" in definition || definition.role !== "rig") {
      status("Choose a camera rig to add");
      return;
    }
    ctx.project.editBaseComposition((draft) => {
      draft.rigs ??= [];
      draft.rigs.push({ id: ctx.project.createElementId(definition.id), definition: definition.id });
    });
  });
  elements.createVariationButton.addEventListener("click", () => void ctx.project.createVariation());
  elements.saveVariationButton.addEventListener("click", () => void ctx.project.writeActiveVariation());
  elements.variationSelect.addEventListener("change", () => void ctx.project.selectVariation(elements.variationSelect.value));
  elements.compositionSelect.addEventListener("change", () => void ctx.project.selectComposition(elements.compositionSelect.value));
  elements.demoSceneSelect.addEventListener("change", () => {
    const sceneId = elements.demoSceneSelect.value as DemoSceneId;
    if (!(sceneId in demoSceneFiles)) {
      status(`Unknown demo scene: ${elements.demoSceneSelect.value}`);
      return;
    }
    void ctx.project.loadDemoScene(sceneId).catch((error: unknown) => {
      status(error instanceof Error ? error.message : "Could not load demo scene");
    });
  });
  elements.cleanViewButton.addEventListener("click", () => {
    ctx.viewport.setCleanView(!document.body.classList.contains("clean-stage"));
  });
  elements.exitCleanViewButton.addEventListener("click", () => ctx.viewport.setCleanView(false));
  document.addEventListener("keydown", (event) => {
    const active = document.activeElement;
    const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement;
    if (event.key === "Escape") {
      if (document.body.classList.contains("clean-stage")) ctx.viewport.setCleanView(false);
      else if (state.selectedElementId || state.selection) ctx.selection.select(undefined);
      return;
    }
    if (typing) return;
    if (event.metaKey || event.ctrlKey) {
      const modKey = event.key.toLowerCase();
      if (modKey === "z") {
        event.preventDefault();
        if (event.shiftKey) ctx.history.redo();
        else ctx.history.undo();
      } else if (modKey === "y") {
        event.preventDefault();
        ctx.history.redo();
      }
      return;
    }
    if (event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "w") ctx.selection.setGizmoMode("translate");
    else if (key === "e") ctx.selection.setGizmoMode("rotate");
    else if (key === "r") ctx.selection.setGizmoMode("scale");
    else if (key === "g") ctx.viewport.toggleGrid();
    else if (key === "f") ctx.camera.focusSelection();
  });
  ctx.project.updateStudioControls();

  state.reloadTimer = window.setInterval(() => {
    if (!state.projectOpen || state.activeVariation || !state.compositionPath || state.scoreBusy || state.scorePlayer || state.scoreEditor) return;
    void store.readJson<CompositionFile>(state.compositionPath).then(async (next) => {
      if (state.scoreBusy || state.scorePlayer || state.scoreEditor) return;
      const json = JSON.stringify(next);
      if (json === state.lastCompositionJson) return;
      await runtime.preloadAssets(next);
      if (state.scoreBusy || state.scorePlayer || state.scoreEditor) return;
      if (ctx.project.applyBaseComposition(next, state.compositionPath)) {
        state.lastCompositionJson = json;
      }
    }).catch((error: unknown) => {
      status(error instanceof Error ? error.message : "Could not reload composition");
    });
  }, 1500);
}

window.addEventListener("beforeunload", (event) => {
  if (state.scoreEditor?.dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});

window.addEventListener("pagehide", () => {
  ctx.scoring.dispose();
  if (state.reloadTimer !== undefined) window.clearInterval(state.reloadTimer);
  if (state.saveTimer !== undefined) window.clearTimeout(state.saveTimer);
  if (state.variationSaveTimer !== undefined) window.clearTimeout(state.variationSaveTimer);
  ctx.recording.dispose();
  ctx.camera.dispose();
  runtime.disposeAssets();
});

void main();
