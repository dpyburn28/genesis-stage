import * as THREE from "three";
import { defineGenerator, type Context, type GeneratorInstance } from "@gen-stage/contract";

export interface CubeParams {
  seed: number;
  size: number;
  color: string;
  rotationSpeed: number;
}

export interface CubeData {
  size: number;
  color: string;
}

export const cube = defineGenerator<CubeParams, CubeData>({
  id: "cube",
  apiVersion: 1,
  title: "Rotating cube",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 1, effect: "regenerate", label: "Seed" },
    size: { type: "number", default: 1.5, min: 0.2, max: 4, step: 0.1, effect: "rebuild", label: "Size" },
    color: { type: "color", default: "#5b8cff", effect: "uniform", label: "Color" },
    rotationSpeed: { type: "number", default: 0.5, min: -2, max: 2, step: 0.05, unit: "rad/s", effect: "uniform", label: "Rotation speed" },
  },
  presets: [
    { id: "blue", title: "Blue", params: { color: "#5b8cff", size: 1.5, rotationSpeed: 0.5 } },
    { id: "coral", title: "Coral", params: { color: "#ff8066", size: 1.1, rotationSpeed: -0.8 } },
    { id: "gold", title: "Gold", params: { color: "#e8bd55", size: 2, rotationSpeed: 0.2 } },
  ],
  generate(params) {
    return { size: params.size, color: params.color };
  },
  create(data, ctx, params): GeneratorInstance<CubeParams> {
    const geometry = new THREE.BoxGeometry(data.size, data.size, data.size);
    const material = new THREE.MeshStandardMaterial({ color: data.color });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = 0.35;
    let speed = params.rotationSpeed;

    const light = new THREE.DirectionalLight("#ffffff", 3);
    light.position.set(3, 5, 4);
    const group = new THREE.Group();
    group.add(mesh, light);

    return {
      root: group,
      update(dt) {
        mesh.rotation.y += speed * dt;
      },
      setParams(changed) {
        if (typeof changed.color === "string") material.color.set(changed.color);
        if (typeof changed.rotationSpeed === "number") speed = changed.rotationSpeed;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        light.dispose();
      },
    };
  },
});
