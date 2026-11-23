import * as THREE from "three";
import { defineGenerator } from "@gen-stage/contract";
import { generate, type SproutData, type SproutParams } from "./generate";

export const sproutPatch = defineGenerator<SproutParams, SproutData>({
  id: "generator-sprout-patch",
  apiVersion: 1,
  title: "Sprout Patch",
  version: "0.1.0",
  role: "generator",
  schema: {
    count: { type: "integer", default: 24, min: 4, max: 96, effect: "regenerate" },
    spread: { type: "number", default: 4, min: 0.5, max: 12, unit: "m", effect: "regenerate" },
    seed: { type: "seed", default: 1, effect: "regenerate" },
    color: { type: "color", default: "#79b86c", effect: "uniform" },
  },
  generate,
  create(data, _ctx, params) {
    const root = new THREE.Group();
    const geometry = new THREE.ConeGeometry(0.18, 1, 5);
    const material = new THREE.MeshBasicMaterial({ color: params.color });
    const sprouts = new THREE.InstancedMesh(geometry, material, data.sprouts.length);
    const transform = new THREE.Object3D();

    data.sprouts.forEach((sprout, index) => {
      transform.position.set(sprout.x, sprout.height / 2, sprout.z);
      transform.rotation.set(0, sprout.angle, 0);
      transform.scale.set(0.65, sprout.height, 0.65);
      transform.updateMatrix();
      sprouts.setMatrixAt(index, transform.matrix);
    });
    sprouts.instanceMatrix.needsUpdate = true;
    root.add(sprouts);

    return {
      root,
      setParams(changed) {
        if (changed.color !== undefined) material.color.set(changed.color);
      },
      dispose() {
        sprouts.dispose();
        geometry.dispose();
        material.dispose();
      },
    };
  },
});
