import { resolveVariation } from "@gen-stage/contract";
import type {
  CompositionFile,
  PresetFile,
  RegisteredDefinition,
  Schema,
  VariationFile,
} from "@gen-stage/contract";
import { Color } from "three";
import { definitions, generatorDefinitions } from "./definitions";
import { demoSceneFiles, type DemoSceneId } from "./demo-scenes";
import { promptText } from "./studio-dialog";
import { projectId, type StudioContext } from "./studio-context";

export interface ProjectController {
  loadEffectiveComposition(next: CompositionFile): boolean;
  applyBaseComposition(next: CompositionFile, path?: string, shouldResetHistory?: boolean): boolean;
  applyActiveVariation(next: VariationFile, path: string): boolean;
  editBaseComposition(edit: (draft: CompositionFile) => void): void;
  updateStudioControls(): void;
  initializeElementDefinitions(): void;
  createElementId(definitionId: string): string;
  writeActiveComposition(): Promise<void>;
  scheduleCompositionSave(): void;
  writeActiveVariation(): Promise<void>;
  scheduleVariationSave(): void;
  saveCompositionAs(): Promise<void>;
  createVariation(): Promise<void>;
  selectVariation(id: string): Promise<void>;
  selectComposition(id: string): Promise<void>;
  refreshVariationChoices(): Promise<void>;
  refreshCompositionChoices(selectedId?: string): Promise<void>;
  loadDemoScene(sceneId: DemoSceneId): Promise<void>;
  saveEntryPreset(
    directory: string,
    definition: RegisteredDefinition,
    params: Record<string, unknown>,
    suggestedPrefix: string,
  ): Promise<void>;
  refreshProjectPresets(): Promise<void>;
  openProject(): Promise<boolean>;
}

