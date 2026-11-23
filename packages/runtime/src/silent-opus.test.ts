import { describe, expect, it } from "vitest";
import { createSilentOpusTrack } from "./silent-opus";

describe("silent Opus track", () => {
  it.each([30, 180])("covers a %i-second take without gaps or padding", (seconds) => {
    const packets = [...createSilentOpusTrack(seconds * 1000).packets()];
    expect(packets).toHaveLength(seconds * 50);
    for (let index = 0; index < packets.length; index++) {
      expect(packets[index].timestamp).toBeCloseTo(index / 50, 10);
      if (index > 0) {
        expect(packets[index].timestamp).toBeCloseTo(
          packets[index - 1].timestamp + packets[index - 1].duration, 10,
        );
      }
    }
    const last = packets.at(-1)!;
    expect(last.timestamp + last.duration).toBeCloseTo(seconds, 10);
  });

  it.each([0, -20, 1, 25, 30_001, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    "rejects unsupported duration %s instead of silently padding",
    (duration) => {
      expect(() => createSilentOpusTrack(duration)).toThrow(RangeError);
    },
  );
});
