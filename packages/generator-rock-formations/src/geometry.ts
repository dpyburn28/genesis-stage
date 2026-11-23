import * as THREE from "three";
import type { RockVariant } from "./generate";

function deform(
  position: THREE.BufferAttribute,
  variant: RockVariant,
  erosion: number,
  layers: number,
): void {
  const point = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index);
    if (variant === "boulder") {
      const noise = Math.sin(point.x * 4.1 + point.y * 7.3 + point.z * 5.7);
      const factor = 1 + noise * erosion * 0.12;
      point.x *= factor;
      point.y *= factor * 0.88;
      point.z *= factor;
      point.y += (Math.sin(point.x * 5.2) + Math.cos(point.z * 4.8)) * erosion * 0.06;
    } else if (variant === "monolith") {
      const height = Math.max(0, point.y);
      const taper = 1 - height * (0.10 + erosion * 0.08);
      const sideNoise = Math.sin(point.y * 5.0 + point.x * 4.0 + point.z * 3.0);
      point.x *= taper * (1 + sideNoise * erosion * 0.09);
      point.z *= taper * (1 - sideNoise * erosion * 0.08);
      point.x += Math.sin(height * 7.0 + point.z * 5.0) * erosion * 0.065;
      point.z += Math.sin(height * 8.0 + point.x * 5.0) * erosion * 0.045;
      const topWeight = Math.pow(Math.min(height / 1.15, 1), 5);
      point.y += topWeight * Math.sin(point.x * 5.0 + point.z * 4.0) * erosion * 0.1;
    } else {
      const offset = Math.sin(point.y * (3 + layers) + point.x * 3.4 + point.z * 5.1);
      point.x *= 1 + offset * erosion * 0.08;
      point.z *= 1 - offset * erosion * 0.06;
    }
    position.setXYZ(index, point.x, point.y, point.z);
  }
  position.needsUpdate = true;
}

export function createRockGeometry(variant: RockVariant, erosion: number, layers: number): THREE.BufferGeometry {
  let geometry: THREE.BufferGeometry;
  if (variant === "boulder") {
    geometry = new THREE.IcosahedronGeometry(0.72, 2);
  } else if (variant === "monolith") {
    geometry = new THREE.BoxGeometry(1, 1.15, 0.65, 4, 6, 3);
    geometry.translate(0, 0.575, 0);
  } else {
    const profile = [new THREE.Vector2(0, 0), new THREE.Vector2(0.8, 0)];
    for (let layer = 0; layer < layers; layer += 1) {
      const top = (layer + 1) * 0.65 / layers;
      const radius = 0.8 * (1 - layer * 0.045);
      profile.push(new THREE.Vector2(radius * 0.97, top));
      if (layer < layers - 1) profile.push(new THREE.Vector2(radius * 0.91, top));
    }
    profile.push(new THREE.Vector2(0, 0.65));
    geometry = new THREE.LatheGeometry(profile, 9);
  }
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  deform(position, variant, erosion, layers);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  if (geometry.boundingBox) geometry.translate(0, -geometry.boundingBox.min.y, 0);
  geometry.computeBoundingSphere();
  return geometry;
}
