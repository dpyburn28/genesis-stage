import * as THREE from "three";
import { defineGenerator, type GeneratorInstance } from "@gen-stage/contract";

export interface ScatterParams {
  seed: number;
  count: number;
  spread: number;
  size: number;
  color: string;
  windField: string;
}

export interface ScatterPoint {
  x: number;
  z: number;
  scale: number;
  rotation: number;
}

export const scatter = defineGenerator<ScatterParams, ScatterPoint[]>({
  id: "scatter",
  apiVersion: 1,
  title: "Scatter cubes",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 11, effect: "regenerate" },
    count: { type: "integer", default: 36, min: 1, max: 200, effect: "regenerate" },
    spread: { type: "number", default: 180, min: 20, max: 350, step: 5, effect: "regenerate" },
    size: { type: "number", default: 1.4, min: 0.2, max: 5, step: 0.1, effect: "rebuild" },
    color: { type: "color", default: "#6fa7a0", effect: "uniform" },
    windField: { type: "enum", label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" },
  },
  requires: [
    { capability: "field.height", optional: true },
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
  ],
  presets: [
    { id: "dense", title: "Dense", params: { count: 64, spread: 180, size: 1.2, color: "#6fa7a0" } },
    { id: "markers", title: "Tall markers", params: { count: 18, spread: 220, size: 2.4, color: "#f2c879" } },
    { id: "sparse", title: "Sparse", params: { count: 25, spread: 300, size: 0.8, color: "#b7c7ff" } },
  ],
  generate(params, seed, services) {
    let state = seed >>> 0;
    const random = () => {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 0x100000000;
    };
    const points: ScatterPoint[] = [];
    for (let index = 0; index < params.count; index += 1) {
      points.push({
        x: (random() - 0.5) * params.spread,
        z: (random() - 0.5) * params.spread,
        scale: 0.75 + random() * 0.5,
        rotation: random() * Math.PI,
      });
    }
    return points;
  },
  create(points, ctx, params): GeneratorInstance<ScatterParams> {
    const geometry = new THREE.BoxGeometry(params.size, params.size, params.size);
    const material = new THREE.MeshStandardMaterial({ color: params.color, roughness: 0.75 });
    const group = new THREE.Group();
    group.name = "Scatter";

    const meshes: THREE.Mesh[] = [];
    const height = ctx.fields.get<number>("field.height");
    for (const point of points) {
      const mesh = new THREE.Mesh(geometry, material);
      const ground = height?.sample(point.x, 0, point.z, ctx.time.t) ?? 0;
      mesh.position.set(point.x, ground + params.size * point.scale * 0.5, point.z);
      mesh.scale.setScalar(point.scale);
      mesh.rotation.y = point.rotation;
      meshes.push(mesh);
      group.add(mesh);
    }

    return {
      root: group,
      update(_dt, updateCtx) {
        const currentHeight = updateCtx.fields.get<number>("field.height");
        const wind = updateCtx.fields.get<{ x: number; y: number; z: number }>(params.windField);
        const t = updateCtx.time.t;
        for (let index = 0; index < meshes.length; index += 1) {
          const mesh = meshes[index];
          const x = points[index].x;
          const z = points[index].z;
          const ground = currentHeight?.sample(x, 0, z, t) ?? 0;
          const vector = wind?.sample(x, ground + 1, z, t);
          mesh.position.y = ground + params.size * points[index].scale * 0.5;
          if (vector) {
            mesh.rotation.z = THREE.MathUtils.clamp(vector.x * 0.015, -0.35, 0.35);
            mesh.rotation.x = THREE.MathUtils.clamp(-vector.z * 0.015, -0.35, 0.35);
          }
        }
      },
      setParams(changed) {
        if (typeof changed.color === "string") material.color.set(changed.color);
        if (typeof changed.size === "number") {
          for (const mesh of meshes) {
            const ground = height?.sample(mesh.position.x, 0, mesh.position.z, ctx.time.t) ?? 0;
            mesh.position.y = ground + changed.size * mesh.scale.x * 0.5;
          }
        }
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        group.clear();
      },
    };
  },
});
