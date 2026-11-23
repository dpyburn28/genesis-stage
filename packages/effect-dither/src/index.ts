import { defineEffect } from "@gen-stage/contract";

export interface DitherParams {
  scale: number;
  strength: number;
  keepColor: number;
}

export const dither = defineEffect<DitherParams>({
  id: "effect.dither",
  apiVersion: 1,
  title: "Dither",
  version: "0.1.0",
  role: "effect",
  schema: {
    scale: { type: "number", default: 8, min: 1, max: 32, step: 0.5, effect: "uniform" },
    strength: { type: "number", default: 1, min: 0, max: 2, step: 0.01, effect: "uniform" },
    keepColor: { type: "number", default: 0, min: 0, max: 1, step: 0.01, effect: "uniform" },
  },
  create(_ctx, params) {
    const scale = { value: params.scale };
    const strength = { value: params.strength };
    const keepColor = { value: params.keepColor };
    return {
      passes: [{
        uniforms: { scale, strength, keepColor },
        fragmentShader: `
uniform float scale;
uniform float strength;
uniform float keepColor;
float ditherHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
float ditherNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ditherHash(i), ditherHash(i + vec2(1.0, 0.0)), f.x),
    mix(ditherHash(i + vec2(0.0, 1.0)), ditherHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec4 gsEffect(vec2 uv) {
  vec4 source = texture2D(gsInput, uv);
  float noise = (ditherNoise(mod(gl_FragCoord.xy / scale, 1.0) * 100.0) - 0.5) * strength;
  float gray = dot(source.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 monochrome = vec3(step(0.5, gray + noise));
  vec3 color = step(vec3(0.5), source.rgb + noise);
  return vec4(mix(monochrome, color, keepColor), source.a);
}`,
      }],
      setParams(changed) {
        if (changed.scale !== undefined) scale.value = changed.scale;
        if (changed.strength !== undefined) strength.value = changed.strength;
        if (changed.keepColor !== undefined) keepColor.value = changed.keepColor;
      },
      dispose() {},
    };
  },
});
