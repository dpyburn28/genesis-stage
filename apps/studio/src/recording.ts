import type { TakeFile } from "@gen-stage/contract";
import type { RecorderOutput } from "@gen-stage/runtime";
import { REVISION } from "three";
import { LIVE_RECORDING_MIME, LiveCanvasRecorder } from "./live-recorder";
import type { StudioContext } from "./studio-context";

export interface RecordingController {
  start(): Promise<void>;
  finish(): Promise<void>;
  dispose(): void;
}

export function createRecordingController(ctx: StudioContext): RecordingController {
  const { elements, stage, runtime, registry, store, state } = ctx;

  function status(message: string): void {
    elements.projectStatus.textContent = message;
  }

  function setRecordingUi(recording: boolean): void {
    elements.startRecordingButton.hidden = recording;
    elements.stopRecordingButton.hidden = !recording;
    elements.controls.inert = recording;
    elements.projectActions.inert = recording;
    for (const container of [elements.studioToolbar, elements.addControls]) {
      container.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("button, select").forEach((control) => {
        control.disabled = recording && control !== elements.stopRecordingButton;
      });
    }
    if (!recording) {
      ctx.viewport.setHelpersVisible(true);
      ctx.project.updateStudioControls();
    }
    ctx.scoring.updateControls();
  }

  function packageVersionsForTake(): Record<string, string> {
    const versions: Record<string, string> = {};
    for (const element of state.baseComposition.elements) {
      const definition = registry.get(element.definition);
      if (definition) versions[element.definition] = definition.version;
      for (const layer of element.layers ?? []) {
        const layerDefinition = registry.get(layer.definition);
        if (layerDefinition) versions[layer.definition] = layerDefinition.version;
      }
    }
    for (const effect of state.composition.effects ?? []) {
      const definition = registry.get(effect.definition);
      if (effect.enabled !== false && definition) versions[effect.definition] = definition.version;
    }
    for (const rig of state.composition.rigs ?? []) {
      const definition = registry.get(rig.definition);
      if (definition) versions[rig.definition] = definition.version;
    }
    return versions;
  }

  async function finish(): Promise<void> {
    if (!state.recorder) return;
    if (state.recordingTimer !== undefined) window.clearTimeout(state.recordingTimer);
    state.recordingTimer = undefined;
    const currentRecorder = state.recorder;
    state.recorder = undefined;
    try {
      const output: RecorderOutput = await currentRecorder.stop();
      const duration = (performance.now() - state.recordingStartedAt) / 1000;
      await currentRecorder.dispose();
      if (duration < 29.5 || duration > 180.5) {
        setRecordingUi(false);
        status("Take discarded: recordings must be between 30 and 180 seconds");
        return;
      }
      const id = `take-${crypto.randomUUID()}`;
      const videoPath = `takes/${id}.webm`;
      const now = new Date().toISOString();
      const take: TakeFile = {
        format: "take",
        version: 1,
        id,
        performance: {
          composition: state.baseComposition.id,
          ...(state.activeVariation ? { variation: state.activeVariation.id } : {}),
        },
        seed: state.baseComposition.seed,
        mode: "live",
        deterministic: runtime.deterministic,
        output: {
          file: videoPath,
          size: [...state.baseComposition.stage.size] as [number, number],
          fps: state.baseComposition.stage.fps,
          mimeType: output.mimeType,
        },
        environment: {
          packages: packageVersionsForTake(),
          three: `0.${REVISION}.0`,
        },
        created: now,
        modified: now,
      };
      await store.writeBlob(videoPath, output.blob);
      await store.writeJson(`takes/${id}.json`, take);
      setRecordingUi(false);
      status(`Saved take ${id}`);
    } catch (error) {
      setRecordingUi(false);
      status(error instanceof Error ? error.message : "Could not save recording");
      await currentRecorder.dispose().catch((disposeError: unknown) => {
        status(disposeError instanceof Error ? disposeError.message : "Could not clean up the recorder");
      });
    }
  }

  async function start(): Promise<void> {
    if (!state.projectOpen) {
      status("Open a project folder before recording");
      return;
    }
    if (state.recorder || state.recordingStarting) {
      status("A recording is already in progress");
      return;
    }
    const [width, height] = state.baseComposition.stage.size;
    const fps = state.baseComposition.stage.fps;
    if (elements.canvas.width !== width || elements.canvas.height !== height) {
      status(`Recording requires a ${width}×${height} stage`);
      return;
    }
    const duration = Number(elements.recordDurationSelect.value);
    if (!Number.isInteger(duration) || duration < 30 || duration > 180) {
      status("Recording duration must be between 30 and 180 seconds");
      return;
    }
    state.recordingStarting = true;
    const liveRecorder = new LiveCanvasRecorder(elements.canvas, fps);
    state.recorder = liveRecorder;
    ctx.viewport.setHelpersVisible(false);
    setRecordingUi(true);
    elements.stopRecordingButton.disabled = true;
    try {
      state.baseComposition.modified = new Date().toISOString();
      const persistence: Promise<void>[] = [store.writeJson(state.compositionPath, state.baseComposition)];
      state.lastCompositionJson = JSON.stringify(state.baseComposition);
      if (state.activeVariation) {
        state.activeVariation.modified = new Date().toISOString();
        persistence.push(store.writeJson(state.variationPath, state.activeVariation));
      }
      const startPromise = liveRecorder.start();
      const persistencePromise = Promise.all(persistence).then(
        () => undefined,
        (error: unknown) => ({ error }),
      );
      await startPromise;
      state.recordingStartedAt = performance.now();
      elements.stopRecordingButton.disabled = false;
      state.recordingTimer = window.setTimeout(() => void finish(), duration * 1000);
      status(`Recording ${LIVE_RECORDING_MIME} for up to ${duration} seconds`);
      const persistenceFailure = await persistencePromise;
      if (persistenceFailure) throw persistenceFailure.error;
    } catch (error) {
      if (state.recordingTimer !== undefined) window.clearTimeout(state.recordingTimer);
      state.recordingTimer = undefined;
      state.recorder = undefined;
      setRecordingUi(false);
      await liveRecorder.dispose().catch((disposeError: unknown) => {
        status(disposeError instanceof Error ? disposeError.message : "Could not clean up the recorder");
      });
      status(error instanceof Error ? error.message : "Could not start recording");
    } finally {
      state.recordingStarting = false;
      ctx.scoring.updateControls();
    }
  }

  function dispose(): void {
    if (state.recordingTimer !== undefined) window.clearTimeout(state.recordingTimer);
    if (state.recorder) {
      void state.recorder.dispose().catch((error: unknown) => {
        console.error("Could not stop the recorder during page unload", error);
      });
    }
  }

  elements.startRecordingButton.addEventListener("click", () => void start());
  elements.stopRecordingButton.addEventListener("click", () => void finish());

  return { start, finish, dispose };
}
