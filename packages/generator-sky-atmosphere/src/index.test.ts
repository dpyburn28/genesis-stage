import * as THREE from "three";
import { createSeededRandom, schemaDefaults, type Context, type Fields, type SampledField } from "@gen-stage/contract";
import { describe, expect, it, vi } from "vitest";
import {
  generateSkyAtmosphereData,
  internalSunDirection,
  nightBlendFromSunElevation,
  skyAtmosphere,
  skyAtmospherePresets,
  skyAtmosphereSchema,
  type SkyAtmosphereParams,
} from "./index";

function params(overrides: Partial<SkyAtmosphereParams> = {}): SkyAtmosphereParams {
  return { ...schemaDefaults<SkyAtmosphereParams>(skyAtmosphereSchema), ...overrides };
}

function context(fields: Fields = { get: () => undefined }): Context {
  return {
    renderer: null,
    camera: null,
    time: { t: 0, dt: 0 },
    fields,
    random: createSeededRandom,
    resources: { track: (resource) => resource, dispose() {} },
  };
}

function uniforms(instance: ReturnType<typeof skyAtmosphere.create>): Record<string, { value: unknown }> {
  return ((instance.root as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
}

describe("sky-atmosphere generation", () => {
  it("uses the resolved seed and produces serializable deterministic data", () => {
    const services = { random: createSeededRandom, fields: { get: () => undefined } };
    const a = generateSkyAtmosphereData(19, services);
    const b = generateSkyAtmosphereData(19, services);
    const c = generateSkyAtmosphereData(20, services);
    expect(a).toEqual(b);
    expect(c).not.toEqual(a);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    expect(skyAtmosphere.generate(params({ seed: 999 }), 19, services)).toEqual(a);
    expect(skyAtmosphere.generate(params({ seed: 1 }), 19, services)).toEqual(a);
  });

  it("defines valid flat defaults and complete presets", () => {
    const defaults = params();
    expect(Object.values(skyAtmosphereSchema).every((descriptor) => descriptor.type !== "group")).toBe(true);
    for (const [key, descriptor] of Object.entries(skyAtmosphereSchema)) {
      const value = defaults[key];
      if (descriptor.type === "number" && typeof value === "number") {
        expect(value).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
        expect(value).toBeLessThanOrEqual(descriptor.max ?? Infinity);
      }
    }
    expect(skyAtmospherePresets.map((preset) => preset.id)).toEqual([
      "clear-day", "dramatic-sunset", "clear-night", "overcast-weather",
    ]);
    for (const preset of skyAtmospherePresets) {
      const resolved = params(preset.params);
      for (const [key, value] of Object.entries(resolved)) {
        const descriptor = skyAtmosphereSchema[key as keyof SkyAtmosphereParams];
        if (descriptor.type === "number" && typeof value === "number") {
          expect(value, `${preset.id}.${key}`).toBeGreaterThanOrEqual(descriptor.min ?? -Infinity);
          expect(value, `${preset.id}.${key}`).toBeLessThanOrEqual(descriptor.max ?? Infinity);
        }
      }
    }
  });
});

describe("sky-atmosphere renderer", () => {
  it("falls back explicitly when optional fields are absent, zero, or non-finite", () => {
    const sunField: SampledField<{ direction: THREE.Vector3; color: THREE.Color; intensity: number }> = {
      sample: () => ({
        direction: new THREE.Vector3(0, 0, 0),
        color: new THREE.Color("#ffffff"),
        intensity: Number.NaN,
      }),
    };
    const fields = { get: (capability: string) => capability === "field.sun" ? sunField : undefined };
    const value = params({ sunSource: "field", sunAzimuth: 90, sunElevation: 20 });
    const ctx = context(fields);
    const instance = skyAtmosphere.create(
      skyAtmosphere.generate(value, 3, { random: createSeededRandom, fields }),
      ctx,
      value,
    );
    const shaderUniforms = uniforms(instance);
    expect(shaderUniforms.uSunFromField.value).toBe(false);
    expect((shaderUniforms.u_sunDir.value as THREE.Vector3).distanceTo(internalSunDirection(90, 20))).toBeLessThan(1e-8);
    expect(shaderUniforms.u_sunIntensity.value).toBe(value.sunIntensity);
    instance.dispose();
  });

  it("samples field sun multiplicatively and blends finite wind direction", () => {
    const sunField: SampledField<{
      direction: THREE.Vector3; color: THREE.Color; intensity: number;
      params: { sunSize: number; sunBloom: number };
    }> = {
      sample: () => ({
        direction: new THREE.Vector3(0, 1, 0),
        color: new THREE.Color("#80c0ff"),
        intensity: 2,
        params: { sunSize: 0.06, sunBloom: 0.6 },
      }),
    };
    const windField: SampledField<{ x: number; y: number; z: number }> = {
      sample: () => ({ x: 0, y: 7, z: 10 }),
    };
    const fields = {
      get(capability: string) {
        return capability === "field.sun" ? sunField : capability === "field.wind" ? windField : undefined;
      },
    } as Fields;
    const value = params({ sunSource: "field", sunColor: "#ff8080", sunIntensity: 1.5, windInfluence: 1 });
    const ctx = context(fields);
    const instance = skyAtmosphere.create(
      skyAtmosphere.generate(value, 3, { random: createSeededRandom, fields }),
      ctx,
      value,
    );
    const shaderUniforms = uniforms(instance);
    expect(shaderUniforms.uSunFromField.value).toBe(true);
    expect((shaderUniforms.u_sunDir.value as THREE.Vector3).y).toBeCloseTo(1);
    expect(shaderUniforms.u_sunIntensity.value).toBe(3);
    const expectedColor = new THREE.Color("#ff8080").multiply(new THREE.Color("#80c0ff"));
    expect((shaderUniforms.u_sunColor.value as THREE.Color).r).toBeCloseTo(expectedColor.r, 5);
    expect(shaderUniforms.uWindFromField.value).toBe(true);
    expect((shaderUniforms.u_cloud1Direction.value as THREE.Vector3).z).toBeCloseTo(1);
    instance.dispose();
  });

  it("keeps mesh identity for uniform edits and has deterministic absolute time", () => {
    const value = params({ sunSource: "internal", nightMode: "manual", nightBlend: 0.7 });
    const ctx = context();
    const instance = skyAtmosphere.create(
      skyAtmosphere.generate(value, 4, { random: createSeededRandom, fields: ctx.fields }),
      ctx,
      value,
    );
    const mesh = instance.root;
    const shaderUniforms = uniforms(instance);
    const material = (mesh as THREE.Mesh).material;
    instance.setParams({ cloud1Strength: 0.8, zenithDayColor: "#123456", starBrightness: 3 });
    expect(instance.root).toBe(mesh);
    expect((mesh as THREE.Mesh).material).toBe(material);
    expect(shaderUniforms.u_cloud1Strength.value).toBe(0.8);
    expect(shaderUniforms.u_starBrightness.value).toBe(3);
    ctx.time.t = 12.5;
    instance.update?.(0, ctx);
    expect(shaderUniforms.u_time.value).toBe(12.5);
    ctx.time.t = 2;
    instance.update?.(0, ctx);
    expect(shaderUniforms.u_time.value).toBe(2);
    ctx.time.t = 12.5;
    instance.update?.(0, ctx);
    expect(shaderUniforms.u_time.value).toBe(12.5);
    instance.dispose();
  });

  it("maps sun twilight monotonically and manual mode ignores elevation", () => {
    const low = nightBlendFromSunElevation(-12, 10, -12);
    const middle = nightBlendFromSunElevation(-1, 10, -12);
    const high = nightBlendFromSunElevation(10, 10, -12);
    expect(low).toBeCloseTo(1);
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(1);
    expect(high).toBeCloseTo(0);
    expect(nightBlendFromSunElevation(10, -12, 10)).toBeCloseTo(0);

    const value = params({ sunSource: "internal", nightMode: "manual", nightBlend: 0.4 });
    const ctx = context();
    const instance = skyAtmosphere.create(
      skyAtmosphere.generate(value, 5, { random: createSeededRandom, fields: ctx.fields }),
      ctx,
      value,
    );
    instance.setParams({ sunElevation: 80 });
    expect(uniforms(instance).u_nightBlend.value).toBeCloseTo(0.4);
    instance.dispose();
  });

  it("disposes geometry and material exactly once", () => {
    const value = params();
    const ctx = context();
    const instance = skyAtmosphere.create(
      skyAtmosphere.generate(value, 6, { random: createSeededRandom, fields: ctx.fields }),
      ctx,
      value,
    );
    const mesh = instance.root as THREE.Mesh;
    const geometryDispose = vi.spyOn(mesh.geometry, "dispose");
    const materialDispose = vi.spyOn(mesh.material as THREE.ShaderMaterial, "dispose");
    instance.dispose();
    instance.dispose();
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
  });
});
