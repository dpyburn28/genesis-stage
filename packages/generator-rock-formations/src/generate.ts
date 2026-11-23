import type { GenerateServices } from "@gen-stage/contract";

export type Formation = "scatter" | "circle" | "arc" | "cluster";
export type RockShape = "boulders" | "standing-stones" | "outcrops" | "mixed";

export interface RockFormationParams {
  seed: number;
  formation: Formation;
  shape: RockShape;
  count: number;
  area: number;
  spacing: number;
  circleRadius: number;
  arcAngle: number;
  scale: number;
  scaleVariation: number;
  heightRatio: number;
  widthVariation: number;
  lean: number;
  erosion: number;
  layers: number;
  altitude: number;
  rotationSpread: number;
  roughness: number;
  color: string;
  variationColor: string;
}

export type RockVariant = "boulder" | "monolith" | "strata";

export interface RockDatum {
  x: number;
  z: number;
  groundY: number;
  scale: number;
  width: number;
  height: number;
  depth: number;
  yaw: number;
  tiltX: number;
  tiltZ: number;
  colorMix: number;
  variant: RockVariant;
}

const TAU = Math.PI * 2;

function distanceSquared(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

function variantFor(shape: RockShape, randomValue: number): RockVariant {
  if (shape === "boulders") return "boulder";
  if (shape === "standing-stones") return "monolith";
  if (shape === "outcrops") return "strata";
  if (randomValue < 0.55) return "boulder";
  return randomValue < 0.8 ? "monolith" : "strata";
}

export function generateRockFormations(
  params: RockFormationParams,
  seed: number,
  services: GenerateServices,
): RockDatum[] {
  const random = services.random(seed);
  const positions: Array<{ x: number; z: number; index: number }> = [];
  const preferredSpacing = Math.max(0, params.spacing);
  const spacingSquared = preferredSpacing * preferredSpacing;

  function candidateScatter(): { x: number; z: number } {
    let best = { x: 0, z: 0 };
    let bestClearance = -Infinity;
    const retries = Math.min(32, Math.max(4, Math.ceil(params.count / 2)));
    for (let attempt = 0; attempt < retries; attempt += 1) {
      const candidate = {
        x: (random.next() - 0.5) * params.area,
        z: (random.next() - 0.5) * params.area,
      };
      let clearance = Infinity;
      for (const placed of positions) {
        clearance = Math.min(clearance, distanceSquared(candidate.x, candidate.z, placed.x, placed.z));
      }
      if (clearance >= spacingSquared) return candidate;
      if (clearance > bestClearance) {
        bestClearance = clearance;
        best = candidate;
      }
    }
    return best;
  }

  for (let index = 0; index < params.count; index += 1) {
    let x = 0;
    let z = 0;
    if (params.formation === "circle" || params.formation === "arc") {
      const sweep = params.formation === "circle" ? TAU : params.arcAngle * Math.PI / 180;
      const denominator = Math.max(1, params.formation === "circle" ? params.count : params.count - 1);
      const angle = sweep * index / denominator;
      const radialJitter = (random.next() - 0.5) * params.scale * 0.12;
      const radius = params.circleRadius + radialJitter;
      x = Math.cos(angle) * radius;
      z = Math.sin(angle) * radius;
    } else if (params.formation === "cluster") {
      const clusterCount = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(params.count))));
      const cluster = index % clusterCount;
      const clusterAngle = cluster * TAU / clusterCount + Math.PI / 7;
      const clusterRadius = params.area * 0.23;
      const centerX = Math.cos(clusterAngle) * clusterRadius;
      const centerZ = Math.sin(clusterAngle) * clusterRadius;
      const angle = random.next() * TAU;
      const radius = Math.sqrt(random.next()) * Math.max(params.scale, params.area / (clusterCount * 4));
      x = centerX + Math.cos(angle) * radius;
      z = centerZ + Math.sin(angle) * radius;
    } else {
      ({ x, z } = candidateScatter());
    }
    positions.push({ x, z, index });
  }

  const height = services.fields.get<number>("field.height");
  return positions.map(({ x, z, index }) => {
    const sizeFactor = 1 - params.scaleVariation / 2 + random.next() * params.scaleVariation;
    const widthFactor = 1 - params.widthVariation / 2 + random.next() * params.widthVariation;
    const depthFactor = 1 - params.widthVariation / 2 + random.next() * params.widthVariation;
    const baseScale = Math.max(0.001, params.scale * sizeFactor);
    const variant = variantFor(params.shape, random.next());
    const heightFactor = variant === "monolith"
      ? params.heightRatio * (0.85 + random.next() * 0.3)
      : variant === "strata"
        ? Math.max(0.25, params.heightRatio * 0.38)
        : Math.max(0.35, params.heightRatio * 0.65);
    const rockHeight = Math.max(0.001, baseScale * heightFactor);
    const lean = params.lean * Math.PI / 180;
    const centerAngle = Math.atan2(z, x);
    const randomYaw = (random.next() - 0.5) * params.rotationSpread * Math.PI / 180;
    const yaw = params.shape === "standing-stones" && (params.formation === "circle" || params.formation === "arc")
      ? centerAngle + Math.PI / 2 + randomYaw
      : random.next() * TAU;
    return {
      x,
      z,
      groundY: height?.sample(x, 0, z, 0) ?? 0,
      scale: baseScale,
      width: widthFactor,
      height: heightFactor,
      depth: depthFactor,
      yaw,
      tiltX: (random.next() - 0.5) * lean * 2,
      tiltZ: (random.next() - 0.5) * lean * 2,
      colorMix: index % 2 === 0 ? random.next() * 0.55 : 0.55 + random.next() * 0.45,
      variant,
    };
  });
}
