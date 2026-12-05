import type { ScoreCue, ScoreFile, ScoreKey, ScoreTrack } from "@gen-stage/contract";

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function timePercent(time: number, duration: number): number {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return 0;
  return clampPercent((time / duration) * 100);
}

export function sortKeys(keys: ScoreKey[]): void {
  keys.sort((a, b) => a[0] - b[0]);
}

export function nextKeyTime(track: ScoreTrack, duration: number): number {
  const last = track.keys.at(-1);
  return last ? Math.min(duration, last[0] + 1) : 0;
}

export function addKeyAfter(track: ScoreTrack, duration: number): ScoreKey {
  const key: ScoreKey = [nextKeyTime(track, duration), track.keys.at(-1)?.[1] ?? 0, "linear"];
  track.keys.push(key);
  return key;
}

export function addCue(score: ScoreFile, firstEntryId: string | undefined, firstVariation: string | undefined): ScoreCue | undefined {
  let cue: ScoreCue | undefined;
  if (firstEntryId) cue = { at: 0, action: "enabled", target: firstEntryId, value: true };
  else if (firstVariation) cue = { at: 0, action: "variation", value: firstVariation };
  if (!cue) return undefined;
  score.cues.push(cue);
  return cue;
}

export function scoreStatusText(score: ScoreFile, dirty: boolean): string {
  return `${score.id} — ${dirty ? "unsaved draft" : "saved"}`;
}

export interface AutosaveDecisionInput {
  isNew: boolean;
  dirty: boolean;
  savedId: string | undefined;
  draftId: string;
  changedExternally: boolean;
}

/**
 * Autosave is limited to scores that have already been saved to disk and that
 * have not been modified externally since the last save (see plan §9).
 */
export function autosaveEligible(input: AutosaveDecisionInput): boolean {
  return !input.isNew
    && input.dirty
    && Boolean(input.savedId)
    && input.draftId === input.savedId
    && !input.changedExternally;
}
