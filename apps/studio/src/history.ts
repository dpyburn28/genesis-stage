import type { CompositionFile } from "@gen-stage/contract";
import type { StudioContext } from "./studio-context";

interface HistoryEntry {
  composition: CompositionFile;
  label: string;
  coalesceKey?: string;
  at: number;
}

export interface HistoryController {
  reset(label?: string): void;
  commit(label: string, coalesceKey?: string): void;
  undo(): void;
  redo(): void;
  updateButtons(): void;
}

export function createHistoryController(ctx: StudioContext): HistoryController {
  const { elements } = ctx;
  const history: HistoryEntry[] = [];
  let historyIndex = -1;
  let applyingHistory = false;

  function status(message: string): void {
    elements.projectStatus.textContent = message;
  }

  function updateButtons(): void {
    const state = ctx.state;
    const locked = Boolean(
      state.activeVariation
      || state.scorePlayer
      || state.scoreBusy
      || state.scoreEditor
      || state.recorder
      || state.recordingStarting
      || state.offlineAbort,
    );
    elements.undoEditButton.disabled = locked || historyIndex <= 0;
    elements.redoEditButton.disabled = locked || historyIndex < 0 || historyIndex >= history.length - 1;
  }

  function reset(label = "Initial"): void {
    if (!ctx.state.baseComposition) return;
    history.length = 0;
    history.push({ composition: structuredClone(ctx.state.baseComposition), label, at: performance.now() });
    historyIndex = 0;
    updateButtons();
  }

  function commit(label: string, coalesceKey?: string): void {
    const state = ctx.state;
    if (applyingHistory || !state.baseComposition || state.activeVariation || state.scorePlayer || state.scoreBusy) return;
    const now = performance.now();
    history.length = historyIndex + 1;
    const last = history[historyIndex];
    if (coalesceKey && last?.coalesceKey === coalesceKey && now - last.at < 600) {
      history[historyIndex] = { composition: structuredClone(state.baseComposition), label, coalesceKey, at: now };
    } else {
      history.push({ composition: structuredClone(state.baseComposition), label, coalesceKey, at: now });
      if (history.length > 50) history.shift();
      historyIndex = history.length - 1;
    }
    updateButtons();
  }

  function undo(): void {
    const state = ctx.state;
    if (state.activeVariation || state.scorePlayer || state.scoreBusy || state.scoreEditor || historyIndex <= 0) return;
    const currentLabel = history[historyIndex]?.label ?? "edit";
    historyIndex -= 1;
    applyingHistory = true;
    try {
      if (ctx.project.applyBaseComposition(history[historyIndex].composition, state.compositionPath, false)) {
        if (state.projectOpen) ctx.project.scheduleCompositionSave();
        status(`Undid ${currentLabel}`);
      }
    } finally {
      applyingHistory = false;
      updateButtons();
    }
  }

  function redo(): void {
    const state = ctx.state;
    if (state.activeVariation || state.scorePlayer || state.scoreBusy || state.scoreEditor
      || historyIndex < 0 || historyIndex >= history.length - 1) return;
    historyIndex += 1;
    const nextEntry = history[historyIndex];
    applyingHistory = true;
    try {
      if (ctx.project.applyBaseComposition(nextEntry.composition, state.compositionPath, false)) {
        if (state.projectOpen) ctx.project.scheduleCompositionSave();
        status(`Redid ${nextEntry.label}`);
      }
    } finally {
      applyingHistory = false;
      updateButtons();
    }
  }

  elements.undoEditButton.addEventListener("click", undo);
  elements.redoEditButton.addEventListener("click", redo);

  return { reset, commit, undo, redo, updateButtons };
}
