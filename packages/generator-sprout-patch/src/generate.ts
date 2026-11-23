import type { GenerateServices } from "@gen-stage/contract";

export interface SproutParams {
  count: number;
  spread: number;
  seed: number;
  color: string;
}

export interface SproutData {
  sprouts: Array<{ x: number; z: number; height: number; angle: number }>;
}

export function generate(params: SproutParams, seed: number, services: GenerateServices): SproutData {
  const random = services.random(seed);
  const sprouts: SproutData["sprouts"] = [];

  for (let i = 0; i < params.count; i += 1) {
    sprouts.push({
      x: (random.next() - 0.5) * params.spread,
      z: (random.next() - 0.5) * params.spread,
      height: 0.6 + random.next() * 0.8,
      angle: random.next() * Math.PI * 2,
    });
  }

  return { sprouts };
}
