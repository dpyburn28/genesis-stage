import { defineRig } from "@gen-stage/contract";
import { AmbientLight, Group, HemisphereLight } from "three";

export interface AmbientHemiRigParams {
  skyColor: string;
  groundColor: string;
  hemiIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
}

function validate(params: AmbientHemiRigParams): void {
  if (
    typeof params.hemiIntensity !== "number" || !Number.isFinite(params.hemiIntensity) || params.hemiIntensity < 0
    || typeof params.ambientIntensity !== "number" || !Number.isFinite(params.ambientIntensity) || params.ambientIntensity < 0
  ) {
    throw new Error("Ambient/hemisphere rig intensities must be finite non-negative numbers");
  }
}

export const ambientHemiRig = defineRig<AmbientHemiRigParams>({
  id: "rig.ambient-hemi",
  apiVersion: 1,
  title: "Ambient & hemisphere lighting",
  version: "1.0.0",
  role: "rig",
  rigKind: "lighting",
  schema: {
    skyColor: { type: "color", default: "#93c5fd", effect: "uniform" },
    groundColor: { type: "color", default: "#334155", effect: "uniform" },
    hemiIntensity: { type: "number", default: 0.7, min: 0, max: 5, step: 0.05, effect: "uniform" },
    ambientColor: { type: "color", default: "#ffffff", effect: "uniform" },
    ambientIntensity: { type: "number", default: 0.25, min: 0, max: 5, step: 0.05, effect: "uniform" },
  },
  create(_ctx, initial) {
    let params = { ...initial };
    validate(params);

    const root = new Group();
    root.name = "AmbientHemiLightingRig";

    const hemi = new HemisphereLight(params.skyColor, params.groundColor, params.hemiIntensity);
    const ambient = new AmbientLight(params.ambientColor, params.ambientIntensity);
    root.add(hemi, ambient);

    const apply = () => {
      hemi.color.set(params.skyColor);
      hemi.groundColor.set(params.groundColor);
      hemi.intensity = params.hemiIntensity;
      ambient.color.set(params.ambientColor);
      ambient.intensity = params.ambientIntensity;
    };

    return {
      root,
      setParams(changed) {
        const next = { ...params, ...changed };
        validate(next);
        params = next;
        apply();
      },
      dispose() {
        hemi.dispose();
        ambient.dispose();
      },
    };
  },
});
