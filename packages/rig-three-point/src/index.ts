import { defineRig } from "@gen-stage/contract";
import { DirectionalLight, Group, MathUtils, Object3D } from "three";

export interface ThreePointRigParams {
  keyColor: string;
  keyIntensity: number;
  keyAzimuth: number;
  keyElevation: number;
  castShadow: boolean;
  fillColor: string;
  fillIntensity: number;
  fillAzimuth: number;
  fillElevation: number;
  rimColor: string;
  rimIntensity: number;
  rimAzimuth: number;
  rimElevation: number;
  distance: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

function validate(params: ThreePointRigParams): void {
  const nums = [
    params.keyIntensity, params.keyAzimuth, params.keyElevation,
    params.fillIntensity, params.fillAzimuth, params.fillElevation,
    params.rimIntensity, params.rimAzimuth, params.rimElevation,
    params.distance, params.targetX, params.targetY, params.targetZ,
  ];
  if (!nums.every((v) => typeof v === "number" && Number.isFinite(v)) || params.distance <= 0) {
    throw new Error("Three-point rig numeric parameters must be finite and distance must be positive");
  }
  if (params.keyIntensity < 0 || params.fillIntensity < 0 || params.rimIntensity < 0) {
    throw new Error("Three-point rig light intensities must be non-negative");
  }
}

function placeLight(
  light: DirectionalLight,
  target: Object3D,
  targetPos: [number, number, number],
  azimuthDeg: number,
  elevationDeg: number,
  distance: number,
): void {
  const az = MathUtils.degToRad(azimuthDeg);
  const el = MathUtils.degToRad(elevationDeg);
  const cosEl = Math.cos(el);
  target.position.set(targetPos[0], targetPos[1], targetPos[2]);
  target.updateMatrixWorld();
  light.position.set(
    targetPos[0] + distance * cosEl * Math.sin(az),
    targetPos[1] + distance * Math.sin(el),
    targetPos[2] + distance * cosEl * Math.cos(az),
  );
  light.updateMatrixWorld();
}

export const threePointRig = defineRig<ThreePointRigParams>({
  id: "rig.three-point",
  apiVersion: 1,
  title: "Three-point lighting",
  version: "1.0.0",
  role: "rig",
  rigKind: "lighting",
  schema: {
    keyColor: { type: "color", default: "#fff3d6", effect: "uniform" },
    keyIntensity: { type: "number", default: 2.2, min: 0, max: 10, step: 0.1, effect: "uniform" },
    keyAzimuth: { type: "number", default: 45, min: -180, max: 180, step: 1, unit: "°", effect: "uniform" },
    keyElevation: { type: "number", default: 42, min: -89, max: 89, step: 1, unit: "°", effect: "uniform" },
    castShadow: { type: "boolean", default: true, effect: "uniform" },
    fillColor: { type: "color", default: "#c7d8ff", effect: "uniform" },
    fillIntensity: { type: "number", default: 0.7, min: 0, max: 10, step: 0.1, effect: "uniform" },
    fillAzimuth: { type: "number", default: -55, min: -180, max: 180, step: 1, unit: "°", effect: "uniform" },
    fillElevation: { type: "number", default: 22, min: -89, max: 89, step: 1, unit: "°", effect: "uniform" },
    rimColor: { type: "color", default: "#dbeafe", effect: "uniform" },
    rimIntensity: { type: "number", default: 1.4, min: 0, max: 10, step: 0.1, effect: "uniform" },
    rimAzimuth: { type: "number", default: 155, min: -180, max: 180, step: 1, unit: "°", effect: "uniform" },
    rimElevation: { type: "number", default: 28, min: -89, max: 89, step: 1, unit: "°", effect: "uniform" },
    distance: { type: "number", default: 600, min: 10, max: 10000, step: 10, effect: "uniform" },
    targetX: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
    targetY: { type: "number", default: 100, min: -10000, max: 10000, effect: "uniform" },
    targetZ: { type: "number", default: 0, min: -10000, max: 10000, effect: "uniform" },
  },
  create(_ctx, initial) {
    let params = { ...initial };
    validate(params);

    const root = new Group();
    root.name = "ThreePointLightingRig";

    const keyLight = new DirectionalLight(params.keyColor, params.keyIntensity);
    const fillLight = new DirectionalLight(params.fillColor, params.fillIntensity);
    const rimLight = new DirectionalLight(params.rimColor, params.rimIntensity);

    root.add(keyLight, keyLight.target, fillLight, fillLight.target, rimLight, rimLight.target);

    const apply = () => {
      const targetPos: [number, number, number] = [params.targetX, params.targetY, params.targetZ];
      keyLight.color.set(params.keyColor);
      keyLight.intensity = params.keyIntensity;
      keyLight.castShadow = params.castShadow;
      placeLight(keyLight, keyLight.target, targetPos, params.keyAzimuth, params.keyElevation, params.distance);

      fillLight.color.set(params.fillColor);
      fillLight.intensity = params.fillIntensity;
      placeLight(fillLight, fillLight.target, targetPos, params.fillAzimuth, params.fillElevation, params.distance);

      rimLight.color.set(params.rimColor);
      rimLight.intensity = params.rimIntensity;
      placeLight(rimLight, rimLight.target, targetPos, params.rimAzimuth, params.rimElevation, params.distance);
    };

    apply();

    return {
      root,
      setParams(changed) {
        const next = { ...params, ...changed };
        validate(next);
        params = next;
        apply();
      },
      dispose() {
        keyLight.dispose();
        fillLight.dispose();
        rimLight.dispose();
      },
    };
  },
});
