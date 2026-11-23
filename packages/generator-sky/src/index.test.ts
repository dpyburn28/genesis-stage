import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createSeededRandom, type Context, type SampledField } from "@gen-stage/contract";
import {
  nightBlendFromSunDirectionY,
  sampleSphericalCloudField,
  skyDesert,
  skyTemperate,
  type DesertSkyParams,
  type TemperateSkyParams,
} from "./index";

const temperateParams: TemperateSkyParams = {
  topColor: "#1a66e6",
  bottomColor: "#e6b380",
  cloudSpeed: 0.05,
  cloudScale: 2,
  cloudDensity: 0.4,
  cloudSoftness: 0.5,
  cloudBrightness: 1,
  horizonFade: 0.15,
  horizonOffset: 0,
  cloudHeight: 0,
};

const desertParams: DesertSkyParams = {
  zenithColor: "#1c55c8",
  horizonColor: "#c89b5a",
  groundColor: "#b48246",
  horizonSharpness: 1.8,
  horizonOffset: 0.05,
  hazeColor: "#e6b978",
  hazeStrength: 0.6,
  cloudSpeed: 0.03,
  cloudScale: 1.5,
  cloudDensity: 0.65,
  cloudSoftness: 0.35,
  cloudBrightness: 1,
  cloudHeight: 0.1,
  cloudColor: "#fff8e6",
  cloudShadowColor: "#a08c6e",
  starDensity: 50,
  starBrightness: 1,
  starSize: 1,
  nightBlend: 0,
  autoNight: true,
};

function createContext(sunY = 1): {
  context: Context;
  setSunY(value: number): void;
} {
  let currentSunY = sunY;
  const sunField: SampledField<{
    direction: THREE.Vector3;
    color: THREE.Color;
    intensity: number;
    params: { sunSize: number; sunBloom: number };
  }> = {
    sample: () => ({
      direction: new THREE.Vector3(1, currentSunY, 0).normalize(),
      color: new THREE.Color("#fff2bf"),
      intensity: 1,
      params: { sunSize: 0.03, sunBloom: 0.4 },
    }),
  };
  return {
    context: {
      renderer: null,
      camera: null,
      time: { t: 0, dt: 0 },
      fields: {
        get<S>(capability: string) {
          return capability === "field.sun" ? sunField as SampledField<S> : undefined;
        },
      },
      random: createSeededRandom,
      resources: { track: (resource) => resource, dispose() {} },
    },
    setSunY(value) {
      currentSunY = value;
    },
  };
}

function materialUniforms(root: unknown): Record<string, { value: unknown }> {
  const material = (root as THREE.Mesh).material;
  if (!(material instanceof THREE.ShaderMaterial)) throw new Error("Expected a sky ShaderMaterial");
  return material.uniforms as Record<string, { value: unknown }>;
}

function materialFragmentShader(root: unknown): string {
  const material = (root as THREE.Mesh).material;
  if (!(material instanceof THREE.ShaderMaterial)) throw new Error("Expected a sky ShaderMaterial");
  return material.fragmentShader;
}

