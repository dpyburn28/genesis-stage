import type { GenerateServices } from "@gen-stage/contract";

export interface SkyAtmosphereData {
  resolvedSeed: number;
  cloud1Offset: [number, number, number];
  cloud2Offset: [number, number, number];
  starSeed: number;
  moonPhaseOffset: number;
}

function offset(random: { next(): number }): [number, number, number] {
  return [
    random.next() * 200 - 100,
    random.next() * 200 - 100,
    random.next() * 200 - 100,
  ];
}

export function generateSkyAtmosphereData(
  resolvedSeed: number,
  services: Pick<GenerateServices, "random">,
): SkyAtmosphereData {
  const random = services.random(resolvedSeed);
  return {
    resolvedSeed,
    cloud1Offset: offset(random),
    cloud2Offset: offset(random),
    starSeed: Math.floor(random.next() * 0xffffffff),
    moonPhaseOffset: random.next(),
  };
}
