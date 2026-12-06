import { assertScoreFile } from "@gen-stage/contract";
import type {
  CompositionFile,
  OfflineTakeFile,
  PresetFile,
  ScoreFile,
  VariationFile,
} from "@gen-stage/contract";
import { ScoreEvaluator, ScorePlayback, recordScore } from "@gen-stage/runtime";
import { Color, REVISION } from "three";
import { ScoreEditor, scoreEntries, scoreTargets } from "./score-editor";
import { confirmAction } from "./studio-dialog";
import { projectId, type StudioContext } from "./studio-context";

const sampleScores: Record<string, { title: string; score: string; composition: string }> = {
  sample: { title: "Wind study", score: "/score.json", composition: "/composition.json" },
  "sample-sky": { title: "Sky study", score: "/sky-score.json", composition: "/dynamic-sky-composition.json" },
  "sample-sand": { title: "Sand study", score: "/sand-score.json", composition: "/desert-sand-composition.json" },
  "sample-rain": { title: "Rain study", score: "/rain-score.json", composition: "/rain-composition.json" },
  "sample-fireflies": { title: "Firefly study", score: "/fireflies-score.json", composition: "/fireflies-composition.json" },
  "sample-fog": { title: "Fog drift study", score: "/fog-score.json", composition: "/fog-composition.json" },
  "sample-water": { title: "Water study", score: "/water-score.json", composition: "/water-composition.json" },
  "sample-birds": { title: "Bird flight", score: "/birds-score.json", composition: "/birds-composition.json" },
};

export interface ScoringController {
  refreshChoices(): Promise<void>;
  updateControls(): void;
  openEditor(create: boolean): Promise<void>;
  load(draft?: { score: ScoreFile; base: CompositionFile }): Promise<void>;
  seek(target: number, resumeAt?: number): Promise<void>;
  exit(message?: string): string;
  export(): Promise<void>;
  tick(dt: number): void;
  pauseForHidden(): void;
  dispose(): void;
}

