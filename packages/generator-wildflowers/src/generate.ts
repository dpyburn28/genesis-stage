import type { GenerateServices } from "@gen-stage/contract";

export interface WildflowerParams {
  seed: number;
  count: number;
  fieldSize: number;
  clustering: number;
  height: number;
  bloomSize: number;
  color: string;
  accentColor: string;
  stemColor: string;
  sway: number;
  bloomVariation: number;
  bloomCurl: number;
  bloomTilt: number;
  bloomSizeVariation: number;
  bloomPetalVariation: number;
  windField: string;
}

export interface Wildflower {
  x: number;
  z: number;
  heightScale: number;
  bloomScale: number;
  rotation: number;
  colorMix: number;
  shapeLength: number;
  shapeWidth: number;
  curl: number;
  shapeAngle: number;
  tiltX: number;
  tiltZ: number;
  petalCount: number;
}

export function generateWildflowers(
  params: WildflowerParams,
  seed: number,
  services: GenerateServices,
): Wildflower[] {
  const random = services.random(seed);
  const half = params.fieldSize / 2;
  const centers = Array.from({ length: 12 }, () => ({
    x: (random.next() - 0.5) * params.fieldSize,
    z: (random.next() - 0.5) * params.fieldSize,
  }));
  return Array.from({ length: params.count }, () => {
    const center = centers[Math.floor(random.next() * centers.length)];
    const angle = random.next() * Math.PI * 2;
    const radius = Math.sqrt(random.next()) * params.fieldSize * 0.12;
    const scatteredX = (random.next() - 0.5) * params.fieldSize;
    const scatteredZ = (random.next() - 0.5) * params.fieldSize;
    const clusteredX = Math.max(-half, Math.min(half, center.x + Math.cos(angle) * radius));
    const clusteredZ = Math.max(-half, Math.min(half, center.z + Math.sin(angle) * radius));
    return {
      x: scatteredX + (clusteredX - scatteredX) * params.clustering,
      z: scatteredZ + (clusteredZ - scatteredZ) * params.clustering,
      heightScale: 0.75 + random.next() * 0.5,
      bloomScale: 0.75 + random.next() * 0.5,
      rotation: random.next() * Math.PI * 2,
      colorMix: random.next(),
      shapeLength: random.next(),
      shapeWidth: random.next(),
      curl: random.next(),
      shapeAngle: random.next(),
      tiltX: random.next() * 2 - 1,
      tiltZ: random.next() * 2 - 1,
      petalCount: 5 + Math.floor(random.next() * 5),
    };
  });
}
