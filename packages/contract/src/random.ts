import type { CheckpointRandom } from "./types";

export function resolveSeed(compositionSeed: number, elementSeed: number): number {
  let value = (compositionSeed >>> 0) ^ 0x9e3779b9;
  value = Math.imul(value ^ (elementSeed >>> 0), 0x85ebca6b);
  value ^= value >>> 13;
  return (value >>> 0) || 1;
}

export function createSeededRandom(seed: number): CheckpointRandom {
  let state = seed >>> 0;
  return {
    next(): number {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 0x100000000;
    },
    save: () => state >>> 0,
    restore(value: number): void {
      if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new Error("Invalid random state");
      state = value >>> 0;
    },
  };
}
