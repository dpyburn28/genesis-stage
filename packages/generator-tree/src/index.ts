import * as THREE from "three";
import {
  defineGenerator,
  type GeneratorInstance,
  type GenerateServices,
} from "@gen-stage/contract";

export const TREE_MAX_NODES = 24000;
export const TREE_GROWTH_HORIZON = 80;
export const TREE_JUVENILE_YEARS = 40;
export const NEVER = 1e9;

export interface TreeParams {
  seed: number;
  species: "oak" | "poplar" | "pine";
  lifespan: number;
  age: number;
  angle: number;
  branch: number;
  apical: number;
  sympodial: number;
  photo: number;
  droop: number;
  shade: number;
  shed: number;
  plagiotropism: number;
  tortuosity: number;
  reiteration: number;
  rootCount: number;
  rootSpread: number;
  leafDensity: number;
  barkColor: string;
  leafColor: string;
  windField: string;
}

export interface TreeNode {
  x: number;
  y: number;
  z: number;
  parent: number;
  birth: number;
  death: number;
  order: number;
  isBranchRoot: boolean;
  mainTip: number;
  isLeader: boolean;
  axisId: number;
  parentAxisId: number;
  segmentIndex: number;
  pathLength: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  upX: number;
  upY: number;
  upZ: number;
  vigor: number;
  birthLight: number;
  mechanicalLoad: number;
  phyllotaxis: number;
  budId: number;
  species: TreeParams["species"];
  fate: number;
}

export interface TreeRoot {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  w0: number;
  w1: number;
}

export interface TreeData {
  nodes: TreeNode[];
  roots: TreeRoot[];
  lifespan: number;
  species: TreeParams["species"];
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
}

export function growthSteps(lifespan: number): number {
  return Math.min(Math.max(0, lifespan), TREE_GROWTH_HORIZON);
}

export function growthTime(displayYear: number, lifespan: number): number {
  const steps = growthSteps(lifespan);
  if (displayYear <= TREE_JUVENILE_YEARS || steps <= TREE_JUVENILE_YEARS || lifespan <= TREE_GROWTH_HORIZON) {
    return Math.min(displayYear, steps);
  }
  const tail = lifespan - TREE_JUVENILE_YEARS;
  const growthTail = steps - TREE_JUVENILE_YEARS;
  const t = Math.min(1, Math.max(0, (displayYear - TREE_JUVENILE_YEARS) / tail));
  return TREE_JUVENILE_YEARS + t * growthTail;
}

function speciesTraits(params: TreeParams): { angleBias: number[]; trunk: number; leaf: number } {
  switch (params.species) {
    case "poplar":
      return { angleBias: [1, 1, 0.8, 0.65, 0.5], trunk: 1.15, leaf: 0.75 };
    case "pine":
      return { angleBias: [1, 1, 0.8, 0.65, 0.5], trunk: 1.05, leaf: 0.55 };
    default:
      return { angleBias: [1, 1, 0.95, 0.85, 0.75], trunk: 1.25, leaf: 1 };
  }
}

