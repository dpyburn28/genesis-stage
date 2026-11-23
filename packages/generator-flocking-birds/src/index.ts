import * as THREE from "three";
import { defineGenerator, type Context } from "@gen-stage/contract";
import { generateFlockingBirds, type Bird, type FlockingBirdsParams } from "./generate";

export type { Bird, FlockingBirdsParams } from "./generate";

function geometry(vertices: number[]): THREE.BufferGeometry {
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  result.computeVertexNormals();
  return result;
}

export const flockingBirds = defineGenerator<FlockingBirdsParams, Bird[]>({
  id: "flocking-birds",
  apiVersion: 1,
  title: "Flocking birds",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 53, effect: "regenerate", automatable: false },
    count: { type: "integer", default: 60, min: 1, max: 1000, effect: "regenerate", automatable: false },
    spread: { type: "number", default: 130, min: 0, max: 600, step: 5, effect: "uniform" },
    altitude: { type: "number", default: 320, min: 0, max: 1500, step: 5, effect: "uniform" },
    pathRadius: { type: "number", default: 260, min: 10, max: 1500, step: 10, effect: "uniform" },
    speed: { type: "number", default: 35, min: 0, max: 150, step: 1, effect: "uniform" },
    wingbeatRate: { type: "number", default: 1.4, min: 0, max: 5, step: 0.05, effect: "uniform" },
    size: { type: "number", default: 5, min: 0.5, max: 20, step: 0.5, effect: "uniform" },
    color: { type: "color", default: "#20242b", effect: "uniform" },
    cohesion: { type: "number", default: 0.7, min: 0, max: 1, step: 0.01, effect: "uniform" },
    separation: { type: "number", default: 0.55, min: 0, max: 1, step: 0.01, effect: "uniform" },
    wander: { type: "number", default: 0.45, min: 0, max: 1, step: 0.01, effect: "uniform" },
  },
  presets: [
    { id: "birds-distant", title: "Distant flock", params: { count: 40, spread: 180, altitude: 420, size: 3 } },
    { id: "birds-circling", title: "Circling birds", params: {} },
    { id: "birds-wide", title: "Wide formation", params: { count: 80, spread: 320, pathRadius: 400, speed: 45, wingbeatRate: 1 } },
  ],
  requires: [],
  generate: generateFlockingBirds,
  create(birds, ctx, initialParams) {
    let params = { ...initialParams };
    let currentContext = ctx;
    const bodyGeometry = geometry([
      0, 0, 1.2, -0.3, 0, -0.45, 0, 0, -0.9,
      0, 0, 1.2, 0, 0, -0.9, 0.3, 0, -0.45,
    ]);
    const rightGeometry = geometry([
      0.15, 0, 0.45, 2.8, 0, -0.35, 0.2, 0, -0.65,
    ]);
    const leftGeometry = geometry([
      -0.15, 0, 0.45, -0.2, 0, -0.65, -2.8, 0, -0.35,
    ]);
    const material = new THREE.MeshBasicMaterial({ color: params.color, side: THREE.DoubleSide });
    const bodies = new THREE.InstancedMesh(bodyGeometry, material, birds.length);
    const leftWings = new THREE.InstancedMesh(leftGeometry, material, birds.length);
    const rightWings = new THREE.InstancedMesh(rightGeometry, material, birds.length);
    bodies.name = "Bird bodies";
    leftWings.name = "Bird left wings";
    rightWings.name = "Bird right wings";
    bodies.frustumCulled = false;
    leftWings.frustumCulled = false;
    rightWings.frustumCulled = false;
    const root = new THREE.Group();
    root.name = "Flocking birds";
    root.add(bodies, leftWings, rightWings);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const previous = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const yaw = new THREE.Quaternion();
    const flap = new THREE.Quaternion();
    const rotation = new THREE.Quaternion();
    const pitch = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3(1, 0, 0);
    const forward = new THREE.Vector3(0, 0, 1);

    function birdPositionAt(bird: Bird, time: number, target: THREE.Vector3): void {
      const baseAngle = time * params.speed / params.pathRadius;
      const cohesionRadius = params.pathRadius
        * (1 - (1 - params.cohesion) * 0.18 * bird.z);
      const flockX = Math.cos(baseAngle) * cohesionRadius;
      const flockZ = Math.sin(baseAngle) * cohesionRadius;
      const angularTravel = time * params.speed / Math.max(params.pathRadius, 1)
        * bird.orbitRate + bird.phase;
      const spread = Math.max(params.spread, params.size);
      const separationRadius = 0.25 + params.separation * 0.75;
      const localX = bird.x * spread * separationRadius
        + Math.cos(angularTravel * 0.72 + bird.wanderPhase) * spread
          * params.wander * 0.42 * bird.orbitScale;
      const localZ = bird.z * spread * separationRadius
        + Math.sin(angularTravel * 0.59 + bird.wanderPhase) * spread
          * params.wander * 0.42 * bird.orbitScale;
      const localY = bird.y * spread * 0.24 * separationRadius
        + Math.sin(time * bird.altitudeRate * 0.55 + bird.wanderPhase)
          * spread * params.wander * 0.18;
      target.set(
        flockX + localX,
        params.altitude + localY,
        flockZ + localZ,
      );
    }

    function updateMatrices(context: Context): void {
      const t = context.time.t;
      const sampleStep = 0.08;
      for (let i = 0; i < birds.length; i += 1) {
        const bird = birds[i];
        birdPositionAt(bird, t, position);
        birdPositionAt(bird, t + sampleStep, previous);
        previous.sub(position);
        const heading = Math.atan2(previous.x, previous.z);
        yaw.setFromAxisAngle(up, heading);
        pitch.setFromAxisAngle(right, -Math.atan2(previous.y, Math.hypot(previous.x, previous.z)));
        yaw.multiply(pitch);
        scale.setScalar(params.size * bird.size);
        matrix.compose(position, yaw, scale);
        bodies.setMatrixAt(i, matrix);
        const wingAngle = Math.sin(t * params.wingbeatRate * Math.PI * 2 + bird.phase) * 0.75;
        flap.setFromAxisAngle(forward, -wingAngle);
        rotation.copy(yaw).multiply(flap);
        matrix.compose(position, rotation, scale);
        leftWings.setMatrixAt(i, matrix);
        flap.setFromAxisAngle(forward, wingAngle);
        rotation.copy(yaw).multiply(flap);
        matrix.compose(position, rotation, scale);
        rightWings.setMatrixAt(i, matrix);
      }
      bodies.instanceMatrix.needsUpdate = true;
      leftWings.instanceMatrix.needsUpdate = true;
      rightWings.instanceMatrix.needsUpdate = true;
    }

    updateMatrices(ctx);
    return {
      root,
      update(_dt, context) {
        currentContext = context;
        updateMatrices(context);
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.color !== undefined) material.color.set(changed.color);
        if (changed.spread !== undefined || changed.altitude !== undefined || changed.pathRadius !== undefined
          || changed.speed !== undefined || changed.wingbeatRate !== undefined || changed.size !== undefined
          || changed.cohesion !== undefined || changed.separation !== undefined || changed.wander !== undefined) {
          updateMatrices(currentContext);
        }
      },
      dispose() {
        bodies.dispose();
        leftWings.dispose();
        rightWings.dispose();
        bodyGeometry.dispose();
        leftGeometry.dispose();
        rightGeometry.dispose();
        material.dispose();
        root.clear();
      },
    };
  },
});