export function createProjectController(ctx: StudioContext): ProjectController {
  const { elements, stage, runtime, registry, store, state } = ctx;

  function status(message: string): void {
    elements.projectStatus.textContent = message;
  }

  function updateSaveState(): void {
    const pending = state.saveTimer !== undefined || state.variationSaveTimer !== undefined
      || state.savingComposition || state.savingVariation;
    let stateName: "saving" | "unsaved" | "saved" | "demo";
    let label: string;
    if (pending) {
      stateName = "saving";
      label = "Saving…";
    } else if (!state.projectOpen) {
      stateName = "demo";
      label = "Demo only";
    } else if (state.baseComposition && JSON.stringify(state.baseComposition) !== state.lastCompositionJson) {
      stateName = "unsaved";
      label = "Unsaved changes";
    } else {
      stateName = "saved";
      label = "All changes saved";
    }
    elements.saveStateIndicator.dataset.state = stateName;
    elements.saveStateText.textContent = label;
  }

  async function writeActiveComposition(): Promise<void> {
    if (!state.projectOpen) {
      status("Open a project folder before saving this composition.");
      return;
    }
    if (!state.baseComposition || !state.compositionPath) {
      status("No saved composition is selected.");
      return;
    }
    const snapshot = structuredClone(state.baseComposition);
    try {
      state.savingComposition = true;
      updateSaveState();
      snapshot.modified = new Date().toISOString();
      await store.writeJson(state.compositionPath, snapshot);
      if (snapshot.id === state.baseComposition.id) {
        state.baseComposition.modified = snapshot.modified;
        state.lastCompositionJson = JSON.stringify(state.baseComposition);
      }
      status(`Saved ${snapshot.title}`);
    } catch (error) {
      status(error instanceof Error ? error.message : "Could not save composition");
    } finally {
      state.savingComposition = false;
      updateSaveState();
    }
  }

  function scheduleCompositionSave(): void {
    if (!state.projectOpen || state.activeVariation) return;
    if (state.saveTimer !== undefined) window.clearTimeout(state.saveTimer);
    const snapshot = structuredClone(state.baseComposition);
    const path = state.compositionPath;
    state.saveTimer = window.setTimeout(() => {
      state.saveTimer = undefined;
      state.savingComposition = true;
      updateSaveState();
      snapshot.modified = new Date().toISOString();
      void store.writeJson(path, snapshot).then(() => {
        if (snapshot.id === state.baseComposition.id && path === state.compositionPath) {
          state.baseComposition.modified = snapshot.modified;
          state.lastCompositionJson = JSON.stringify(state.baseComposition);
        }
        status(`Saved ${snapshot.title}`);
      }).catch((error: unknown) => {
        status(error instanceof Error ? error.message : "Could not save composition");
      }).finally(() => {
        state.savingComposition = false;
        updateSaveState();
      });
    }, 250);
    updateSaveState();
  }

  async function writeActiveVariation(): Promise<void> {
    if (!state.projectOpen) {
      status("Open a project folder before saving a variation.");
      return;
    }
    if (!state.activeVariation || !state.variationPath) {
      status("Select or create a variation before saving it.");
      return;
    }
    const snapshot = structuredClone(state.activeVariation);
    const path = state.variationPath;
    try {
      state.savingVariation = true;
      updateSaveState();
      snapshot.modified = new Date().toISOString();
      await store.writeJson(path, snapshot);
      if (state.activeVariation?.id === snapshot.id && state.variationPath === path) {
        state.activeVariation.modified = snapshot.modified;
      }
      status(`Saved variation ${snapshot.title}`);
    } catch (error) {
      status(error instanceof Error ? error.message : "Could not save variation");
    } finally {
      state.savingVariation = false;
      updateSaveState();
    }
  }

  function scheduleVariationSave(): void {
    if (!state.projectOpen || !state.activeVariation) return;
    if (state.variationSaveTimer !== undefined) window.clearTimeout(state.variationSaveTimer);
    const snapshot = structuredClone(state.activeVariation);
    const path = state.variationPath;
    state.variationSaveTimer = window.setTimeout(() => {
      state.variationSaveTimer = undefined;
      state.savingVariation = true;
      updateSaveState();
      snapshot.modified = new Date().toISOString();
      void store.writeJson(path, snapshot).then(() => {
        if (state.activeVariation?.id === snapshot.id && state.variationPath === path) {
          state.activeVariation.modified = snapshot.modified;
        }
        status(`Saved variation ${snapshot.title}`);
      }).catch((error: unknown) => {
        status(error instanceof Error ? error.message : "Could not save variation");
      }).finally(() => {
        state.savingVariation = false;
        updateSaveState();
      });
    }, 250);
    updateSaveState();
  }

  function loadEffectiveComposition(next: CompositionFile): boolean {
    ctx.selection.hideForRender();
    try {
      runtime.load(next, [...state.projectPresets, ...ctx.shippedPresets]);
      state.composition = next;
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load composition";
      if (state.composition) {
        try {
          runtime.load(state.composition, [...state.projectPresets, ...ctx.shippedPresets]);
        } catch (restoreError) {
          const restoreMessage = restoreError instanceof Error
            ? restoreError.message
            : "Could not restore the previous composition";
          status(`${message}; restoring previous composition also failed: ${restoreMessage}`);
          return false;
        }
      }
      status(message);
      return false;
    }
  }

  function applyBaseComposition(next: CompositionFile, path?: string, shouldResetHistory = true): boolean {
    if (state.scoreBusy || state.scorePlayer) return false;
    const candidate = structuredClone(next);
    const width = Number.isInteger(candidate.stage?.size?.[0]) && candidate.stage.size[0] >= 64 ? candidate.stage.size[0] : 1920;
    const height = Number.isInteger(candidate.stage?.size?.[1]) && candidate.stage.size[1] >= 64 ? candidate.stage.size[1] : 1080;
    const fps = Number.isInteger(candidate.stage?.fps) && candidate.stage.fps >= 1 ? candidate.stage.fps : 60;
    candidate.stage = {
      ...candidate.stage,
      size: [width, height],
      fps,
    };
    if (!loadEffectiveComposition(candidate)) return false;
    stage.setSize(width, height);
    stage.scene.background = new Color(candidate.stage.background);
    state.baseComposition = structuredClone(candidate);
    state.activeVariation = undefined;
    state.elementScaleLocks.clear();
    state.variationPath = "";
    state.compositionPath = path ?? (state.projectOpen ? `compositions/${candidate.id}.json` : "");
    state.lastCompositionJson = JSON.stringify(state.baseComposition);
    elements.compositionSelect.value = state.baseComposition.id;
    elements.variationSelect.value = "";
    if (candidate.camera) ctx.camera.applyCompositionCamera(candidate.camera);
    if (shouldResetHistory) ctx.history.reset(`Load ${state.baseComposition.title}`);
    ctx.panel.rebuild();
    ctx.hierarchy.rebuild();
    updateStudioControls();
    ctx.viewport.updateSafeFrameOverlay();
    status(`Loaded ${state.baseComposition.title}${runtime.deterministic ? "" : " — contains live-only, non-deterministic effects."}`);
    return true;
  }

  function applyActiveVariation(next: VariationFile, path: string): boolean {
    if (state.scoreBusy || state.scorePlayer) return false;
    if (!state.baseComposition || next.base.composition !== state.baseComposition.id) {
      status("This variation belongs to a different composition");
      return false;
    }
    const resolved = resolveVariation(state.baseComposition, next, (definitionId) => {
      const definition = registry.get(definitionId);
      return definition?.schema as Schema | undefined;
    });
    if (!loadEffectiveComposition(resolved.composition)) return false;
    state.activeVariation = next;
    state.variationPath = path;
    elements.variationSelect.value = next.id;
    ctx.panel.rebuild();
    ctx.hierarchy.rebuild();
    updateStudioControls();
    if (resolved.warnings.length) status(resolved.warnings.join("; "));
    else status(`Playing variation ${next.title}${runtime.deterministic ? "" : " — contains live-only, non-deterministic effects."}`);
    return true;
  }

  function editBaseComposition(edit: (draft: CompositionFile) => void): void {
    if (state.activeVariation) {
      status("Switch to the base composition to edit its elements");
      return;
    }
    const draft = structuredClone(state.baseComposition);
    edit(draft);
    if (!applyBaseComposition(draft, state.compositionPath, false)) return;
    ctx.history.commit("edit composition");
    if (state.projectOpen) scheduleCompositionSave();
    else status(`Edited demo composition; open a project folder to save these changes.${runtime.deterministic ? "" : " Contains live-only, non-deterministic effects."}`);
  }

  function updateStudioControls(): void {
    const editingBase = !state.activeVariation;
    elements.addDefinitionSelect.disabled = !editingBase;
    elements.addElementButton.disabled = !editingBase;
    elements.addEffectDefinitionSelect.disabled = !editingBase;
    elements.addEffectButton.disabled = !editingBase;
    const selectedRigIsCamera = ctx.camera.isCameraRigDefinition(elements.addRigDefinitionSelect.value);
    elements.addRigDefinitionSelect.disabled = !editingBase;
    elements.addRigButton.disabled = !editingBase || (selectedRigIsCamera && ctx.camera.rigConfigured());
    elements.addDefinitionSelect.title = editingBase
      ? "Choose an element definition to add to the base composition"
      : "Switch to Base composition before adding elements";
    elements.addElementButton.title = editingBase
      ? "Add the selected definition to the base composition"
      : "Switch to Base composition before adding elements";
    elements.createVariationButton.disabled = !state.projectOpen;
    elements.saveVariationButton.disabled = !state.projectOpen || !state.activeVariation;
    elements.saveCompositionButton.disabled = !state.projectOpen;
    elements.saveCompositionAsButton.disabled = !state.projectOpen;
    elements.compositionSelect.disabled = !state.projectOpen;
    elements.variationSelect.disabled = !state.projectOpen;
    elements.saveCompositionButton.title = state.projectOpen
      ? "Save the current base composition"
      : "Open a project folder to save this composition";
    elements.saveCompositionAsButton.title = state.projectOpen
      ? "Save this composition as a separate copy"
      : "Open a project folder to save a copy";
    elements.compositionSelect.title = state.projectOpen
      ? "Choose a saved base composition"
      : "Open a project folder to browse saved compositions";
    elements.variationSelect.title = state.projectOpen
      ? "Choose the base composition or one of its variations"
      : "Open a project folder to browse or create variations";
    elements.createVariationButton.title = state.projectOpen
      ? "Create a named variation of the base composition"
      : "Open a project folder to create a variation";
    elements.saveVariationButton.title = state.activeVariation
      ? "Save the active variation and its overrides"
      : "Select or create a variation before saving it";
    elements.openProjectButton.textContent = state.projectOpen ? "Change Project Folder" : "Open Project Folder";
    ctx.panel.syncStagePanel();
    ctx.history.updateButtons();
    ctx.scoring.updateControls();
    updateSaveState();
  }

  async function refreshVariationChoices(): Promise<void> {
    elements.variationSelect.replaceChildren();
    const baseOption = document.createElement("option");
    baseOption.value = "";
    baseOption.textContent = "Base composition";
    elements.variationSelect.append(baseOption);
    if (!state.projectOpen || !state.baseComposition) return;

    const ids = await store.listJson("variations");
    for (const id of ids) {
      try {
        const variation = await store.readJson<VariationFile>(`variations/${id}.json`);
        if (
          variation.format !== "variation" || variation.version !== 1
          || variation.base.composition !== state.baseComposition.id
        ) continue;
        const option = document.createElement("option");
        option.value = variation.id;
        option.textContent = variation.title;
        elements.variationSelect.append(option);
      } catch (error) {
        status(`Could not load variation "${id}": ${error instanceof Error ? error.message : "invalid file"}`);
      }
    }
    elements.variationSelect.value = state.activeVariation?.id ?? "";
  }

  async function refreshCompositionChoices(selectedId?: string): Promise<void> {
    if (!state.projectOpen) return;
    const ids = await store.listJson("compositions");
    if (state.baseComposition && !ids.includes(state.baseComposition.id)) ids.push(state.baseComposition.id);
    elements.compositionSelect.replaceChildren();
    for (const id of ids.sort()) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = id;
      elements.compositionSelect.append(option);
    }
    elements.compositionSelect.value = selectedId ?? state.baseComposition.id;
    await refreshVariationChoices();
  }

  async function loadDemoScene(sceneId: DemoSceneId): Promise<void> {
    const response = await fetch(demoSceneFiles[sceneId]);
    if (!response.ok) throw new Error(`Could not load demo scene (${response.status})`);
    const next = await response.json() as CompositionFile;
    await runtime.preloadAssets(next);
    if (applyBaseComposition(next, state.projectOpen ? `compositions/${next.id}.json` : "")) {
      if (state.projectOpen) await refreshCompositionChoices(next.id);
      if (!next.camera) ctx.camera.setDemoCamera(sceneId);
      ctx.camera.syncPanel();
    }
  }

  async function saveEntryPreset(
    directory: string,
    definition: RegisteredDefinition,
    params: Record<string, unknown>,
    suggestedPrefix: string,
  ): Promise<void> {
    if (!state.projectOpen) {
      status("Open a project folder before saving a preset.");
      return;
    }
    const id = await promptText("Preset id", `my-${suggestedPrefix}`);
    if (!id) return;
    const safeId = projectId(id.trim());
    const title = await promptText("Preset title", safeId) ?? safeId;
    const preset: PresetFile = {
      format: "preset",
      version: 2,
      id: safeId,
      title,
      target: { definition: definition.id, apiVersion: definition.apiVersion },
      params,
    };
    try {
      await store.savePresetAt(directory, preset);
      await refreshProjectPresets();
      ctx.panel.rebuild();
      status(`Saved preset ${safeId}`);
    } catch (error) {
      status(error instanceof Error ? error.message : "Could not save preset");
    }
  }

  async function readPresetsFromDirectory(directory: string, expectedDefinition?: string): Promise<PresetFile[]> {
    const presets: PresetFile[] = [];
    for (const id of await store.listJson(directory)) {
      const preset = await store.readJson<PresetFile>(`${directory}/${id}.json`);
      if (preset.format !== "preset" || preset.version !== 2 || preset.id !== id) continue;
      const defId = expectedDefinition ?? preset.target?.definition;
      const def = defId ? registry.get(defId) : undefined;
      if (!def || preset.target?.definition !== def.id || preset.target.apiVersion !== def.apiVersion) continue;
      presets.push(preset);
    }
    return presets;
  }

  async function refreshProjectPresets(): Promise<void> {
    const presets: PresetFile[] = [];
    for (const def of generatorDefinitions) {
      presets.push(...await readPresetsFromDirectory(`presets/generators/${def.id}`, def.id));
    }
    presets.push(...await readPresetsFromDirectory("presets/layers"));
    presets.push(...await readPresetsFromDirectory("presets/effects"));
    presets.push(...await readPresetsFromDirectory("presets/rigs"));
    state.projectPresets = presets;
  }

  async function openProject(): Promise<boolean> {
    elements.scoreEditorFeedback.value = "";
    try {
      await store.openProject();
      state.projectOpen = true;
      state.projectPresets = [];
      await refreshProjectPresets();
      const compositionId = state.baseComposition.id;
      const path = `compositions/${compositionId}.json`;
      const existing = await store.listJson("compositions");
      let saved = structuredClone(state.baseComposition);
      if (existing.includes(compositionId)) {
        saved = await store.readJson<CompositionFile>(path);
        if (saved.format !== "composition" || saved.version !== 1) {
          throw new Error(`Unsupported composition file: ${compositionId}`);
        }
      } else {
        saved.created ??= new Date().toISOString();
        saved.modified = new Date().toISOString();
        await store.writeJson(path, saved);
      }
      await runtime.preloadAssets(saved);
      if (!applyBaseComposition(saved, path)) return false;
      await refreshCompositionChoices(saved.id);
      await ctx.scoring.refreshChoices();
      updateStudioControls();
      status(`Project folder opened. Composition saving, variations, and recording are ready.${runtime.deterministic ? "" : " This composition contains live-only, non-deterministic effects."}`);
      return true;
    } catch (error) {
      status(error instanceof Error ? error.message : "Could not open project");
      return false;
    }
  }

  function appendDefinitionOptions(
    select: HTMLSelectElement,
    options: readonly RegisteredDefinition[],
  ): void {
    select.replaceChildren();
    for (const definition of options) {
      select.append(new Option(`${definition.id} · ${definition.title}`, definition.id));
    }
  }

  function definitionsForRole(role: "effect" | "rig"): RegisteredDefinition[] {
    return definitions.filter((definition) => !("members" in definition) && definition.role === role);
  }

  function initializeElementDefinitions(): void {
    appendDefinitionOptions(elements.addDefinitionSelect, definitions.filter((definition) =>
      "members" in definition
        || definition.role === "generator"
        || definition.role === "field"
        || definition.role === "simulation"));
    appendDefinitionOptions(elements.addEffectDefinitionSelect, definitionsForRole("effect"));
    appendDefinitionOptions(elements.addRigDefinitionSelect, definitionsForRole("rig"));
  }

  function createElementId(definitionId: string): string {
    const baseId = definitionId.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    const existing = new Set(state.baseComposition.elements.flatMap((element) => [
      element.id,
      ...(element.layers ?? []).map((layer) => layer.id),
    ]));
    for (const effect of state.baseComposition.effects ?? []) existing.add(effect.id);
    for (const rig of state.baseComposition.rigs ?? []) existing.add(rig.id);
    let suffix = 1;
    while (existing.has(`${baseId}-${suffix}`)) suffix += 1;
    return `${baseId}-${suffix}`;
  }

  async function saveCompositionAs(): Promise<void> {
    if (!state.projectOpen) {
      status("Open a project folder first");
      return;
    }
    const suggestedId = `${state.baseComposition.id}-copy`;
    const rawId = await promptText("Composition id", suggestedId);
    if (!rawId) return;
    const id = rawId.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!id) {
      status("Composition id cannot be empty");
      return;
    }
    const existing = await store.listJson("compositions");
    if (existing.includes(id)) {
      status(`Composition "${id}" already exists`);
      return;
    }
    const title = await promptText("Composition title", state.baseComposition.title) ?? state.baseComposition.title;
    const now = new Date().toISOString();
    const copy = structuredClone(state.baseComposition);
    copy.id = id;
    copy.title = title;
    copy.created = now;
    copy.modified = now;
    const path = `compositions/${id}.json`;
    try {
      await store.writeJson(path, copy);
      if (applyBaseComposition(copy, path)) {
        await refreshCompositionChoices(id);
        status(`Saved composition ${title}`);
      }
    } catch (error) {
      status(error instanceof Error ? error.message : "Could not save composition");
    }
  }

  async function createVariation(): Promise<void> {
    if (!state.projectOpen) {
      status("Open a project folder first");
      return;
    }
    const id = await promptText("Variation id", `${state.baseComposition.id}-variation`);
    if (!id) return;
    const safeId = id.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!safeId) {
      status("Variation id cannot be empty");
      return;
    }
    const existing = await store.listJson("variations");
    if (existing.includes(safeId)) {
      status(`Variation "${safeId}" already exists`);
      return;
    }
    const title = await promptText("Variation title", safeId) ?? safeId;
    const now = new Date().toISOString();
    const variation: VariationFile = {
      format: "variation",
      version: 1,
      id: safeId,
      title,
      base: { composition: state.baseComposition.id },
      overrides: {},
      created: now,
      modified: now,
    };
    const path = `variations/${safeId}.json`;
    try {
      await store.writeJson(path, variation);
      if (applyActiveVariation(variation, path)) {
        await refreshVariationChoices();
        status(`Created variation ${title}`);
      }
    } catch (error) {
      status(error instanceof Error ? error.message : "Could not create variation");
    }
  }

  async function selectVariation(id: string): Promise<void> {
    if (!id) {
      if (applyBaseComposition(state.baseComposition, state.compositionPath)) {
        await refreshVariationChoices();
      }
      return;
    }
    const path = `variations/${id}.json`;
    try {
      const variation = await store.readJson<VariationFile>(path);
      if (variation.format !== "variation" || variation.version !== 1) {
        throw new Error(`Unsupported variation file: ${id}`);
      }
      applyActiveVariation(variation, path);
    } catch (error) {
      elements.variationSelect.value = state.activeVariation?.id ?? "";
      status(error instanceof Error ? error.message : `Could not load variation ${id}`);
    }
  }

  async function selectComposition(id: string): Promise<void> {
    if (!id || id === state.baseComposition.id) return;
    const path = `compositions/${id}.json`;
    try {
      const next = await store.readJson<CompositionFile>(path);
      if (next.format !== "composition" || next.version !== 1) {
        throw new Error(`Unsupported composition file: ${id}`);
      }
      await runtime.preloadAssets(next);
      if (applyBaseComposition(next, path)) {
        await refreshCompositionChoices(id);
      }
    } catch (error) {
      status(error instanceof Error ? error.message : `Could not load composition ${id}`);
    }
  }

  return {
    loadEffectiveComposition,
    applyBaseComposition,
    applyActiveVariation,
    editBaseComposition,
    updateStudioControls,
    initializeElementDefinitions,
    createElementId,
    writeActiveComposition,
    scheduleCompositionSave,
    writeActiveVariation,
    scheduleVariationSave,
    saveCompositionAs,
    createVariation,
    selectVariation,
    selectComposition,
    refreshVariationChoices,
    refreshCompositionChoices,
    loadDemoScene,
    saveEntryPreset,
    refreshProjectPresets,
    openProject,
  };
}
