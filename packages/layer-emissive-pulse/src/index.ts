import { defineShadingLayer, type ShadingLayerInstance } from "@gen-stage/contract";
import { Color } from "three";

export interface EmissivePulseParams {
  color: string;
  intensity: number;
  speed: number;
  phase: number;
}

export const emissivePulseLayer = defineShadingLayer<EmissivePulseParams>({
  id: "layer.emissive-pulse",
  apiVersion: 1,
  title: "Emissive pulse",
  version: "1.0.0",
  role: "shadingLayer",
  hook: "emissive",
  blend: "add",
  schema: {
    color: { type: "color", default: "#38bdf8", effect: "uniform" },
    intensity: { type: "number", default: 0.6, min: 0, max: 5, step: 0.05, effect: "uniform" },
    speed: { type: "number", default: 1, min: 0, max: 10, step: 0.1, unit: "Hz", effect: "uniform" },
    phase: { type: "number", default: 0, min: -1, max: 1, step: 0.05, unit: "cycles", effect: "uniform" },
  },
  create(ctx, initial): ShadingLayerInstance<EmissivePulseParams> {
    let params = { ...initial };
    const colorUniform = { value: new Color(params.color) };
    const levelUniform = { value: params.intensity * ((Math.sin(2 * Math.PI * (params.speed * ctx.time.t + params.phase)) + 1) / 2) };

    return {
      shader: {
        entry: "gsEmissivePulse",
        source: `
uniform vec3 u_emissivePulseColor;
uniform float u_emissivePulseLevel;
vec3 gsEmissivePulse(vec3 emissive, vec2 uv) {
  return u_emissivePulseColor * u_emissivePulseLevel;
}
`,
        uniforms: {
          u_emissivePulseColor: colorUniform,
          u_emissivePulseLevel: levelUniform,
        },
      },
      update(_dt, context) {
        const wave = (Math.sin(2 * Math.PI * (params.speed * context.time.t + params.phase)) + 1) / 2;
        levelUniform.value = params.intensity * wave;
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.color !== undefined) colorUniform.value.set(params.color);
      },
      dispose() {},
    };
  },
});
