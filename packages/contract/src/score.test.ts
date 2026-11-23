import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertScoreFile } from "./index";

describe("score file validation", () => {
  const score = () => ({
    format: "score", version: 1, id: "test", base: { composition: "base" }, duration: 10,
    tracks: [{ target: "item.amount", keys: [[0, 0, "linear"], [10, 1, "ease"]] }],
    cues: [{ at: 5, action: "enabled", target: "item", value: false }],
    future: { retained: true },
  });
  it("accepts a versioned score with unknown fields", () => {
    expect(() => assertScoreFile(score())).not.toThrow();
    const fixture: unknown = JSON.parse(readFileSync(new URL("../../../examples/cube/public/score.json", import.meta.url), "utf8"));
    expect(() => assertScoreFile(fixture)).not.toThrow();
  });
  it("rejects malformed or unordered keys and ambiguous cues", () => {
    const invalid = score();
    invalid.tracks[0].keys = [[1, 0, "linear"], [1, 1, "ease"]];
    expect(() => assertScoreFile(invalid)).toThrow("unordered");
    const duplicate = score();
    duplicate.cues.push({ ...duplicate.cues[0], value: true });
    expect(() => assertScoreFile(duplicate)).toThrow("Duplicate score cue");
    expect(() => assertScoreFile({ ...score(), version: 2 })).toThrow("version 1");
    expect(() => assertScoreFile({ ...score(), duration: Infinity })).toThrow("duration");
  });
});
