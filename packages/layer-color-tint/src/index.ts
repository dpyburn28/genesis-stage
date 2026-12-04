import { defineShadingLayer, type ShadingLayerInstance } from "@gen-stage/contract";
import { Color } from "three";

export interface ColorTintParams {
  color: string;
  mix: number;
  brightness: number;
}

export const colorTintLayer = defineShadingLayer<ColorTintParams>({
  id: "layer.color-tint",
  apiVersion: 1,
  title: "Color tint",
  version: "1.0.0",
  role: "shadingLayer",
  hook: "output",
  blend: "replace",
  schema: {
    color: { type: "color", default: "#ffd2a6", effect: "uniform" },
    mix: { type: "number", default: 0.35, min: 0, max: 1, step: 0.02, effect: "uniform" },
    brightness: { type: "number", default: 1, min: 0.2, max: 2, step: 0.05, effect: "uniform" },
  },
  create(_ctx, initial): ShadingLayerInstance<ColorTintParams> {
    let params = { ...initial };
    const colorUniform = { value: new Color(params.color) };
    const mixUniform = { value: params.mix };
    const brightnessUniform = { value: params.brightness };

    return {
      shader: {
        entry: "gsColorTint",
        source: `
uniform vec3 u_tintColor;
uniform float u_tintMix;
uniform float u_tintBrightness;
vec3 gsColorTint(vec3 color, vec2 uv) {
  return mix(color, color * u_tintColor, u_tintMix) * u_tintBrightness;
}
`,
        uniforms: {
          u_tintColor: colorUniform,
          u_tintMix: mixUniform,
          u_tintBrightness: brightnessUniform,
        },
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.color !== undefined) colorUniform.value.set(params.color);
        if (changed.mix !== undefined) mixUniform.value = params.mix;
        if (changed.brightness !== undefined) brightnessUniform.value = params.brightness;
      },
      dispose() {},
    };
  },
});
