import { describe, expect, it } from "vitest";
import {
  generateTerrainMeshHeights,
  generateDuneHeightmap,
  sampleHeightmap,
  terrainProfile,
  windDirectionDegrees,
  type TerrainParams,
} from "./index";
import type { Fields, SampledField } from "@gen-stage/contract";

const params: TerrainParams = {
  seed: 1,
  terrainSize: 400,
  meshResolution: 96,
  heightmapResolution: 128,
  duneHeight: 45,
  duneSpacing: 120,
  stossLength: 0.68,
  interduneFrac: 0.25,
  crestSharpness: 2.5,
  crestWander: 0.35,
  crestWanderScale: 0.004,
  envelopeScale: 0.002,
  envelopeContrast: 0.7,
  compoundAmp: 0.18,
  compoundRatio: 0.28,
  color: "#c5a36a",
  rippleFreq: 0.08,
  rippleStrength: 0.25,
  rippleSpeed: 16,
  grainScale: 0.8,
  grainStrength: 0.22,
  ambientStrength: 0.3,
  specularPower: 32,
  specularStrength: 0.4,
  windField: "field.wind",
};

describe("dune terrain bundle", () => {
  it("generates the same heightmap for the same params and wind", () => {
    expect(generateDuneHeightmap(params, 45)).toEqual(generateDuneHeightmap(params, 45));
  });

  it("uses a stable seed to vary the dune texture without changing the base profile", () => {
    const first = generateDuneHeightmap({ ...params, seed: 1 }, 45);
    const second = generateDuneHeightmap({ ...params, seed: 2 }, 45);
    expect(second).not.toEqual(first);
    expect(generateDuneHeightmap({ ...params, seed: 1 }, 45)).toEqual(first);
  });

  it("returns bounded bilinear heights", () => {
    const data = generateDuneHeightmap(params, 45);
    for (const point of [[0, 0], [100, -100], [-200, 200]]) {
      const height = sampleHeightmap(data, params, point[0], point[1]);
      expect(height).toBeGreaterThanOrEqual(0);
      expect(height).toBeLessThanOrEqual(params.duneHeight);
      expect(Number.isFinite(height)).toBe(true);
    }
  });

  it("has a continuous stoss-to-lee profile", () => {
    expect(terrainProfile(0, 0.68, 2.5)).toBe(0);
    expect(terrainProfile(0.68, 0.68, 2.5)).toBeGreaterThan(0);
    expect(terrainProfile(1, 0.68, 2.5)).toBe(0);
  });

  it("builds mesh heights from the same field sampler that consumers use", () => {
    const smallTerrain = { ...params, meshResolution: 3 };
    const heightField: SampledField<number> = {
      sample: (x, _y, z) => x + z,
    };
    const meshHeights = generateTerrainMeshHeights(smallTerrain, heightField, 45);

    expect(Array.from(meshHeights)).toEqual([
      -400, -200, 0,
      -200, 0, 200,
      0, 200, 400,
    ]);
  });

  it("uses configured wind direction instead of animated samples", () => {
    let sampleCalls = 0;
    const metadata = { directionDegrees: 135 };
    const wind: SampledField<{ x: number; y: number; z: number }> = {
      sample: (_x, _y, _z, t) => {
        sampleCalls += 1;
        return { x: Math.cos(t), y: 0, z: Math.sin(t) };
      },
      metadata,
    };
    const fields: Fields = {
      get<S>(capability: string) {
        return capability === "field.wind" ? wind as SampledField<S> : undefined;
      },
    };

    expect(windDirectionDegrees(fields)).toBe(135);
    expect(sampleCalls).toBe(0);
    metadata.directionDegrees = 210;
    expect(windDirectionDegrees(fields)).toBe(210);
  });
});
