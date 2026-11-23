import type { GenerateServices } from "@gen-stage/contract";

export interface FireflyParams {
  seed: number;
  count: number;
  area: number;
  altitude: number;
  height: number;
  drift: number;
  driftRate: number;
  pulseRate: number;
  synchronization: number;
  glowSize: number;
  brightness: number;
  color: string;
}

export interface FireflyData {
  positions: Float32Array;
  phases: Float32Array;
  driftPhases: Float32Array;
}

export function generateFireflies(params: FireflyParams, seed: number, services: GenerateServices): FireflyData {
  const random = services.random(seed);
  const positions = new Float32Array(params.count * 3);
  const phases = new Float32Array(params.count);
  const driftPhases = new Float32Array(params.count);
  for (let i = 0; i < params.count; i += 1) {
    positions.set([random.next() - 0.5, random.next(), random.next() - 0.5], i * 3);
    phases[i] = random.next() * Math.PI * 2;
    driftPhases[i] = random.next() * Math.PI * 2;
  }
  return { positions, phases, driftPhases };
}
