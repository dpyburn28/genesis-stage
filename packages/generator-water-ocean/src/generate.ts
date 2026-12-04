import type { GenerateServices } from "@gen-stage/contract";

export interface WaterOceanParams {
  seed: number;
  size: number;
  resolution: number;
  waterLevel: number;
  waveHeight: number;
  waveLength: number;
  waveSpeed: number;
  waveDirection: number;
  windInfluence: number;
  waveChoppiness: number;
  waveSpread: number;
  windSpeedResponse: number;
  rippleStrength: number;
  foamStrength: number;
  shoreFoam: number;
  shoreWidth: number;
  waterColor: string;
  shallowColor: string;
  foamColor: string;
  reflectionColor: string;
  reflectionStrength: number;
  windField: string;
}

export interface WaterWaves {
  phases: [number, number, number];
  angles: [number, number];
}

/** Creates the seeded offsets shared by the water shader's waves. */
export function generateWaterWaves(
  _params: WaterOceanParams,
  seed: number,
  services: GenerateServices,
): WaterWaves {
  const random = services.random(seed);
  return {
    phases: [random.next() * Math.PI * 2, random.next() * Math.PI * 2, random.next() * Math.PI * 2],
    angles: [0.35 + random.next() * 0.3, -0.35 - random.next() * 0.3],
  };
}