describe("sky generators", () => {
  it("provides temperate sky controls and updates its animated shader", () => {
    const params = temperateParams;
    const context = createContext().context;
    const instance = skyTemperate.create(skyTemperate.generate(params, 1, {
      random: createSeededRandom,
      fields: context.fields,
    }), context, params);
    const uniforms = materialUniforms(instance.root);

    expect((instance.root as THREE.Mesh).name).toBe("Sky");
    expect((instance.root as THREE.Mesh).userData.stageBackground).toBe(true);
    expect(uniforms.u_cloudDensity.value).toBe(params.cloudDensity);
    instance.setParams({ cloudDensity: 0.7 });
    expect(uniforms.u_cloudDensity.value).toBe(0.7);
    context.time.t = 4;
    instance.update?.(0, context);
    expect(uniforms.u_time.value).toBe(4);
    instance.dispose();
  });

  it("tracks sun elevation for automatic desert night and permits manual override", () => {
    const params = desertParams;
    const context = createContext(-1);
    const sunCtx = context.context;
    const instance = skyDesert.create(skyDesert.generate(params, 1, {
      random: createSeededRandom,
      fields: sunCtx.fields,
    }), sunCtx, params);
    const uniforms = materialUniforms(instance.root);

    expect(uniforms.u_nightBlend.value).toBeCloseTo(1);
    context.setSunY(1);
    instance.update?.(0, sunCtx);
    expect(uniforms.u_nightBlend.value).toBeCloseTo(0);
    instance.setParams({ autoNight: false, nightBlend: 0.35 });
    context.setSunY(-1);
    instance.update?.(0, sunCtx);
    expect(uniforms.u_nightBlend.value).toBeCloseTo(0.35);
    instance.dispose();
  });

  it("uses seam-free spherical noise for both sky cloud layers", () => {
    const epsilon = 0.00001;
    const side = Math.sqrt(1 - epsilon * epsilon);
    const aroundSeamA = sampleSphericalCloudField({ x: -side, y: 0, z: epsilon }, desertParams, 1);
    const aroundSeamB = sampleSphericalCloudField({ x: -side, y: 0, z: -epsilon }, desertParams, 1);
    const aroundPoleA = sampleSphericalCloudField({ x: epsilon, y: side, z: 0 }, desertParams, 1);
    const aroundPoleB = sampleSphericalCloudField({ x: -epsilon, y: side, z: 0 }, desertParams, 1);
    const context = createContext().context;
    const temperate = skyTemperate.create(
      skyTemperate.generate(temperateParams, 1, {
        random: createSeededRandom,
        fields: context.fields,
      }),
      context,
      temperateParams,
    );
    const desertContext = createContext().context;
    const desert = skyDesert.create(
      skyDesert.generate(desertParams, 1, {
        random: createSeededRandom,
        fields: desertContext.fields,
      }),
      desertContext,
      desertParams,
    );

    expect(Math.abs(aroundSeamA - aroundSeamB)).toBeLessThan(0.002);
    expect(Math.abs(aroundPoleA - aroundPoleB)).toBeLessThan(0.002);
    expect(materialFragmentShader(temperate.root)).toContain("sphericalCloudField");
    expect(materialFragmentShader(temperate.root)).not.toContain("atan(");
    expect(materialFragmentShader(desert.root)).toContain("sphericalCloudField");
    expect(materialFragmentShader(desert.root)).not.toContain("cloudProjection");
    temperate.dispose();
    desert.dispose();
  });

  it("updates every desert cloud control on the live shader", () => {
    const params = desertParams;
    const context = createContext().context;
    const instance = skyDesert.create(skyDesert.generate(params, 1, {
      random: createSeededRandom,
      fields: context.fields,
    }), context, params);
    const uniforms = materialUniforms(instance.root);
    instance.setParams({
      cloudSpeed: 0.12,
      cloudScale: 3.5,
      cloudDensity: 0.4,
      cloudSoftness: 0.2,
      cloudHeight: -0.3,
      cloudBrightness: 1.2,
    });

    expect(uniforms.u_cloudSpeed.value).toBe(0.12);
    expect(uniforms.u_cloudScale.value).toBe(3.5);
    expect(uniforms.u_cloudDensity.value).toBe(0.4);
    expect(uniforms.u_cloudSoftness.value).toBe(0.2);
    expect(uniforms.u_cloudHeight.value).toBe(-0.3);
    expect(uniforms.u_cloudBrightness.value).toBe(1.2);
    instance.dispose();
  });

  it("maps sun elevation smoothly into the original night range", () => {
    expect(nightBlendFromSunDirectionY(-0.1)).toBeCloseTo(1);
    expect(nightBlendFromSunDirectionY(0.5)).toBeCloseTo(0);
    expect(nightBlendFromSunDirectionY(0.2)).toBeGreaterThan(0);
    expect(nightBlendFromSunDirectionY(0.2)).toBeLessThan(1);
  });

  it("requires the sun field when creating the desert sky", () => {
    const params = desertParams;
    const context = createContext().context;
    const noSunContext = {
      ...context,
      fields: { get: () => undefined },
    } as Context;
    expect(() => skyDesert.create(
      skyDesert.generate(params, 1, { random: createSeededRandom, fields: noSunContext.fields }),
      noSunContext,
      params,
    )).toThrow('Desert sky requires the "field.sun" capability');
  });
});
