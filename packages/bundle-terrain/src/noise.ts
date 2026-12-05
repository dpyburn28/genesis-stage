/**
 * Deterministic, seeded gradient-noise primitives for the terrain bundle.
 *
 * These replace the former value-noise hash so the dune field has isotropic
 * gradient noise (no axis-aligned blockiness) and scales cleanly through fBm
 * and ridged multifractal layers. Everything here is a pure function of the
 * integer seed; nothing reads the clock or unseeded randomness.
 */

/** Build a 512-entry permutation table from an integer seed using xorshift. */
export function seedPermutation(seed: number): Uint8Array {
  let state = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  const next = (): number => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0x100000000;
  };
  const base = new Uint8Array(256);
  for (let index = 0; index < 256; index += 1) base[index] = index;
  for (let index = 255; index > 0; index -= 1) {
    const swap = Math.floor(next() * (index + 1));
    const value = base[index];
    base[index] = base[swap];
    base[swap] = value;
  }
  const permutation = new Uint8Array(512);
  for (let index = 0; index < 512; index += 1) permutation[index] = base[index & 255];
  return permutation;
}

function fade(value: number): number {
  return value * value * value * (value * (value * 6 - 15) + 10);
}

function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function gradient(hash: number, x: number, y: number): number {
  switch (hash & 3) {
    case 0:
      return x + y;
    case 1:
      return -x + y;
    case 2:
      return x - y;
    default:
      return -x - y;
  }
}

/** Classic 2D Perlin gradient noise, roughly in [-1, 1]. */
export function perlin2(permutation: Uint8Array, x: number, y: number): number {
  const xi = Math.floor(x) & 255;
  const yi = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const u = fade(xf);
  const v = fade(yf);
  const aa = permutation[permutation[xi] + yi];
  const ab = permutation[permutation[xi] + yi + 1];
  const ba = permutation[permutation[xi + 1] + yi];
  const bb = permutation[permutation[xi + 1] + yi + 1];
  const lower = lerp(gradient(aa, xf, yf), gradient(ba, xf - 1, yf), u);
  const upper = lerp(gradient(ab, xf, yf - 1), gradient(bb, xf - 1, yf - 1), u);
  return lerp(lower, upper, v);
}

/** Fractal Brownian motion built from gradient noise, roughly in [-1, 1]. */
export function fbm2(
  permutation: Uint8Array,
  x: number,
  y: number,
  octaves: number,
  lacunarity = 2.02,
  gain = 0.5,
): number {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += amplitude * perlin2(permutation, x * frequency, y * frequency);
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Ridged multifractal, in [0, 1]. Peaks are sharp (crests) and the valleys are
 * broad and flat (interdune floors). `sharpness` > 1 narrows the crests.
 */
export function ridged2(
  permutation: Uint8Array,
  x: number,
  y: number,
  octaves: number,
  sharpness = 1,
  lacunarity = 2.02,
  gain = 0.5,
): number {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    let ridge = 1 - Math.abs(perlin2(permutation, x * frequency, y * frequency));
    ridge = Math.pow(Math.max(0, ridge), Math.max(0.2, sharpness));
    sum += amplitude * ridge;
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}
