import type { GenerateServices } from "@gen-stage/contract";

export interface RainParams {
  seed: number;
  capacity: number;
  density: number;
  fieldSize: number;
  volumeHeight: number;
  baseHeight: number;
  fallSpeed: number;
  streakLength: number;
  windInfluence: number;
  opacity: number;
  color: string;
  windField: string;
}

export interface RainDrop {
  x: number;
  z: number;
  phase: number;
  speed: number;
}

export function generateRain(params: RainParams, seed: number, services: GenerateServices): RainDrop[] {
  const random = services.random(seed);
  return Array.from({ length: params.capacity }, () => ({
    x: random.next() - 0.5,
    z: random.next() - 0.5,
    phase: random.next(),
    speed: 0.8 + random.next() * 0.4,
  }));
}
