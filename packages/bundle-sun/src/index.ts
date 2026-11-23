import * as THREE from "three";
import {
  defineBundle,
  defineField,
  defineGenerator,
  type GeneratorInstance,
} from "@gen-stage/contract";

export interface SunParams {
  azimuth: number;
  elevation: number;
  distance: number;
  intensity: number;
  sunSize: number;
  sunBloom: number;
  meshRadius: number;
  color: string;
  meshVisible: boolean;
  hideMeshBelowHorizon: boolean;
}

export interface SunData {
  direction: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  params: SunParams;
}

export function sunDirection(params: SunParams): THREE.Vector3 {
  const azimuth = params.azimuth * Math.PI / 180;
  const elevation = params.elevation * Math.PI / 180;
  const cosElevation = Math.cos(elevation);
  return new THREE.Vector3(
    cosElevation * Math.cos(azimuth),
    Math.sin(elevation),
    cosElevation * Math.sin(azimuth),
  ).normalize();
}

const sunSchema = {
  azimuth: { type: "number" as const, default: 45, min: -180, max: 180, step: 1, effect: "uniform" as const },
  elevation: { type: "number" as const, default: 35, min: -30, max: 89, step: 1, effect: "uniform" as const },
  distance: { type: "number" as const, default: 8500, min: 1000, max: 20000, step: 100, effect: "uniform" as const },
  intensity: { type: "number" as const, default: 1, min: 0, max: 3, step: 0.01, effect: "uniform" as const },
  sunSize: { type: "number" as const, default: 0.03, min: 0.005, max: 0.15, step: 0.001, effect: "rebuild" as const },
  sunBloom: { type: "number" as const, default: 0.4, min: 0, max: 2, step: 0.01, effect: "uniform" as const },
  meshRadius: { type: "number" as const, default: 120, min: 20, max: 800, step: 5, effect: "rebuild" as const },
  color: { type: "color" as const, default: "#fff2bf", effect: "uniform" as const },
  meshVisible: { type: "boolean" as const, default: true, effect: "uniform" as const },
  hideMeshBelowHorizon: { type: "boolean" as const, default: true, effect: "uniform" as const },
};

const sunField = defineField<SunParams, SunData>({
  id: "field.sun",
  apiVersion: 1,
  title: "Sun field",
  version: "0.1.0",
  role: "field",
  checkpointStateless: true,
  schema: sunSchema,
  provides: ["field.sun"],
  create(_ctx, initialParams) {
    let params = { ...initialParams };
    return {
      sample: () => ({
        direction: sunDirection(params),
        color: new THREE.Color(params.color),
        intensity: params.intensity,
        params,
      }),
      setParams(changed) {
        params = { ...params, ...changed };
      },
      dispose() {},
    };
  },
});

const sunGenerator = defineGenerator<SunParams, SunData>({
  id: "sun",
  apiVersion: 1,
  title: "Sun",
  version: "0.1.0",
  role: "generator",
  checkpointStateless: true,
  schema: sunSchema,
  provides: ["sun"],
  generate(params) {
    return {
      direction: sunDirection(params),
      color: new THREE.Color(params.color),
      intensity: params.intensity,
      params,
    };
  },
  create(data, ctx): GeneratorInstance<SunParams> {
    const meshRadius = data.params.meshRadius * data.params.sunSize / 0.03;
    const geometry = new THREE.SphereGeometry(meshRadius, 24, 16);
    const material = new THREE.MeshBasicMaterial({
      color: data.color,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(data.direction).multiplyScalar(data.params.distance);
    mesh.frustumCulled = false;
    mesh.visible = data.params.meshVisible
      && (!data.params.hideMeshBelowHorizon || data.direction.y > -0.03);
    mesh.renderOrder = 999;

    const light = new THREE.DirectionalLight(data.color, data.intensity);
    light.position.copy(data.direction).multiplyScalar(data.params.distance);

    const group = new THREE.Group();
    group.name = "Sun";
    group.add(mesh, light);

    return {
      root: group,
      update(_dt, updateCtx) {
        const field = updateCtx.fields.get<SunData>("field.sun");
        if (!field) return;
        const value = field.sample(0, 0, 0, updateCtx.time.t);
        mesh.position.copy(value.direction).multiplyScalar(value.params.distance);
        mesh.visible = value.params.meshVisible
          && (!value.params.hideMeshBelowHorizon || value.direction.y > -0.03);
        material.color.copy(value.color).multiplyScalar(value.intensity);
        light.position.copy(value.direction).multiplyScalar(value.params.distance);
        light.color.copy(value.color);
        light.intensity = value.intensity;
      },
      setParams(changed) {
        if (typeof changed.azimuth === "number" || typeof changed.elevation === "number") {
          const fieldParams = { ...data.params, ...changed };
          const direction = sunDirection(fieldParams);
          data.params.azimuth = fieldParams.azimuth;
          data.params.elevation = fieldParams.elevation;
          mesh.position.copy(direction).multiplyScalar(data.params.distance);
          light.position.copy(direction).multiplyScalar(data.params.distance);
        }
        if (typeof changed.distance === "number") {
          data.params.distance = changed.distance;
          mesh.position.copy(sunDirection(data.params)).multiplyScalar(changed.distance);
          light.position.copy(sunDirection(data.params)).multiplyScalar(changed.distance);
        }
        if (typeof changed.intensity === "number") {
          data.params.intensity = changed.intensity;
          light.intensity = changed.intensity;
        }
        if (typeof changed.color === "string") {
          data.params.color = changed.color;
          const color = new THREE.Color(changed.color);
          data.color.copy(color);
          material.color.copy(color);
          light.color.copy(color);
        }
        if (typeof changed.meshVisible === "boolean") {
          data.params.meshVisible = changed.meshVisible;
          mesh.visible = changed.meshVisible
            && (!data.params.hideMeshBelowHorizon || sunDirection(data.params).y > -0.03);
        }
        if (typeof changed.hideMeshBelowHorizon === "boolean") {
          data.params.hideMeshBelowHorizon = changed.hideMeshBelowHorizon;
          mesh.visible = data.params.meshVisible
            && (!changed.hideMeshBelowHorizon || sunDirection(data.params).y > -0.03);
        }
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        light.dispose();
      },
    };
  },
});

export const sun = defineBundle<SunParams>({
  id: "sun",
  apiVersion: 1,
  title: "Sun",
  version: "0.1.0",
  schema: sunSchema,
  presets: [
    { id: "high-noon", title: "High noon", params: { azimuth: 15, elevation: 65, intensity: 1, color: "#fff4d2" } },
    { id: "golden-hour", title: "Golden hour", params: { azimuth: -60, elevation: 18, intensity: 1, color: "#ffc47a" } },
    { id: "overcast-light", title: "Overcast light", params: { azimuth: 20, elevation: 48, intensity: 0.65, color: "#dfe9ff" } },
  ],
  members: [sunField, sunGenerator],
  provides: ["field.sun", "sun"],
});
