import * as THREE from "three";
import { defineGenerator } from "@gen-stage/contract";
import { generatePebbles, type PebbleData, type PebbleParams } from "./generate";

export const pebbles = defineGenerator<PebbleParams, PebbleData>({
  id: "pebbles",
  apiVersion: 1,
  title: "Pebbles",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 1, effect: "regenerate" },
    count: { type: "integer", default: 100, min: 1, max: 5000, effect: "regenerate" },
    area: { type: "number", default: 100, min: 1, max: 500, effect: "regenerate" },
    size: { type: "number", default: 2, min: 0.1, max: 20, effect: "regenerate" },
    color: { type: "color", default: "#8a8478", effect: "uniform" },
  },
  requires: [{ capability: "field.height", optional: true }],
  generate: generatePebbles,
  create(data, _ctx, params) {
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    const material = new THREE.MeshStandardMaterial({ color: params.color });
    const mesh = new THREE.InstancedMesh(geometry, material, data.scales.length);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (let index = 0; index < data.scales.length; index += 1) {
      position.fromArray(data.positions, index * 3);
      scale.set(data.scales[index], data.scales[index] * 0.5, data.scales[index]);
      matrix.compose(position, rotation, scale);
      mesh.setMatrixAt(index, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return {
      root: mesh,
      setParams(changed) { if (changed.color !== undefined) material.color.set(changed.color); },
      dispose() { mesh.dispose(); geometry.dispose(); material.dispose(); },
    };
  },
});
