export type ScoreInterpolation = "linear" | "ease";
export type ScoreKey = [time: number, value: number, interpolation: ScoreInterpolation];

export interface ScoreTrack {
  target: string;
  keys: ScoreKey[];
  [key: string]: unknown;
}

export type ScoreCue =
  | { at: number; action: "variation"; value: string; [key: string]: unknown }
  | { at: number; action: "preset"; target: string; value: string; [key: string]: unknown }
  | { at: number; action: "enabled"; target: string; value: boolean; [key: string]: unknown };

export interface ScoreFile {
  format: "score";
  version: 1;
  id: string;
  title?: string;
  base: { composition: string; variation?: string; [key: string]: unknown };
  duration: number;
  tracks: ScoreTrack[];
  cues: ScoreCue[];
  [key: string]: unknown;
}

export interface ModulatorBinding {
  modulator: { definition: string; params?: Record<string, unknown>; [key: string]: unknown };
  target: string;
  range?: [number, number];
  [key: string]: unknown;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function assertScoreFile(value: unknown): asserts value is ScoreFile {
  if (!record(value) || value.format !== "score" || value.version !== 1) {
    throw new Error("Expected a score file at version 1");
  }
  if (typeof value.id !== "string" || !value.id || !record(value.base)
    || typeof value.base.composition !== "string" || !value.base.composition
    || (value.base.variation !== undefined && (typeof value.base.variation !== "string" || !value.base.variation))
    || (value.title !== undefined && typeof value.title !== "string")) {
    throw new Error("Score needs an id and a base composition");
  }
  if (typeof value.duration !== "number" || !Number.isFinite(value.duration) || value.duration <= 0) {
    throw new Error("Score duration must be a positive finite number");
  }
  const duration = value.duration;
  if (!Array.isArray(value.tracks) || !Array.isArray(value.cues)) {
    throw new Error("Score tracks and cues must be arrays");
  }
  const targets = new Set<string>();
  for (const track of value.tracks) {
    if (!record(track) || typeof track.target !== "string" || !track.target || !Array.isArray(track.keys)
      || track.keys.length === 0) throw new Error("Score track needs a target and keys");
    if (targets.has(track.target)) throw new Error(`Duplicate score target "${track.target}"`);
    targets.add(track.target);
    let previous = -1;
    for (const key of track.keys) {
      if (!Array.isArray(key) || key.length !== 3 || typeof key[0] !== "number"
        || !Number.isFinite(key[0]) || key[0] < 0 || key[0] > duration || key[0] <= previous
        || typeof key[1] !== "number" || !Number.isFinite(key[1])
        || (key[2] !== "linear" && key[2] !== "ease")) {
        throw new Error(`Invalid or unordered keys for score target "${track.target}"`);
      }
      previous = key[0];
    }
  }
  const cues = new Set<string>();
  for (const cue of value.cues) {
    if (!record(cue) || typeof cue.at !== "number" || !Number.isFinite(cue.at)
      || cue.at < 0 || cue.at > duration) throw new Error("Invalid score cue time");
    if (cue.action === "variation") {
      if (typeof cue.value !== "string" || !cue.value) throw new Error("Variation cue needs a variation id");
    } else if (cue.action === "preset" || cue.action === "enabled") {
      if (typeof cue.target !== "string" || !cue.target
        || (cue.action === "preset" && (typeof cue.value !== "string" || !cue.value))
        || (cue.action === "enabled" && typeof cue.value !== "boolean")) {
        throw new Error("Preset and enabled cues need a target and valid value");
      }
    } else {
      throw new Error("Unknown score cue action");
    }
    const key = `${cue.at}:${cue.action}:${cue.action === "variation" ? "" : cue.target}`;
    if (cues.has(key)) throw new Error("Duplicate score cue at the same time");
    cues.add(key);
  }
}
