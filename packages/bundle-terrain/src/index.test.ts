import { describe, expect, it } from "vitest";
import {
  generateDuneHeightmap,
  generateTerrainMeshHeights,
  normalizeTerrainParams,
  sampleHeightmap,
  terrainAmplitude,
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
  morphology: "transverse",
  duneHeight: 45,
  duneSpacing: 120,
  stossLength: 0.66,
  crestSharpness: 1.8,
  crestMeander: 0.35,
  crestLinearity: 0.6,
  steepness: 33,
  roughness: 0.25,
  color: "#c9a16b",
  crestTint: "#e3c58e",
  slipFaceTint: "#9c7442",
  rippleFreq: 0.08,
  rippleStrength: 0.25,
  rippleSpeed: 16,
  grainScale: 0.8,
  grainStrength: 0.22,
  ambientStrength: 0.32,
  specularPower: 32,
  specularStrength: 0.35,
  windField: "field.wind",
};

describe("dune terrain bundle", () => {
  it("generates the same heightmap for the same params and wind", () => {
    expect(generateDuneHeightmap(params, 45)).toEqual(generateDuneHeightmap(params, 45));
  });

  it("uses a stable seed to vary the dune texture", () => {
    const first = generateDuneHeightmap({ ...params, seed: 1 }, 45);
    const second = generateDuneHeightmap({ ...params, seed: 2 }, 45);
    expect(second).not.toEqual(first);
    expect(generateDuneHeightmap({ ...params, seed: 1 }, 45)).toEqual(first);
  });

  it("produces a different field for every morphology", () => {
    const fields = (["transverse", "barchan", "linear", "star"] as const).map((morphology) =>
      generateDuneHeightmap({ ...params, morphology }, 45),
    );
    for (let index = 0; index < fields.length; index += 1) {
      for (let other = index + 1; other < fields.length; other += 1) {
        expect(fields[index]).not.toEqual(fields[other]);
      }
    }
  });

  it("returns bounded bilinear heights", () => {
    const data = generateDuneHeightmap(params, 45);
    for (const point of [[0, 0], [100, -100], [-150, 150]]) {
      const height = sampleHeightmap(data, params, point[0], point[1]);
      expect(height).toBeGreaterThanOrEqual(0);
      expect(height).toBeLessThanOrEqual(params.duneHeight);
      expect(Number.isFinite(height)).toBe(true);
    }
  });

  it("keeps neighbour slopes near the angle of repose", () => {
    const data = generateDuneHeightmap(params, 45);
    const amplitude = terrainAmplitude(params);
    const resolution = params.heightmapResolution;
    const cell = params.terrainSize / (resolution - 1);
    let steepest = 0;
    for (let iz = 0; iz < resolution; iz += 1) {
      for (let ix = 0; ix < resolution; ix += 1) {
        const height = data[iz * resolution + ix] * amplitude;
        if (ix < resolution - 1) {
          const east = data[iz * resolution + ix + 1] * amplitude;
          steepest = Math.max(steepest, Math.abs(east - height) / cell);
        }
        if (iz < resolution - 1) {
          const south = data[(iz + 1) * resolution + ix] * amplitude;
          steepest = Math.max(steepest, Math.abs(south - height) / cell);
        }
      }
    }
    const limit = Math.tan(params.steepness * Math.PI / 180);
    expect(steepest).toBeLessThanOrEqual(limit * 1.5);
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

  it("rotates the dune field when the wind direction changes", () => {
    const north = generateDuneHeightmap(params, 0);
    const east = generateDuneHeightmap(params, 90);
    expect(east).not.toEqual(north);
  });

  it("normalizes legacy parameters onto the new controls", () => {
    const normalized = normalizeTerrainParams({
      ...params,
      crestMeander: 0,
      crestWander: 0.8,
      interduneFrac: 0.3,
    });
    expect(normalized.crestMeander).toBeCloseTo(0.8);
    expect(normalized.steepness).toBeLessThan(params.steepness);
  });
});
