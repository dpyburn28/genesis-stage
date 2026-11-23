import * as THREE from "three";
import { defineGenerator } from "@gen-stage/contract";
import { generate, type OrbitData, type OrbitParams } from "./generate";

export const orbitDots = defineGenerator<OrbitParams, OrbitData>({
  id: "generator-orbit-dots",
  apiVersion: 1,
  title: "Orbit Dots",
  version: "0.1.0",
  role: "generator",
  schema: {
    count: { type: "integer", default: 48, min: 8, max: 160, effect: "regenerate" },
    radius: { type: "number", default: 3, min: 0.5, max: 8, unit: "m", effect: "regenerate" },
    seed: { type: "seed", default: 1, effect: "regenerate" },
    color: { type: "color", default: "#e9c46a", effect: "uniform" },
  },
  generate,
  create(data, _ctx, params) {
    const root = new THREE.Group();
    const geometry = new THREE.SphereGeometry(0.055, 8, 6);
    const material = new THREE.MeshBasicMaterial({ color: params.color });
    const dots = new THREE.InstancedMesh(geometry, material, data.positions.length);
    const transform = new THREE.Object3D();

    data.positions.forEach(([x, y, z], index) => {
      transform.position.set(x, y, z);
      transform.updateMatrix();
      dots.setMatrixAt(index, transform.matrix);
    });
    dots.instanceMatrix.needsUpdate = true;
    root.add(dots);

    return {
      root,
      setParams(changed) {
        if (changed.color !== undefined) material.color.set(changed.color);
      },
      dispose() {
        dots.dispose();
        geometry.dispose();
        material.dispose();
      },
    };
  },
});
