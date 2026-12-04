import type { GenerateServices } from "@gen-stage/contract";

export interface FogBanksParams {
  seed: number;
  bankCount: number;
  area: number;
  bankSize: number;
  bankHeight: number;
  altitude: number;
  density: number;
  softness: number;
  driftSpeed: number;
  driftDirection: number;
  windInfluence: number;
  turbulence: number;
  color: string;
  windField: string;
}

export interface FogBank {
  x: number;
  z: number;
  scale: number;
  aspect: number;
  phase: number;
  driftScale: number;
  noiseSeed: number;
}

export function generateFogBanks(
  params: FogBanksParams,
  seed: number,
  services: GenerateServices,
): FogBank[] {
  const random = services.random(seed);
  return Array.from({ length: params.bankCount }, () => ({
    x: random.next() - 0.5,
    z: random.next() - 0.5,
    scale: 0.65 + random.next() * 0.7,
    aspect: 0.8 + random.next() * 0.6,
    phase: random.next() * Math.PI * 2,
    driftScale: 0.75 + random.next() * 0.5,
    noiseSeed: random.next() * 1000,
  }));
}
