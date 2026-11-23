import type { GenerateServices } from "@gen-stage/contract";

export interface OrbitParams {
  count: number;
  radius: number;
  seed: number;
  color: string;
}

export interface OrbitData {
  positions: Array<[number, number, number]>;
}

export function generate(params: OrbitParams, seed: number, services: GenerateServices): OrbitData {
  const random = services.random(seed);
  const positions: OrbitData["positions"] = [];

  for (let i = 0; i < params.count; i += 1) {
    const angle = (i / params.count) * Math.PI * 2 + (random.next() - 0.5) * 0.18;
    const radius = params.radius * (0.82 + random.next() * 0.36);
    positions.push([
      Math.cos(angle) * radius,
      (random.next() - 0.5) * 0.5,
      Math.sin(angle) * radius,
    ]);
  }

  return { positions };
}