function hashRandom(seed: number, a: number, b: number, c: number): number {
  let x = Math.imul(a ^ seed, 0x85ebca6b)
    ^ Math.imul((b + 0x27d4eb2f) | 0, 0xc2b2ae35)
    ^ Math.imul((c + 0x165667b1) | 0, 0x9e3779b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  x = Math.imul(x, 0x297a2d39);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

function normalize(x: number, y: number, z: number): [number, number, number] {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

function perpendicularBasis(direction: [number, number, number]): {
  u: [number, number, number];
  v: [number, number, number];
} {
  const [dx, dy, dz] = direction;
  const ref: [number, number, number] = Math.abs(dy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = normalize(
    dy * ref[2] - dz * ref[1],
    dz * ref[0] - dx * ref[2],
    dx * ref[1] - dy * ref[0],
  );
  const v = normalize(
    dy * u[2] - dz * u[1],
    dz * u[0] - dx * u[2],
    dx * u[1] - dy * u[0],
  );
  return { u, v };
}

function stableUp(direction: [number, number, number]): [number, number, number] {
  const ref: [number, number, number] = Math.abs(direction[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0];
  return normalize(
    ref[1] * direction[2] - ref[2] * direction[1],
    ref[2] * direction[0] - ref[0] * direction[2],
    ref[0] * direction[1] - ref[1] * direction[0],
  );
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

interface Bud {
  id: number;
  tipNode: number;
  dir: [number, number, number];
  order: number;
  vigor: number;
  age: number;
  life: number;
  start: number;
  side: number;
  axisId: number;
  parentAxisId: number;
  segmentIndex: number;
  pathLength: number;
  phyllotaxis: number;
  leader: boolean;
  leaderDepth: number;
  rootNode: number;
  dead: boolean;
}

export function generateTreeData(params: TreeParams, seed: number, services: GenerateServices): TreeData {
  const traits = speciesTraits(params);
  const randomSeed = seed >>> 0;
  const sun = services.fields.get<{
    direction: { x: number; y: number; z: number };
  }>("field.sun")?.sample(0, 0, 0, 0)?.direction ?? { x: 0, y: 1, z: 0 };
  const cellSize = 9;
  const lightCounts = new Map<string, number>();
  const cellKey = (x: number, y: number, z: number) =>
    `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)},${Math.floor(z / cellSize)}`;
  const addLightNode = (node: Pick<TreeNode, "x" | "y" | "z">, delta: number): void => {
    const key = cellKey(node.x, node.y, node.z);
    lightCounts.set(key, (lightCounts.get(key) ?? 0) + delta);
  };
  const sampleLight = (x: number, y: number, z: number): number => {
    const ci = Math.floor(x / cellSize);
    const cj = Math.floor(y / cellSize);
    const ck = Math.floor(z / cellSize);
    const direction = normalize(sun.x, sun.y, sun.z);
    const basis = perpendicularBasis(direction);
    let shade = 0;
    for (const sample of [-1, 0, 1]) {
      const sx = direction[0] + basis.u[0] * sample * 0.16;
      const sy = direction[1] + basis.u[1] * sample * 0.16;
      const sz = direction[2] + basis.u[2] * sample * 0.16;
      for (let distance = 1; distance <= 6; distance += 1) {
        const baseX = ci + Math.round(sx * distance);
        const baseY = cj + Math.round(sy * distance);
        const baseZ = ck + Math.round(sz * distance);
        for (const offset of [-1, 0, 1]) {
          const key = `${baseX + Math.round(basis.v[0] * offset)},${baseY + Math.round(basis.v[1] * offset)},${baseZ + Math.round(basis.v[2] * offset)}`;
          shade += (lightCounts.get(key) ?? 0) * (offset === 0 ? 1 : 0.5) * (1 - distance / 8);
        }
      }
    }
    shade /= 3;
    const skyLight = 0.14;
    const direct = Math.exp(-params.shade * 0.34 * shade);
    return Math.max(0.02, Math.min(1, skyLight + (1 - skyLight) * direct));
  };
  const nodes: TreeNode[] = [{
    x: 0,
    y: 0,
    z: 0,
    parent: -1,
    birth: 0,
    death: NEVER,
    order: 0,
    isBranchRoot: false,
    mainTip: 0,
    isLeader: true,
    axisId: 1,
    parentAxisId: -1,
    segmentIndex: 0,
    pathLength: 0,
    dirX: 0,
    dirY: 1,
    dirZ: 0,
    upX: 1,
    upY: 0,
    upZ: 0,
    vigor: 1,
    birthLight: 1,
    mechanicalLoad: 0,
    phyllotaxis: 0,
    budId: 1,
    species: params.species,
    fate: 0,
  }];
  let nextAxisId = 2;
  const buds: Bud[] = [{
    id: 1,
    tipNode: 0,
    dir: [0, 1, 0],
    order: 0,
    vigor: 1,
    age: 0,
    life: Infinity,
    start: 0,
    side: 1,
    axisId: 1,
    parentAxisId: -1,
    segmentIndex: 0,
    pathLength: 0,
    phyllotaxis: 0,
    leader: true,
    leaderDepth: 0,
    rootNode: 0,
    dead: false,
  }];
  const steps = growthSteps(params.lifespan);
  const horizonBlend = Math.max(0, Math.min(1, (steps - 40) / 40));
  let reiterationCount = 0;

  for (let step = 0; step < steps && nodes.length < TREE_MAX_NODES; step += 1) {
    const existing = buds.length;
    for (let budIndex = 0; budIndex < existing; budIndex += 1) {
      const bud = buds[budIndex];
      if (bud.dead || step < bud.start || nodes.length >= TREE_MAX_NODES) continue;
      if (bud.leader && step >= 60) {
        bud.dead = true;
        continue;
      }
      if (bud.order > 0 && bud.age >= bud.life) {
        bud.dead = true;
        continue;
      }

      const tip = nodes[bud.tipNode];
      const ageFactor = Math.max(0.1, Math.exp(-step / 60));
      const isLateral = bud.order > 0;
      const light = isLateral ? sampleLight(tip.x, tip.y, tip.z) : 1;
      if (isLateral && light < 0.2 && hashRandom(randomSeed, bud.id, step, 9) < 0.5) {
        bud.dead = true;
        continue;
      }
      const orderFactor = isLateral
        ? 0.85 * Math.pow(0.9, bud.order) * (0.5 + 0.5 * bud.vigor) * (0.4 + 0.6 * light)
        : traits.trunk;
      const length = 10 * orderFactor * ageFactor;
      const jitter = (isLateral ? 0.45 : 0.2) * (0.6 + params.tortuosity * 0.9);
      let dx = bud.dir[0] + (hashRandom(randomSeed, bud.id, step, 1) - 0.5) * jitter;
      let dy = bud.dir[1] + (hashRandom(randomSeed, bud.id, step, 2) - 0.5) * jitter;
      let dz = bud.dir[2] + (hashRandom(randomSeed, bud.id, step, 14) - 0.5) * jitter;
      const windField = services.fields.get<{ x: number; y: number; z: number }>(params.windField);
      const wind = windField?.sample(tip.x, tip.y, tip.z, step) ?? { x: 0, y: 0, z: 0 };
      dx += wind.x * 0.01 * (isLateral ? 1 : 0.35);
      dz += wind.z * 0.01 * (isLateral ? 1 : 0.35);
      dy += params.photo * (isLateral ? 1 : 1.5);
      dy -= params.droop * Math.min(bud.age, 8) * 0.06 * (isLateral ? 1 : 0.3);
      [dx, dy, dz] = normalize(dx, dy, dz);
      const x = tip.x + dx * length;
      const y = tip.y + dy * length;
      const z = tip.z + dz * length;
      const groundHeight = services.fields.get<number>("field.height")?.sample(x, 0, z, step) ?? 0;
      if (isLateral && y < groundHeight + 1) {
        bud.dead = true;
        continue;
      }

      const node: TreeNode = {
        x, y, z,
        parent: bud.tipNode,
        birth: step + 1,
        death: NEVER,
        order: bud.order,
        isBranchRoot: isLateral && bud.age === 0,
        mainTip: 0,
        isLeader: bud.leader,
        axisId: bud.axisId,
        parentAxisId: bud.parentAxisId,
        segmentIndex: bud.segmentIndex,
        pathLength: bud.pathLength + length,
        dirX: dx,
        dirY: dy,
        dirZ: dz,
        ...(() => {
          const up = stableUp([dx, dy, dz]);
          return { upX: up[0], upY: up[1], upZ: up[2] };
        })(),
        vigor: bud.vigor,
        birthLight: light,
        mechanicalLoad: 0,
        phyllotaxis: bud.phyllotaxis,
        budId: bud.id,
        species: params.species,
        fate: 0,
      };
      nodes.push(node);
      const nodeIndex = nodes.length - 1;
      addLightNode(node, 1);
      if (isLateral) {
        if (bud.age === 0) bud.rootNode = nodeIndex;
        nodes[bud.rootNode].mainTip = nodeIndex;
      }
      bud.tipNode = nodeIndex;
      bud.dir = [dx, dy, dz];
      bud.age += 1;
      bud.segmentIndex += 1;
      bud.pathLength += length;

      const oldAge = step > 60
        ? Math.max(0.2, 1 - (step - 60) / 140)
        : 1;
      const minAge = bud.order ? 1 : 5;
      if (bud.leader && step >= 5) {
        bud.vigor *= 1 - params.sympodial * 0.03;
        if (bud.leaderDepth < 2 && hashRandom(randomSeed, bud.id, step, 20) < params.sympodial * 0.15) {
          const basis = perpendicularBasis([dx, dy, dz]);
          const roll = bud.phyllotaxis;
          bud.phyllotaxis += GOLDEN_ANGLE;
          const rx = basis.u[0] * Math.cos(roll) + basis.v[0] * Math.sin(roll);
          const ry = basis.u[1] * Math.cos(roll) + basis.v[1] * Math.sin(roll);
          const rz = basis.u[2] * Math.cos(roll) + basis.v[2] * Math.sin(roll);
          const tilt = params.angle * traits.angleBias[Math.min(bud.order + 1, 4)] * 0.55 * Math.PI / 180;
          for (const sign of [1, -1]) {
            const dir = normalize(
              dx * Math.cos(tilt) + rx * Math.sin(tilt) * sign,
              dy * Math.cos(tilt) + ry * Math.sin(tilt) * sign,
              dz * Math.cos(tilt) + rz * Math.sin(tilt) * sign,
            );
            buds.push({
              id: (bud.id * 31 + step * 7 + 41 + (sign < 0 ? 1 : 0)) | 0,
              tipNode: nodeIndex,
              dir,
              order: bud.order,
              vigor: 0.9,
              age: 0,
              life: Infinity,
              start: step + 1,
              side: sign,
              axisId: nextAxisId++,
              parentAxisId: node.axisId,
              segmentIndex: 0,
              pathLength: node.pathLength,
              phyllotaxis: hashRandom(randomSeed, bud.id, step, 22) * Math.PI * 2,
              leader: true,
              leaderDepth: bud.leaderDepth + 1,
              rootNode: nodeIndex,
              dead: false,
            });
          }
          bud.dead = true;
          continue;
        }
      }
      if (bud.age >= minAge && bud.order < 4 && nodes.length < TREE_MAX_NODES) {
        const attempts = bud.order === 0 ? 2 : 1;
        const basis = perpendicularBasis([dx, dy, dz]);
        const scaffoldChance = 1 - 0.85 * horizonBlend;
        const twigChance = 1 - 0.65 * horizonBlend;
        const lifeScale = bud.order === 0 ? 1 + 7 * horizonBlend : bud.order === 1 ? 1 + 2 * horizonBlend : 1;
        for (let sideIndex = 0; sideIndex < attempts; sideIndex += 1) {
          const rollBase = bud.phyllotaxis;
          bud.phyllotaxis += GOLDEN_ANGLE;
          let chance = params.branch * (0.4 + 0.6 * light) * oldAge;
          if (bud.order === 1) chance *= scaffoldChance;
          if (bud.order === 2) chance *= twigChance;
          if (hashRandom(randomSeed, bud.id, step, 10 + sideIndex) > chance) continue;
          const vigor = bud.vigor * (1 - params.apical * 0.6)
            * (0.8 + 0.4 * hashRandom(randomSeed, bud.id, step, 7 + sideIndex));
          if (vigor < 0.2) continue;
          const side = bud.order ? (bud.side *= -1) : 1;
          const roll = rollBase + (hashRandom(randomSeed, bud.id, step, 16 + sideIndex) - 0.5) * 0.35;
          let rx = basis.u[0] * Math.cos(roll) + basis.v[0] * Math.sin(roll);
          let ry = basis.u[1] * Math.cos(roll) + basis.v[1] * Math.sin(roll);
          let rz = basis.u[2] * Math.cos(roll) + basis.v[2] * Math.sin(roll);
          if (bud.order > 0) {
            ry *= Math.max(0.08, 0.65 - params.plagiotropism * 0.55);
            [rx, ry, rz] = normalize(rx, ry, rz);
          }
          const orderBias = traits.angleBias[Math.min(bud.order + 1, 4)];
          const tilt = (params.angle * orderBias + (hashRandom(randomSeed, bud.id, step, 5 + sideIndex) - 0.5) * 20)
            * Math.PI / 180;
          const dir = normalize(
            dx * Math.cos(tilt) + rx * Math.sin(tilt),
            dy * Math.cos(tilt) + ry * Math.sin(tilt),
            dz * Math.cos(tilt) + rz * Math.sin(tilt),
          );
          const life = (2 + Math.floor(vigor * 8 * (0.6 + hashRandom(randomSeed, bud.id, step, 12 + sideIndex) * 0.8))) * lifeScale;
          buds.push({
            id: (bud.id * 31 + step * 7 + sideIndex + 1) | 0,
            tipNode: nodeIndex,
            dir,
            order: bud.order + 1,
            vigor,
            age: 0,
            life,
            start: step + 1 + Math.floor(hashRandom(randomSeed, bud.id, step, 10 + sideIndex) * 2),
            side,
            axisId: nextAxisId++,
            parentAxisId: node.axisId,
            segmentIndex: 0,
            pathLength: node.pathLength,
            phyllotaxis: hashRandom(randomSeed, bud.id, step, 18 + sideIndex) * Math.PI * 2,
            leader: false,
            leaderDepth: bud.leaderDepth,
            rootNode: nodeIndex,
            dead: false,
          });
        }
      }
      if (bud.order <= 1 && step > 60 && reiterationCount < 48
        && hashRandom(randomSeed, bud.id, step, 30) < params.reiteration * oldAge * (bud.order === 0 ? 0.09 : 0.045)) {
        const basis = perpendicularBasis([dx, dy, dz]);
        const roll = hashRandom(randomSeed, bud.id, step, 31) * Math.PI * 2;
        const radial = [
          basis.u[0] * Math.cos(roll) + basis.v[0] * Math.sin(roll),
          basis.u[1] * Math.cos(roll) + basis.v[1] * Math.sin(roll),
          basis.u[2] * Math.cos(roll) + basis.v[2] * Math.sin(roll),
        ];
        const dir = normalize(dx * 0.3 + radial[0] * 0.9, dy * 0.3 + radial[1] * 0.9 + 0.45, dz * 0.3 + radial[2] * 0.9);
        buds.push({
          id: (bud.id * 31 + step * 7 + 77) | 0,
          tipNode: nodeIndex,
          dir,
          order: Math.min(4, bud.order + 1),
          vigor: 0.8,
          age: 0,
          life: 14,
          start: step + 1,
          side: 1,
          axisId: nextAxisId++,
          parentAxisId: node.axisId,
          segmentIndex: 0,
          pathLength: node.pathLength,
          phyllotaxis: hashRandom(randomSeed, bud.id, step, 38) * Math.PI * 2,
          leader: false,
          leaderDepth: bud.leaderDepth,
          rootNode: nodeIndex,
          dead: false,
        });
        reiterationCount += 1;
      }
      if (bud.order > 0 && bud.age >= bud.life) bud.dead = true;
    }

    if (params.shed > 0 && step >= 6) {
      for (let index = 1; index < nodes.length; index += 1) {
        const node = nodes[index];
        if (node.death < NEVER) continue;
        let dies = nodes[node.parent].death < NEVER;
        if (!dies && !node.isLeader && node.isBranchRoot && step + 1 - node.birth >= 5) {
          const mainTip = nodes[node.mainTip] ?? node;
          dies = sampleLight(mainTip.x, mainTip.y, mainTip.z) < params.shed * 0.3;
        }
        if (dies) {
          node.death = step + 1;
          node.fate = 1;
          addLightNode(node, -1);
          for (const bud of buds) {
            if (bud.tipNode === index) bud.dead = true;
          }
        }
      }
    }
    buds.splice(0, buds.length, ...buds.filter((bud) => !bud.dead));
  }

  const roots: TreeRoot[] = [];
  for (let index = 0; index < params.rootCount; index += 1) {
    const angle = Math.PI * 2 * (index + 0.5) / params.rootCount
      + (hashRandom(randomSeed, 900, index, 10) - 0.5) * 0.5;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const len1 = params.rootSpread * (0.55 + hashRandom(randomSeed, 900, index, 11) * 0.75);
    const len2 = len1 * (0.45 + hashRandom(randomSeed, 900, index, 12) * 0.45);
    const x0 = 0;
    const y0 = 0.5;
    const z0 = 0;
    const x1 = x0 + dirX * len1;
    const y1 = y0 - (0.18 + hashRandom(randomSeed, 900, index, 13) * 0.2) * len1;
    const z1 = z0 + dirZ * len1;
    const x2 = x1 + dirX * len2 * 0.45;
    const y2 = y1 - (0.6 + hashRandom(randomSeed, 900, index, 14) * 0.5) * len2;
    const z2 = z1 + dirZ * len2 * 0.45;
    const w0 = (1.1 + 0.6 * 2.6) * (0.75 + hashRandom(randomSeed, 900, index, 15) * 0.5);
    const w1 = w0 * (0.45 + hashRandom(randomSeed, 900, index, 16) * 0.2);
    roots.push({ x0, y0, z0, x1, y1, z1, w0, w1 });
    roots.push({ x0: x1, y0: y1, z0: z1, x1: x2, y1: y2, z1: z2, w0: w1, w1: Math.max(0.35, w0 * 0.12) });
  }

  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  let minZ = 0;
  let maxZ = 0;
  for (const node of nodes) {
    minX = Math.min(minX, node.x);
    maxX = Math.max(maxX, node.x);
    minY = Math.min(minY, node.y);
    maxY = Math.max(maxY, node.y);
    minZ = Math.min(minZ, node.z);
    maxZ = Math.max(maxZ, node.z);
  }
  return {
    nodes,
    roots,
    lifespan: params.lifespan,
    species: params.species,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ },
  };
}

export const tree = defineGenerator<TreeParams, TreeData>({
  id: "tree",
  apiVersion: 1,
  title: "Parametric tree",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 1234, effect: "regenerate" },
    species: { type: "enum", default: "oak", options: ["oak", "poplar", "pine"], effect: "regenerate" },
    lifespan: { type: "number", default: 300, min: 40, max: 300, step: 1, effect: "regenerate" },
    age: { type: "number", default: 180, min: 0, max: 300, step: 1, effect: "uniform" },
    angle: { type: "number", default: 42, min: 15, max: 85, step: 1, effect: "regenerate" },
    branch: { type: "number", default: 0.65, min: 0.1, max: 1, step: 0.01, effect: "regenerate" },
    apical: { type: "number", default: 0.32, min: 0, max: 0.9, step: 0.01, effect: "regenerate" },
    sympodial: { type: "number", default: 0.35, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    photo: { type: "number", default: 0.15, min: 0, max: 0.6, step: 0.01, effect: "regenerate" },
    droop: { type: "number", default: 0.22, min: 0, max: 0.6, step: 0.01, effect: "regenerate" },
    shade: { type: "number", default: 0.55, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    shed: { type: "number", default: 0.4, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    plagiotropism: { type: "number", default: 0.4, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    tortuosity: { type: "number", default: 0.25, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    reiteration: { type: "number", default: 0.35, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    rootCount: { type: "integer", default: 6, min: 4, max: 12, effect: "rebuild" },
    rootSpread: { type: "number", default: 28, min: 10, max: 60, step: 1, effect: "rebuild" },
    leafDensity: { type: "number", default: 0.65, min: 0, max: 1, step: 0.01, effect: "rebuild" },
    barkColor: { type: "color", default: "#4a3524", effect: "uniform" },
    leafColor: { type: "color", default: "#4f7f38", effect: "uniform" },
    windField: { type: "enum", label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "regenerate" },
  },
  requires: [
    { capability: "field.height", optional: true },
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
    { capability: "field.sun", optional: true },
  ],
  presets: [
    { id: "oak", title: "Oak", params: { species: "oak", angle: 58, branch: 0.7, apical: 0.18, sympodial: 0.65, photo: 0.12, droop: 0.18, shade: 0.55, shed: 0.4, plagiotropism: 0.55, tortuosity: 0.45, reiteration: 0.55, rootCount: 8, rootSpread: 34, leafDensity: 0.75, barkColor: "#453426", leafColor: "#4f7f38" } },
    { id: "poplar", title: "Poplar", params: { species: "poplar", angle: 24, branch: 0.75, apical: 0.55, sympodial: 0.2, photo: 0.35, droop: 0.05, shade: 0.55, shed: 0.4, plagiotropism: 0.68, tortuosity: 0.2, reiteration: 0.3, leafDensity: 0.6, barkColor: "#6d684d", leafColor: "#6e9448" } },
    { id: "pine", title: "Pine", params: { species: "pine", angle: 65, branch: 0.5, apical: 0.4, sympodial: 0.2, photo: 0.18, droop: 0.12, shade: 0.55, shed: 0.75, plagiotropism: 0.3, tortuosity: 0.18, reiteration: 0.15, leafDensity: 0.85, barkColor: "#5a3e2a", leafColor: "#2f5d3a" } },
  ],
  generate(params, seed, services) {
    return generateTreeData(params, seed, services);
  },
  create(data, ctx, params): GeneratorInstance<TreeParams> {
    const group = new THREE.Group();
    group.name = "Tree";
    const barkMaterial = new THREE.MeshStandardMaterial({
      color: params.barkColor,
      emissive: params.barkColor,
      emissiveIntensity: 0.12,
      roughness: 0.9,
    });
    const branchMesh = new THREE.Mesh(new THREE.BufferGeometry(), barkMaterial);
    branchMesh.name = "Tree branches";
    branchMesh.frustumCulled = false;
    group.add(branchMesh);

    const leafPoints = params.species === "pine"
      ? [0, 0, 0, 0.12, 0, -0.07, 0.55, 0, -0.12, 1.7, 0, 0, 0.55, 0, 0.12, 0.12, 0, 0.07]
      : params.species === "poplar"
        ? [0, 0, 0, 0.35, 0, -0.58, 0.9, 0, -0.5, 1.2, 0, 0, 0.9, 0, 0.5, 0.35, 0, 0.58]
        : [0, 0, 0, 0.35, 0.04, -0.48, 0.72, 0.02, -0.66, 0.92, 0, -0.28, 1.18, 0, 0, 0.92, 0, 0.28, 0.72, 0.02, 0.66, 0.35, 0.04, 0.48];
    const leafGeometry = new THREE.BufferGeometry();
    leafGeometry.setAttribute("position", new THREE.Float32BufferAttribute(leafPoints, 3));
    leafGeometry.setIndex(Array.from({ length: leafPoints.length / 3 - 2 }, (_, index) => [0, index + 1, index + 2]).flat());
    leafGeometry.computeVertexNormals();
    const leafMaterial = new THREE.MeshStandardMaterial({
      color: params.leafColor,
      emissive: params.leafColor,
      emissiveIntensity: 0.08,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    const leavesPerTip = params.species === "pine" ? 5 : params.species === "poplar" ? 3 : 4;
    const leafSources: number[] = [];
    for (let index = 1; index < data.nodes.length; index += 1) {
      if (data.nodes[index].order > 0) leafSources.push(index);
    }
    const leafCount = Math.max(1, leafSources.length * leavesPerTip);
    const leafMesh = new THREE.InstancedMesh(leafGeometry, leafMaterial, leafCount);
    leafMesh.name = "Tree leaves";
    leafMesh.frustumCulled = false;
    group.add(leafMesh);

    let currentAge = params.age;
    const dummy = new THREE.Object3D();
    const temp = new THREE.Vector3();
    const temp2 = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let points: THREE.Vector3[] = [];
    let present = new Uint8Array();
    let pipeRadii = new Float32Array();

    const makeTubeGeometry = (segments: Array<{
      a: THREE.Vector3;
      b: THREE.Vector3;
      tangentA: THREE.Vector3;
      tangentB: THREE.Vector3;
      radiusA: number;
      radiusB: number;
      flare?: number;
    }>): THREE.BufferGeometry => {
      const radialSegments = 12;
      const ringsPerSegment = 4;
      const verticesPerSegment = radialSegments * ringsPerSegment;
      const positions = new Float32Array(segments.length * verticesPerSegment * 3);
      const indices = new Uint32Array(segments.length * (ringsPerSegment - 1) * radialSegments * 6);
      let indexOffset = 0;
      for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
        const segment = segments[segmentIndex];
        const direction = segment.b.clone().sub(segment.a);
        const length = Math.max(0.001, direction.length());
        direction.normalize();
        let frameU = new THREE.Vector3().crossVectors(direction, Math.abs(direction.y) < 0.9 ? up : new THREE.Vector3(1, 0, 0)).normalize();
        let previousTangent = direction.clone();
        for (let ring = 0; ring < ringsPerSegment; ring += 1) {
          const t = ring / (ringsPerSegment - 1);
          const t2 = t * t;
          const t3 = t2 * t;
          const h00 = 2 * t3 - 3 * t2 + 1;
          const h10 = t3 - 2 * t2 + t;
          const h01 = -2 * t3 + 3 * t2;
          const h11 = t3 - t2;
          const center = segment.a.clone().multiplyScalar(h00)
            .addScaledVector(segment.tangentA, h10)
            .addScaledVector(segment.b, h01)
            .addScaledVector(segment.tangentB, h11);
          const tangent = segment.a.clone().multiplyScalar(6 * t2 - 6 * t)
            .addScaledVector(segment.tangentA, 3 * t2 - 4 * t + 1)
            .addScaledVector(segment.b, -6 * t2 + 6 * t)
            .addScaledVector(segment.tangentB, 3 * t2 - 2 * t);
          if (tangent.lengthSq() < 1e-8) tangent.copy(direction);
          tangent.normalize();
          const axis = new THREE.Vector3().crossVectors(previousTangent, tangent);
          if (axis.lengthSq() > 1e-8) {
            const sinAngle = axis.length();
            const cosAngle = THREE.MathUtils.clamp(previousTangent.dot(tangent), -1, 1);
            axis.normalize();
            const angle = Math.atan2(sinAngle, cosAngle);
            frameU.applyAxisAngle(axis, angle).normalize();
          }
          const frameV = new THREE.Vector3().crossVectors(tangent, frameU).normalize();
          previousTangent.copy(tangent);
          const radius = THREE.MathUtils.lerp(segment.radiusA, segment.radiusB, t)
            * (1 + (segment.flare ?? 0) * Math.exp(-Math.pow((t - 0.08) / 0.09, 2)));
          for (let side = 0; side < radialSegments; side += 1) {
            const angle = side / radialSegments * Math.PI * 2;
            const point = center.clone()
              .addScaledVector(frameU, Math.cos(angle) * radius)
              .addScaledVector(frameV, Math.sin(angle) * radius);
            const offset = (segmentIndex * verticesPerSegment + ring * radialSegments + side) * 3;
            positions[offset] = point.x;
            positions[offset + 1] = point.y;
            positions[offset + 2] = point.z;
          }
          if (ring < ringsPerSegment - 1) {
            for (let side = 0; side < radialSegments; side += 1) {
              const next = (side + 1) % radialSegments;
              const base = segmentIndex * verticesPerSegment + ring * radialSegments + side;
              const nextRing = base + radialSegments;
              const nextSide = base - side + next;
              indices[indexOffset++] = base;
              indices[indexOffset++] = nextSide;
              indices[indexOffset++] = nextRing;
              indices[indexOffset++] = nextSide;
              indices[indexOffset++] = nextRing - side + next;
              indices[indexOffset++] = nextRing;
            }
          }
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.computeVertexNormals();
      return geometry;
    };

    const buildAgeView = (age: number): void => {
      const gt = growthTime(age, data.lifespan);
      const pipeSum = new Float32Array(data.nodes.length);
      const childCount = new Uint8Array(data.nodes.length);
      present = new Uint8Array(data.nodes.length);
      pipeRadii = new Float32Array(data.nodes.length);
      points = data.nodes.map((node) => new THREE.Vector3(node.x, node.y, node.z));
      present[0] = 1;

      for (let index = 1; index < data.nodes.length; index += 1) {
        const node = data.nodes[index];
        const parent = data.nodes[node.parent];
        const grown = THREE.MathUtils.clamp(gt - node.birth, 0, 1);
        const retracted = THREE.MathUtils.clamp(gt - node.death, 0, 1);
        const progress = grown * (1 - retracted);
        if (progress > 0 && present[node.parent]) {
          present[index] = 1;
          childCount[node.parent] += 1;
          points[index].copy(points[node.parent]).lerp(new THREE.Vector3(node.x, node.y, node.z), progress);
        }
      }
      const tipPipe = 0.4 ** 2.2;
      for (let index = data.nodes.length - 1; index >= 0; index -= 1) {
        if (!present[index]) continue;
        const node = data.nodes[index];
        const pipeRadius = pipeSum[index] > 0 ? Math.pow(pipeSum[index], 1 / 2.2) : 0.4;
        const orderScale = node.order ? Math.pow(0.5, node.order) : 1.6;
        const ageMinimum = 0.4 + 8 * (1 - Math.exp(-Math.max(0, gt - node.birth) / 42)) * orderScale;
        pipeRadii[index] = Math.max(pipeRadius, Math.min(ageMinimum, pipeRadius * 1.6));
        if (index > 0) {
          pipeSum[node.parent] += pipeSum[index] > 0 ? pipeSum[index] : tipPipe;
        }
      }

      const segments: Parameters<typeof makeTubeGeometry>[0] = [];
      for (let index = 1; index < data.nodes.length; index += 1) {
        if (!present[index]) continue;
        const node = data.nodes[index];
        const parent = data.nodes[node.parent];
        const a = points[node.parent];
        const b = points[index];
        const length = a.distanceTo(b);
        if (length <= 0.001) continue;
        const parentAge = Math.max(0, gt - parent.birth);
        const r0 = Math.min(pipeRadii[node.parent], pipeRadii[index] * 1.35);
        const r1 = pipeRadii[index];
        const tangentA = new THREE.Vector3(parent.dirX, parent.dirY, parent.dirZ).multiplyScalar(length * 0.55);
        const tangentB = new THREE.Vector3(node.dirX, node.dirY, node.dirZ).multiplyScalar(length * 0.55);
        if (node.parent === 0) tangentA.set(0, length, 0);
        if (parentAge === 0 && node.order === 0) tangentA.copy(tangentB);
        const flare = node.order === 0 ? 0.55 * Math.exp(-Math.max(0, a.y) / 8) : node.isBranchRoot ? 0.18 : 0;
        segments.push({
          a,
          b,
          tangentA,
          tangentB,
          radiusA: Math.max(0.18, r0),
          radiusB: Math.max(0.18, r1),
          flare,
        });
      }
      for (const root of data.roots) {
        const a = new THREE.Vector3(root.x0, root.y0, root.z0);
        const b = new THREE.Vector3(root.x1, root.y1, root.z1);
        const direction = b.clone().sub(a);
        const tangent = direction.clone().multiplyScalar(0.75);
        segments.push({
          a,
          b,
          tangentA: tangent,
          tangentB: tangent,
          radiusA: root.w0 * 0.55,
          radiusB: root.w1 * 0.55,
          flare: 0.3,
        });
      }
      const oldGeometry = branchMesh.geometry;
      branchMesh.geometry = makeTubeGeometry(segments);
      oldGeometry.dispose();

      let leafIndex = 0;
      for (const index of leafSources) {
        if (!present[index]) continue;
        const node = data.nodes[index];
        const nodeAge = gt - node.birth;
        if (nodeAge < 0.8 || pipeRadii[index] > 0.4 * 2.4) continue;
        const density = params.leafDensity * (childCount[index] === 0 ? 1.4 : 0.6);
        if (hashRandom(node.budId, index, 0, 41) > density) continue;
        const parent = data.nodes[node.parent];
        const direction = temp.set(node.x - parent.x, node.y - parent.y, node.z - parent.z).normalize();
        const point = points[index];
        const radial = temp2.crossVectors(direction, Math.abs(direction.y) < 0.92 ? up : new THREE.Vector3(1, 0, 0)).normalize();
        const baseScale = 5 * Math.min(1, (nodeAge - 0.8) / 2);
        for (let leaf = 0; leaf < leavesPerTip && leafIndex < leafCount; leaf += 1) {
          const roll = hashRandom(node.budId, index, leaf, 43) * Math.PI * 2;
          const leafDirection = radial.clone().applyAxisAngle(direction, roll);
          dummy.position.copy(point).addScaledVector(direction, 0.2)
            .addScaledVector(leafDirection, (hashRandom(node.budId, index, leaf, 44) - 0.5) * 0.8);
          const target = direction.clone().multiplyScalar(0.3)
            .addScaledVector(leafDirection, leaf % 2 === 0 ? 1 : -1).normalize();
          dummy.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), target);
          dummy.rotateX(hashRandom(node.budId, index, leaf, 45) * 0.5);
          const scale = baseScale * (params.species === "pine" ? 0.5 : 0.8 + hashRandom(node.budId, index, leaf, 46) * 0.4);
          dummy.scale.set(scale, scale, scale * 0.65);
          dummy.updateMatrix();
          leafMesh.setMatrixAt(leafIndex, dummy.matrix);
          leafIndex += 1;
        }
      }
      leafMesh.count = leafIndex;
      leafMesh.instanceMatrix.needsUpdate = true;
    };

    const updateEnvironment = (updateCtx: typeof ctx): void => {
      const height = updateCtx.fields.get<number>("field.height");
      group.position.y = height?.sample(0, 0, 0, updateCtx.time.t) ?? 0;
      const wind = updateCtx.fields.get<{ x: number; y: number; z: number }>(params.windField);
      const vector = wind?.sample(0, 1, 0, updateCtx.time.t);
      group.rotation.z = THREE.MathUtils.clamp((vector?.x ?? 0) * 0.0007, -0.06, 0.06);
      group.rotation.x = THREE.MathUtils.clamp(-(vector?.z ?? 0) * 0.0007, -0.06, 0.06);
    };
    buildAgeView(currentAge);
    updateEnvironment(ctx);

    return {
      root: group,
      update(_dt, updateCtx) {
        updateEnvironment(updateCtx);
      },
      setParams(changed) {
        if (typeof changed.age === "number") {
          currentAge = changed.age;
          buildAgeView(currentAge);
        }
        if (typeof changed.barkColor === "string") {
          barkMaterial.color.set(changed.barkColor);
          barkMaterial.emissive.set(changed.barkColor);
        }
        if (typeof changed.leafColor === "string") {
          leafMaterial.color.set(changed.leafColor);
          leafMaterial.emissive.set(changed.leafColor);
        }
      },
      dispose() {
        branchMesh.geometry.dispose();
        leafGeometry.dispose();
        barkMaterial.dispose();
        leafMaterial.dispose();
        leafMesh.dispose();
        group.clear();
      },
    };
  },
});