export function createScoringController(ctx: StudioContext): ScoringController {
  const { elements, stage, runtime, registry, store, state } = ctx;

  let editorBase: CompositionFile | undefined;
  let editorSavedId: string | undefined;
  let editorSavedJson: string | undefined;
  let resyncTimer: number | undefined;
  let autosaveTimer: number | undefined;

  function status(message: string): void {
    elements.projectStatus.textContent = message;
  }

  function updateControls(): void {
    const preview = Boolean(state.scorePlayer);
    const editing = Boolean(state.scoreEditor);
    const locked = preview || state.scoreBusy || editing || state.openingScoreProject;
    const offline = Boolean(state.offlineAbort);
    const recording = Boolean(state.recorder) || state.recordingStarting || offline;
    elements.controls.inert = locked || recording;
    elements.projectActions.inert = locked || recording;
    elements.demoSceneSelect.disabled = locked || recording;
    elements.cameraToolbar.inert = offline || editing && !preview;
    elements.resumeCameraRigButton.hidden = !ctx.camera.rigConfigured() || !runtime.rigPaused;
    elements.resumeCameraRigButton.disabled = state.scoreSeeking || state.scoreBusy || offline;
    if (locked) {
      for (const container of [elements.studioToolbar, elements.addControls]) {
        container.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("button, select").forEach((control) => {
          if (!elements.scoreTransport.contains(control) && control !== elements.cleanViewButton) {
            if (!state.scoreDisabledControls.has(control)) state.scoreDisabledControls.set(control, control.disabled);
            control.disabled = true;
          }
        });
      }
    } else {
      for (const [control, disabled] of state.scoreDisabledControls) control.disabled = disabled;
      state.scoreDisabledControls.clear();
    }
    elements.scoreSelect.disabled = locked || recording;
    elements.refreshScoresButton.disabled = locked || recording;
    elements.newScoreButton.disabled = locked || recording;
    elements.editScoreButton.disabled = locked || recording || !elements.scoreSelect.value;
    elements.newScoreButton.title = state.projectOpen ? "Create a score" : "Choose a project folder to create a score";
    elements.editScoreButton.title = state.projectOpen ? "Edit the selected score" : "Choose a project folder to edit a score";
    elements.loadScoreButton.disabled = locked || recording || !elements.scoreSelect.value;
    elements.loadScoreButton.hidden = preview;
    elements.exitScoreButton.hidden = !preview || editing;
    elements.exitScoreButton.disabled = recording;
    elements.playScoreButton.disabled = !preview || state.scoreBusy || state.scoreSeeking || recording;
    elements.restartScoreButton.disabled = !preview || state.scoreBusy || state.scoreSeeking || recording;
    elements.scorePosition.disabled = !preview || state.scoreBusy || recording;
    elements.cleanViewButton.disabled = recording;
    elements.recordDurationSelect.disabled = locked || recording;
    elements.startRecordingButton.disabled = locked || recording;
    elements.exportScoreButton.disabled = !preview || !state.projectOpen || state.scoreBusy || state.scoreSeeking || recording;
    elements.exportScoreButton.textContent = state.previewingDraft ? "Export draft snapshot" : "Export offline take";
    elements.cancelExportButton.hidden = !offline;
    elements.cancelExportButton.disabled = state.offlineFinalizing;
    elements.playScoreButton.textContent = state.scorePlaying ? "Pause" : "Play";
    const mode = offline ? "Exporting" : recording ? "Recording" : editing ? "Score editing" : preview ? "Score preview" : "Live";
    elements.modeIndicator.textContent = mode;
    elements.modeIndicator.dataset.state = mode.toLowerCase().replace(/\s+/g, "-");
    ctx.selection.refresh();
  }

  async function refreshChoices(): Promise<void> {
    const selected = elements.scoreSelect.value;
    elements.scoreSelect.replaceChildren();
    for (const [id, sample] of Object.entries(sampleScores)) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = `Sample: ${sample.title.toLowerCase()}`;
      elements.scoreSelect.append(option);
    }
    if (state.projectOpen) {
      for (const id of await store.listJson("scores")) {
        const option = document.createElement("option");
        option.value = `project:${id}`;
        option.textContent = id;
        elements.scoreSelect.append(option);
      }
    }
    if ([...elements.scoreSelect.options].some((option) => option.value === selected)) elements.scoreSelect.value = selected;
    updateControls();
  }

  async function scoreVariations(score: ScoreFile, base: CompositionFile): Promise<VariationFile[]> {
    const ids = new Set<string>();
    if (score.base.variation) ids.add(score.base.variation);
    for (const cue of score.cues) if (cue.action === "variation") ids.add(cue.value);
    const result: VariationFile[] = [];
    for (const id of ids) {
      if (!state.projectOpen) throw new Error(`Open a project folder to load variation "${id}"`);
      const variation = state.activeVariation?.id === id && base.id === state.baseComposition.id
        ? structuredClone(state.activeVariation)
        : await store.readJson<VariationFile>(`variations/${projectId(id)}.json`);
      if (!variation || variation.format !== "variation" || variation.version !== 1 || variation.id !== id
        || variation.base?.composition !== base.id || !variation.overrides
        || typeof variation.overrides !== "object" || Array.isArray(variation.overrides)) {
        throw new Error(`Invalid or incompatible variation "${id}"`);
      }
      result.push(variation);
    }
    return result;
  }

  async function scorePresets(
    score: ScoreFile, base: CompositionFile, variations: VariationFile[],
  ): Promise<PresetFile[]> {
    const targets = new Map<string, { definition: string; directory: string; preset?: string }>();
    for (const element of base.elements) {
      targets.set(element.id, { definition: element.definition, directory: `presets/generators/${projectId(element.definition)}`, preset: element.preset });
      for (const layer of element.layers ?? []) {
        targets.set(layer.id, { definition: layer.definition, directory: "presets/layers", preset: layer.preset });
      }
    }
    for (const effect of base.effects ?? []) {
      targets.set(effect.id, { definition: effect.definition, directory: "presets/effects", preset: effect.preset });
    }
    for (const rig of base.rigs ?? []) {
      targets.set(rig.id, { definition: rig.definition, directory: "presets/rigs", preset: rig.preset });
    }
    const references = [...targets.values()].filter((target) => target.preset)
      .map((target) => ({ target, id: target.preset! }));
    for (const variation of variations) {
      for (const [path, value] of Object.entries(variation.overrides)) {
        if (!path.endsWith(".preset") || typeof value !== "string") continue;
        const target = targets.get(path.slice(0, -".preset".length));
        if (target) references.push({ target, id: value });
      }
    }
    for (const cue of score.cues) {
      if (cue.action !== "preset") continue;
      const target = targets.get(cue.target);
      if (target) references.push({ target, id: cue.value });
    }
    const presets: PresetFile[] = [];
    for (const { target, id } of references) {
      const definition = registry.require(target.definition);
      if (presets.some((preset) => preset.id === id && preset.target.definition === target.definition)) continue;
      const hasProjectPreset = state.projectOpen && (await store.listJson(target.directory)).includes(projectId(id));
      if (!hasProjectPreset && definition.presets?.some((preset) => preset.id === id)) continue;
      if (!hasProjectPreset) {
        throw new Error(`Missing preset "${id}" for "${target.definition}"`);
      }
      const preset = await store.readJson<PresetFile>(`${target.directory}/${projectId(id)}.json`);
      if (!preset || preset.format !== "preset" || preset.version !== 2 || preset.id !== id
        || preset.target?.definition !== target.definition || preset.target.apiVersion !== definition.apiVersion
        || !preset.params || typeof preset.params !== "object" || Array.isArray(preset.params)) {
        throw new Error(`Invalid preset "${id}" for "${target.definition}"`);
      }
      presets.push(preset);
    }
    return presets;
  }

  async function scoreEditorCatalog(base: CompositionFile) {
    const entries = scoreEntries(base);
    for (const entry of entries) {
      const definition = registry.require(entry.definition);
      const element = base.elements.find((candidate) => candidate.id === entry.id);
      const layer = base.elements.flatMap((candidate) => candidate.layers ?? []).find((candidate) => candidate.id === entry.id);
      const effect = base.effects?.find((candidate) => candidate.id === entry.id);
      const directory = element ? `presets/generators/${projectId(entry.definition)}`
        : layer ? "presets/layers" : effect ? "presets/effects" : "presets/rigs";
      const ids = await store.listJson(directory);
      const presets = new Set((definition.presets ?? []).map((preset) => preset.id));
      for (const id of ids) {
        const preset = await store.readJson<PresetFile>(`${directory}/${projectId(id)}.json`);
        if (preset.format !== "preset" || preset.version !== 2 || preset.id !== id
          || preset.target?.definition !== entry.definition || preset.target.apiVersion !== definition.apiVersion) continue;
        presets.add(id);
      }
      entry.presets = [...presets].sort();
    }
    const variations: string[] = [];
    for (const id of await store.listJson("variations")) {
      const variation = await store.readJson<VariationFile>(`variations/${projectId(id)}.json`);
      if (variation.format === "variation" && variation.version === 1 && variation.id === id
        && variation.base?.composition === base.id) variations.push(id);
    }
    return { entries, variations: variations.sort(), targets: scoreTargets(base, registry) };
  }

  async function readScoreBase(id: string): Promise<CompositionFile> {
    const base = await store.readJson<CompositionFile>(`compositions/${projectId(id)}.json`);
    if (!base || base.format !== "composition" || base.version !== 1 || base.id !== id) {
      throw new Error(`Invalid or mismatched score composition "${id}"`);
    }
    return base;
  }

  async function validateScoreDraft(score: ScoreFile, base: CompositionFile): Promise<void> {
    assertScoreFile(score);
    const variations = await scoreVariations(score, base);
    const presets = await scorePresets(score, base, variations);
    const evaluator = new ScoreEvaluator({ score, composition: base, variations, presets, registry, context: runtime.ctx });
    try { evaluator.evaluate(0); }
    finally { evaluator.dispose(); }
  }

  function clearDraftTimers(): void {
    if (resyncTimer !== undefined) window.clearTimeout(resyncTimer);
    if (autosaveTimer !== undefined) window.clearTimeout(autosaveTimer);
    resyncTimer = undefined;
    autosaveTimer = undefined;
  }

  function scheduleDraftRefresh(): void {
    if (!state.scoreEditor) return;
    if (resyncTimer !== undefined) window.clearTimeout(resyncTimer);
    resyncTimer = window.setTimeout(() => {
      resyncTimer = undefined;
      void resyncDraft();
    }, 300);
    if (autosaveTimer !== undefined) window.clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(() => {
      autosaveTimer = undefined;
      void autosaveDraft();
    }, 900);
  }

  async function rebuildDraftPlayback(preserveTime?: number): Promise<void> {
    const editor = state.scoreEditor;
    const base = editorBase;
    if (!editor || !base) return;
    const draft = editor.snapshot();
    const variations = await scoreVariations(draft, base);
    const presets = await scorePresets(draft, base, variations);
    assertScoreFile(draft);
    const evaluator = new ScoreEvaluator({ score: draft, composition: base, variations, presets, registry, context: runtime.ctx });
    let player: ScorePlayback;
    try {
      player = new ScorePlayback(runtime, evaluator);
    } catch (error) {
      evaluator.dispose();
      throw error;
    }
    const previousPlayer = state.scorePlayer;
    const target = Math.max(0, preserveTime ?? previousPlayer?.currentTime ?? 0);
    try {
      await player.seek(Math.min(target, draft.duration));
    } catch (error) {
      player.dispose();
      if (previousPlayer) {
        try { await previousPlayer.seek(previousPlayer.currentTime); } catch { /* best effort */ }
      }
      throw error;
    }
    state.scorePlayer = player;
    previousPlayer?.dispose();
    state.scoreInitialTarget ??= ctx.camera.controls.target.clone();
    state.scoreInputs = structuredClone({ score: draft, composition: base, variations, presets });
    state.previewingDraft = true;
    state.scoreWantedTime = player.currentTime;
    state.scorePlaying = false;
    if (!runtime.rigPaused) ctx.camera.syncRigTarget();
    elements.scorePosition.max = String(draft.duration);
    updateTime(player.currentTime, draft.duration);
    stage.scene.background = new Color(base.stage.background);
    state.lastScoreWarnings = "";
    showWarnings(player);
  }

  async function resyncDraft(): Promise<void> {
    if (!state.scoreEditor || state.scoreBusy || state.offlineAbort || state.recorder || state.recordingStarting) return;
    const time = state.scorePlayer?.currentTime ?? 0;
    state.scoreBusy = true;
    try {
      await rebuildDraftPlayback(time);
      state.scoreEditor.showError("");
    } catch (error) {
      state.scoreEditor.showError(error instanceof Error ? error.message : String(error));
    } finally {
      state.scoreBusy = false;
      updateControls();
    }
  }

  async function autosaveDraft(): Promise<void> {
    const editor = state.scoreEditor;
    if (!editor || !editor.dirty || editor.isNewScore || !state.projectOpen || !editorSavedId) return;
    const draft = editor.snapshot();
    if (draft.id !== editorSavedId) return;
    try {
      const exists = (await store.listJson("scores")).includes(draft.id);
      if (!exists) return;
      const current = await store.readScore(draft.id);
      if (JSON.stringify(current) !== editorSavedJson) return;
      await editor.autosave();
    } catch {
      // Autosave failures are surfaced by the explicit Save path only.
    }
  }

  async function closeEditor(): Promise<void> {
    const editor = state.scoreEditor;
    if (!editor) return;
    if (editor.dirty && !await confirmAction("Discard unsaved score changes?")) return;
    clearDraftTimers();
    if (state.scorePlayer) exit("Score editor closed. Live scene restored.");
    elements.scoreEditorElement.hidden = true;
    elements.scoreEditorElement.replaceChildren();
    state.scoreEditor = undefined;
    editorBase = undefined;
    editorSavedId = undefined;
    editorSavedJson = undefined;
    ctx.project.updateStudioControls();
  }

  async function openEditor(create: boolean): Promise<void> {
    if (state.scoreEditor || state.scorePlayer || state.scoreBusy || state.openingScoreProject || state.recorder || state.recordingStarting) return;
    elements.scoreEditorFeedback.value = "";
    if (!state.projectOpen) {
      state.openingScoreProject = true;
      updateControls();
      try {
        if (!await ctx.project.openProject()) {
          elements.scoreEditorFeedback.value = elements.projectStatus.value;
          return;
        }
      } finally {
        state.openingScoreProject = false;
        updateControls();
        ctx.project.updateStudioControls();
      }
    }
    state.scoreBusy = true;
    updateControls();
    elements.scoreEditorFeedback.value = "Opening score editor...";
    clearDraftTimers();
    try {
      let score: ScoreFile;
      let base: CompositionFile;
      let sampleBase: CompositionFile | undefined;
      editorSavedId = undefined;
      editorSavedJson = undefined;
      if (create) {
        if (!(await store.listJson("compositions")).includes(state.baseComposition.id)) {
          throw new Error("Save the current composition before creating a score.");
        }
        base = await readScoreBase(state.baseComposition.id);
        const id = `${base.id}-score`;
        score = {
          format: "score", version: 1, id, title: id, base: { composition: base.id },
          duration: 30, tracks: [], cues: [],
        };
      } else if (elements.scoreSelect.value.startsWith("project:")) {
        editorSavedId = projectId(elements.scoreSelect.value.slice("project:".length));
        score = await store.readScore(editorSavedId);
        editorSavedJson = JSON.stringify(score);
        base = await readScoreBase(score.base.composition);
      } else {
        const sample = sampleScores[elements.scoreSelect.value];
        if (!sample) throw new Error("Choose a sample score");
        const [scoreResponse, compositionResponse] = await Promise.all([
          fetch(sample.score),
          fetch(sample.composition),
        ]);
        if (!scoreResponse.ok || !compositionResponse.ok) throw new Error("Could not load sample score or composition");
        const value: unknown = await scoreResponse.json();
        assertScoreFile(value);
        score = value;
        sampleBase = await compositionResponse.json() as CompositionFile;
        const ids = await store.listJson("compositions");
        base = ids.includes(score.base.composition) ? await readScoreBase(score.base.composition) : sampleBase;
      }
      const catalog = await scoreEditorCatalog(base);
      editorBase = base;
      const baseForDraft = async (draft: ScoreFile, requireSaved: boolean): Promise<CompositionFile> => {
        if ((await store.listJson("compositions")).includes(draft.base.composition)) return readScoreBase(draft.base.composition);
        if (!requireSaved && sampleBase && sampleBase.id === draft.base.composition) return structuredClone(sampleBase);
        throw new Error(`Save composition "${draft.base.composition}" in this project before saving the score`);
      };
      state.scoreEditor = new ScoreEditor(elements.scoreEditorElement, {
        score, isNew: editorSavedId === undefined, ...catalog,
        async onSave(draft, saveAs, silent = false) {
          projectId(draft.id);
          const currentBase = await baseForDraft(draft, true);
          await validateScoreDraft(draft, currentBase);
          const exists = (await store.listJson("scores")).includes(draft.id);
          if (exists) {
            const current = await store.readScore(draft.id);
            const changedExternally = draft.id === editorSavedId && JSON.stringify(current) !== editorSavedJson;
            if (draft.id !== editorSavedId || changedExternally) {
              if (silent) return undefined;
              if (!await confirmAction(changedExternally
                ? `Score "${draft.id}" changed on disk. Overwrite it?`
                : `Score "${draft.id}" already exists. Overwrite it?`)) return undefined;
            }
          } else if (draft.id === editorSavedId) {
            if (silent) return undefined;
            if (!await confirmAction(`Score "${draft.id}" was removed from disk. Recreate it?`)) return undefined;
          }
          const now = new Date().toISOString();
          if (!draft.created || saveAs) draft.created = now;
          draft.modified = now;
          await store.saveScore(draft);
          editorSavedId = draft.id;
          const saved = await store.readScore(draft.id);
          editorSavedJson = JSON.stringify(saved);
          await refreshChoices();
          elements.scoreSelect.value = `project:${draft.id}`;
          status(`Saved score ${draft.title ?? draft.id}.`);
          return saved;
        },
        async onClose() {
          await closeEditor();
        },
        onChange() {
          scheduleDraftRefresh();
        },
      });
      state.scoreEditor.setVisible(true);
      state.scoreInitialTarget = ctx.camera.controls.target.clone();
      await rebuildDraftPlayback(0);
      elements.scoreEditorFeedback.value = "";
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not open score editor";
      elements.scoreEditorFeedback.value = message;
      status(message);
      if (state.scoreEditor) {
        try { restoreLiveScene(); } catch { /* best effort */ }
      }
      elements.scoreEditorElement.hidden = true;
      elements.scoreEditorElement.replaceChildren();
      state.scoreEditor = undefined;
      editorBase = undefined;
      editorSavedId = undefined;
      editorSavedJson = undefined;
    } finally {
      state.scoreBusy = false;
      ctx.project.updateStudioControls();
    }
  }

  function updateTime(time: number, duration: number): void {
    elements.scorePosition.value = String(time);
    elements.scoreTime.value = `${time.toFixed(2)} / ${duration.toFixed(2)} s`;
    elements.scorePosition.setAttribute("aria-valuetext", elements.scoreTime.value);
    state.scoreEditor?.setPlayhead(time);
  }

  function showWarnings(player: ScorePlayback): void {
    const warnings = player.warnings.join("; ");
    if (warnings && warnings !== state.lastScoreWarnings) status(warnings);
    state.lastScoreWarnings = warnings;
  }

  function restoreLiveScene(): void {
    runtime.clock.reset();
    runtime.ctx.time.t = 0;
    runtime.ctx.time.dt = 0;
    runtime.load(state.composition, [...state.projectPresets, ...ctx.shippedPresets]);
    runtime.update();
    stage.scene.background = new Color(state.composition.stage.background);
  }

  function exit(message = "Score preview closed. Live scene restored; animation restarted."): string {
    state.scoreSeekAbort?.abort();
    state.scoreSeekAbort = undefined;
    state.scorePlaying = false;
    state.scoreSeeking = false;
    state.scoreBusy = false;
    const previous = state.scorePlayer;
    state.scorePlayer = undefined;
    state.scoreInputs = undefined;
    state.scoreInitialTarget = undefined;
    state.previewingDraft = false;
    try {
      previous?.dispose();
      restoreLiveScene();
    } catch (error) {
      message += ` Could not restore the live scene: ${error instanceof Error ? error.message : String(error)}`;
    }
    status(message);
    updateTime(0, 0);
    ctx.project.updateStudioControls();
    return message;
  }

  async function load(draft?: { score: ScoreFile; base: CompositionFile }): Promise<void> {
    if (state.scoreBusy || state.scorePlayer || state.recorder || state.recordingStarting) return;
    state.scoreBusy = true;
    updateControls();
    status("Loading score...");
    let player: ScorePlayback | undefined;
    let changedScene = false;
    try {
      const sample = !draft ? sampleScores[elements.scoreSelect.value] : undefined;
      let score: ScoreFile;
      let base: CompositionFile;
      if (draft) {
        score = structuredClone(draft.score);
        base = structuredClone(draft.base);
      } else if (sample) {
        const [scoreResponse, compositionResponse] = await Promise.all([
          fetch(sample.score),
          fetch(sample.composition),
        ]);
        if (!scoreResponse.ok || !compositionResponse.ok) throw new Error("Could not load sample score or composition");
        const value: unknown = await scoreResponse.json();
        assertScoreFile(value);
        score = value;
        base = await compositionResponse.json() as CompositionFile;
      } else {
        if (!state.projectOpen || !elements.scoreSelect.value.startsWith("project:")) throw new Error("Choose a project score");
        score = await store.readScore(elements.scoreSelect.value.slice("project:".length));
        const id = projectId(score.base.composition);
        base = id === state.baseComposition.id ? structuredClone(state.baseComposition)
          : await store.readJson<CompositionFile>(`compositions/${id}.json`);
      }
      if (base.format !== "composition" || base.version !== 1 || base.id !== score.base.composition) {
        throw new Error("Score references an invalid or mismatched composition");
      }
      await runtime.preloadAssets(base);
      const variations = await scoreVariations(score, base);
      const presets = await scorePresets(score, base, variations);
      const evaluator = new ScoreEvaluator({ score, composition: base, variations, presets, registry, context: runtime.ctx });
      state.scoreInitialTarget = ctx.camera.controls.target.clone();
      try {
        player = new ScorePlayback(runtime, evaluator);
      } catch (error) {
        evaluator.dispose();
        throw error;
      }
      changedScene = true;
      await player.seek(0);
      state.scorePlayer = player;
      state.previewingDraft = Boolean(draft);
      if (draft) state.scoreEditor?.setVisible(false);
      state.scoreInputs = structuredClone({ score, composition: base, variations, presets });
      if (!runtime.rigPaused) ctx.camera.syncRigTarget();
      state.scorePlaying = false;
      state.scoreWantedTime = 0;
      elements.scorePosition.max = String(score.duration);
      updateTime(0, score.duration);
      stage.scene.background = new Color(base.stage.background);
      state.lastScoreWarnings = "";
      status(`Score ${score.title ?? score.id}${draft ? " — draft snapshot" : ""} ready. Press Play or scrub the timeline.`);
      showWarnings(player);
    } catch (error) {
      player?.dispose();
      state.scoreInitialTarget = undefined;
      const message = error instanceof Error ? error.message : "Could not load score";
      if (changedScene) {
        try { restoreLiveScene(); }
        catch (restoreError) {
          const failure = `${message}; could not restore the live scene: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`;
          if (draft) throw new Error(failure);
          status(failure);
          return;
        }
      }
      if (draft) throw new Error(message);
      status(message);
    } finally {
      state.scoreBusy = false;
      ctx.project.updateStudioControls();
    }
  }

  async function seek(target: number, resumeAt?: number): Promise<void> {
    const player = state.scorePlayer;
    if (!player) return;
    state.scoreSeekAbort?.abort();
    const abort = new AbortController();
    state.scoreSeekAbort = abort;
    state.scorePlaying = false;
    state.scoreSeeking = true;
    updateControls();
    try {
      await player.seek(target, {
        signal: abort.signal,
        batchSize: 10,
        onProgress: (time, destination) => {
          if (time < destination) status(`Seeking: ${time.toFixed(2)} / ${destination.toFixed(2)} s`);
        },
      });
      if (abort.signal.aborted || state.scorePlayer !== player) return;
      state.scoreWantedTime = resumeAt ?? target;
      updateTime(target, player.duration);
      status(`Score paused at ${target.toFixed(2)} s.`);
      showWarnings(player);
      if (resumeAt !== undefined && !document.hidden) state.scorePlaying = true;
    } catch (error) {
      if (abort.signal.aborted || state.scorePlayer !== player) return;
      exit(`Score playback failed: ${error instanceof Error ? error.message : String(error)}.`);
    } finally {
      if (state.scoreSeekAbort === abort) {
        state.scoreSeekAbort = undefined;
        state.scoreSeeking = false;
        updateControls();
      }
    }
  }

  function scorePackageVersions(inputs: OfflineTakeFile["inputs"]): Record<string, string> {
    const ids = new Set<string>();
    for (const element of inputs.composition.elements) {
      ids.add(element.definition);
      for (const layer of element.layers ?? []) ids.add(layer.definition);
    }
    for (const effect of inputs.composition.effects ?? []) ids.add(effect.definition);
    for (const rig of inputs.composition.rigs ?? []) ids.add(rig.definition);
    for (const binding of inputs.composition.bindings ?? []) ids.add(binding.modulator.definition);
    const versions: Record<string, string> = {};
    for (const id of ids) {
      const definition = registry.require(id);
      versions[id] = definition.version;
      if ("members" in definition) {
        for (const member of definition.members) versions[member.id] = member.version;
      }
    }
    return versions;
  }

  function describeError(error: unknown): string {
    if (error instanceof AggregateError) {
      return `${error.message}: ${error.errors.map(describeError).join("; ")}`;
    }
    return error instanceof Error ? error.message : String(error);
  }

  async function exportScore(): Promise<void> {
    const player = state.scorePlayer;
    const inputs = state.scoreInputs;
    if (!player || !inputs || state.scoreSeeking || state.scoreBusy || state.offlineAbort || state.recorder || state.recordingStarting) return;
    if (!state.projectOpen) {
      status("Open a project folder before exporting an offline take.");
      return;
    }
    if (!Number.isInteger(player.duration) || player.duration < 30 || player.duration > 180 || player.fps < 1) {
      status("Offline export requires a whole-second score of 30–180 seconds.");
      return;
    }
    const snapshot = structuredClone(inputs);
    const [exportWidth, exportHeight] = snapshot.composition.stage.size;
    if (elements.canvas.width !== exportWidth || elements.canvas.height !== exportHeight) {
      status(`Offline export requires a ${exportWidth}×${exportHeight} stage.`);
      return;
    }
    let versions: Record<string, string>;
    try { versions = scorePackageVersions(snapshot); }
    catch (error) { status(`Cannot export score: ${describeError(error)}`); return; }
    const camera = stage.camera;
    const initialCamera = snapshot.composition.rigs?.length && !runtime.rigPaused
      ? player.initialCamera : undefined;
    const cameraSnapshot: OfflineTakeFile["camera"] = {
      rigPaused: runtime.rigPaused,
      position: initialCamera?.position ?? [camera.position.x, camera.position.y, camera.position.z],
      quaternion: initialCamera?.quaternion ?? [camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w],
      up: initialCamera?.up ?? [camera.up.x, camera.up.y, camera.up.z],
      fov: camera.fov, aspect: camera.aspect, near: camera.near, far: camera.far, zoom: camera.zoom,
    };
    const previousTime = player.currentTime;
    const previousTarget = ctx.camera.controls.target.clone();
    const previousCameraEnabled = ctx.camera.controls.enabled;
    const abort = new AbortController();
    state.offlineAbort = abort;
    state.offlineFinalizing = false;
    state.scorePlaying = false;
    state.scoreWantedTime = previousTime;
    ctx.camera.controls.enabled = false;
    ctx.viewport.setHelpersVisible(false);
    updateControls();
    let result = "";
    let committedPath = "";
    try {
      status("Preparing offline export...");
      const writer = await store.createTakeWriter();
      await recordScore({
        canvas: elements.canvas, player, target: writer, signal: abort.signal,
        render: () => runtime.render(),
        onProgress(completed, total) {
          if (completed === total) {
            state.offlineFinalizing = true;
            updateControls();
            status("Finalizing offline take...");
          } else if (completed === 1 || completed % 60 === 0) {
            status(`Exporting offline: ${completed} / ${total} frames`);
          }
        },
      });
      committedPath = writer.path;
      const id = writer.path.slice("takes/".length, -".webm".length);
      const now = new Date().toISOString();
      const take: OfflineTakeFile = {
        format: "take", version: 2, id,
        performance: {
          composition: snapshot.composition.id, score: snapshot.score.id,
          ...(snapshot.score.base.variation ? { variation: snapshot.score.base.variation } : {}),
        },
        seed: snapshot.composition.seed, mode: "offline", deterministic: true,
        output: {
          file: writer.path, size: [exportWidth, exportHeight], fps: player.fps,
          mimeType: "video/webm;codecs=vp9,opus", duration: player.duration,
        },
        environment: { packages: versions, three: `0.${REVISION}.0` },
        inputs: snapshot, camera: cameraSnapshot, created: now, modified: now,
      };
      await writer.saveRecord(take);
      result = `Saved offline take ${id}.`;
    } catch (error) {
      if (committedPath) result = `Video saved at ${committedPath}, but its take record failed: ${describeError(error)}`;
      else if (error instanceof DOMException && error.name === "AbortError") result = "Offline export canceled; partial take removed.";
      else result = `Offline export failed: ${describeError(error)}`;
    } finally {
      state.offlineFinalizing = true;
      updateControls();
      status("Restoring score preview...");
      try {
        await player.seek(previousTime, {
          batchSize: 10,
          onProgress: (time, target) => {
            if (time < target) status(`Restoring preview: ${time.toFixed(2)} / ${target.toFixed(2)} s`);
          },
        });
        if (runtime.rigPaused) {
          camera.position.set(...cameraSnapshot.position);
          camera.quaternion.set(...cameraSnapshot.quaternion);
          ctx.camera.controls.target.copy(previousTarget);
        } else {
          ctx.camera.syncRigTarget();
        }
        state.scoreWantedTime = previousTime;
        updateTime(previousTime, player.duration);
      } catch (error) {
        result += ` Could not restore score preview: ${describeError(error)}.`;
        result = exit(result);
      }
      ctx.camera.controls.enabled = previousCameraEnabled;
      state.offlineAbort = undefined;
      state.offlineFinalizing = false;
      ctx.viewport.setHelpersVisible(true);
      ctx.project.updateStudioControls();
      status(result);
    }
  }

  function tick(dt: number): void {
    const player = state.scorePlayer;
    if (!player) return;
    if (!state.scorePlaying || state.scoreSeeking) return;
    try {
      state.scoreWantedTime = Math.min(player.duration, state.scoreWantedTime + dt);
      player.advanceTo(state.scoreWantedTime);
      updateTime(player.currentTime, player.duration);
      showWarnings(player);
      if (player.currentTime >= player.duration) {
        state.scorePlaying = false;
        status("Score finished.");
        updateControls();
      }
    } catch (error) {
      exit(`Score playback failed: ${error instanceof Error ? error.message : String(error)}.`);
    }
  }

  function pauseForHidden(): void {
    if (document.hidden && state.scorePlaying && state.scorePlayer) {
      state.scorePlaying = false;
      state.scoreWantedTime = state.scorePlayer.currentTime;
      status("Score paused while the page is hidden.");
      updateControls();
    }
  }

  function dispose(): void {
    clearDraftTimers();
    state.offlineAbort?.abort();
    state.scoreSeekAbort?.abort();
    state.scorePlayer?.dispose();
  }

  elements.loadScoreButton.addEventListener("click", () => void load());
  elements.newScoreButton.addEventListener("click", () => void openEditor(true));
  elements.editScoreButton.addEventListener("click", () => void openEditor(false));
  elements.refreshScoresButton.addEventListener("click", () => {
    void refreshChoices().catch((error: unknown) => {
      status(error instanceof Error ? error.message : "Could not list scores");
    });
  });
  elements.exitScoreButton.addEventListener("click", () => exit());
  elements.restartScoreButton.addEventListener("click", () => void seek(0));
  elements.exportScoreButton.addEventListener("click", () => void exportScore());
  elements.cancelExportButton.addEventListener("click", () => {
    state.offlineAbort?.abort();
    elements.cancelExportButton.disabled = true;
    status("Canceling offline export...");
  });
  elements.scorePosition.addEventListener("input", () => void seek(Number(elements.scorePosition.value)));
  elements.playScoreButton.addEventListener("click", () => {
    const player = state.scorePlayer;
    if (!player) return;
    if (state.scorePlaying) {
      state.scorePlaying = false;
      state.scoreWantedTime = player.currentTime;
      status(`Score paused at ${player.currentTime.toFixed(2)} s.`);
      updateControls();
    } else if (player.currentTime >= player.duration) {
      void seek(0, 0);
    } else if (player.isPartial) {
      void seek(player.frameTime, player.currentTime);
    } else {
      state.scoreWantedTime = player.currentTime;
      state.scorePlaying = true;
      updateControls();
    }
  });
  document.addEventListener("visibilitychange", pauseForHidden);

  return {
    refreshChoices,
    updateControls,
    openEditor,
    load,
    seek,
    exit,
    export: exportScore,
    tick,
    pauseForHidden,
    dispose,
  };
}
