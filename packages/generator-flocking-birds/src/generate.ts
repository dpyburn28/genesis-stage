import type { GenerateServices } from "@gen-stage/contract";

export interface FlockingBirdsParams {
  seed: number;
  count: number;
  spread: number;
  altitude: number;
  pathRadius: number;
  speed: number;
  wingbeatRate: number;
  size: number;
  color: string;
  cohesion: number;
  separation: number;
  wander: number;
}

export interface Bird {
  x: number;
  y: number;
  z: number;
  phase: number;
  size: number;
  orbitScale: number;
  orbitRate: number;
  wanderPhase: number;
  altitudeRate: number;
}

export function generateFlockingBirds(
  params: FlockingBirdsParams,
  seed: number,
  services: GenerateServices,
): Bird[] {
  const random = services.random(seed);
  return Array.from({ length: params.count }, () => ({
    x: random.next() - 0.5,
    y: random.next() - 0.5,
    z: random.next() - 0.5,
    phase: random.next() * Math.PI * 2,
    size: 0.8 + random.next() * 0.4,
    orbitScale: 0.65 + random.next() * 0.7,
    orbitRate: 0.7 + random.next() * 0.6,
    wanderPhase: random.next() * Math.PI * 2,
    altitudeRate: 0.65 + random.next() * 0.9,
  }));
}
