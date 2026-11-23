import type { GenerateServices } from "@gen-stage/contract";

export interface PebbleParams {
  seed: number;
  count: number;
  area: number;
  size: number;
  color: string;
}

export interface PebbleData {
  positions: Float32Array;
  scales: Float32Array;
}

export function generatePebbles(params: PebbleParams, seed: number, services: GenerateServices): PebbleData {
  const random = services.random(seed);
  const height = services.fields.get<number>("field.height");
  const positions = new Float32Array(params.count * 3);
  const scales = new Float32Array(params.count);
  for (let index = 0; index < params.count; index += 1) {
    const x = (random.next() - 0.5) * params.area;
    const z = (random.next() - 0.5) * params.area;
    const scale = params.size * (0.5 + random.next());
    positions.set([x, (height?.sample(x, 0, z, 0) ?? 0) + scale * 0.5, z], index * 3);
    scales[index] = scale;
  }
  return { positions, scales };
}
