import { defineShadingLayer, type ShadingLayerInstance } from "@gen-stage/contract";
import { Color } from "three";

export interface SnowLayerParams {
  color: string;
  amount: number;
  uvBias: number;
}

export const snowLayer = defineShadingLayer<SnowLayerParams>({
  id: "layer.snow",
  apiVersion: 1,
  title: "Snow coat",
  version: "1.0.0",
  role: "shadingLayer",
  hook: "baseColor",
  blend: "replace",
  schema: {
    color: { type: "color", default: "#f1f5f9", effect: "uniform" },
    amount: { type: "number", default: 0.6, min: 0, max: 1, step: 0.02, effect: "uniform" },
    uvBias: { type: "number", label: "UV height bias", default: 0.35, min: 0, max: 1, step: 0.02, effect: "uniform" },
  },
  presets: [
    { id: "light-frost", title: "Light frost", params: { color: "#e2e8f0", amount: 0.3, uvBias: 0.5 } },
    { id: "heavy-snow", title: "Heavy snow", params: { color: "#f8fafc", amount: 0.85, uvBias: 0.25 } },
  ],
  create(_ctx, initial): ShadingLayerInstance<SnowLayerParams> {
    let params = { ...initial };
    const colorUniform = { value: new Color(params.color) };
    const amountUniform = { value: params.amount };
    const uvBiasUniform = { value: params.uvBias };

    return {
      shader: {
        entry: "gsSnowLayer",
        source: `
uniform vec3 u_snowColor;
uniform float u_snowAmount;
uniform float u_snowUvBias;
vec3 gsSnowLayer(vec3 baseColor, vec2 uv) {
  float factor = clamp(u_snowAmount * mix(1.0, clamp(uv.y, 0.0, 1.0), u_snowUvBias), 0.0, 1.0);
  return mix(baseColor, u_snowColor, factor);
}
`,
        uniforms: {
          u_snowColor: colorUniform,
          u_snowAmount: amountUniform,
          u_snowUvBias: uvBiasUniform,
        },
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.color !== undefined) colorUniform.value.set(params.color);
        if (changed.amount !== undefined) amountUniform.value = params.amount;
        if (changed.uvBias !== undefined) uvBiasUniform.value = params.uvBias;
      },
      dispose() {},
    };
  },
});
