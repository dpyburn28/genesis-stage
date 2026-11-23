import { defineEffect } from "@gen-stage/contract";

export interface DatamoshParams {
  thresholdMax: number;
  thresholdRamp: number;
  spawnRate: number;
  spawnScale: number;
  spawnSpeed: number;
  spawnSeed: number;
  deltaScale: number;
}

export const datamosh = defineEffect<DatamoshParams>({
  id: "effect.datamosh",
  apiVersion: 1,
  title: "Datamosh (live only)",
  version: "0.1.0",
  role: "effect",
  deterministic: false,
  schema: {
    thresholdMax: { type: "number", default: 0.15, min: 0, max: 1, step: 0.01, effect: "uniform" },
    thresholdRamp: { type: "number", default: 0.5, min: 0, max: 5, step: 0.01, effect: "uniform" },
    spawnRate: { type: "number", default: 0.98, min: 0, max: 1, step: 0.001, effect: "uniform" },
    spawnScale: { type: "number", default: 8, min: 1, max: 1000, step: 0.5, effect: "uniform" },
    spawnSpeed: { type: "number", default: 1, min: 0.1, max: 10, step: 0.1, effect: "uniform" },
    spawnSeed: { type: "number", default: 42, min: 0, max: 100, step: 0.1, effect: "uniform" },
    deltaScale: { type: "number", default: 1, min: 0, max: 1, step: 0.001, effect: "uniform" },
  },
  create(_ctx, params) {
    const uniforms = {
      thresholdMax: { value: params.thresholdMax },
      thresholdRamp: { value: params.thresholdRamp },
      spawnRate: { value: params.spawnRate },
      spawnScale: { value: params.spawnScale },
      spawnSpeed: { value: params.spawnSpeed },
      spawnSeed: { value: params.spawnSeed },
      deltaScale: { value: params.deltaScale },
    };
    return {
      passes: [{
        feedback: true,
        uniforms,
        fragmentShader: `
uniform float thresholdMax;
uniform float thresholdRamp;
uniform float spawnRate;
uniform float spawnScale;
uniform float spawnSpeed;
uniform float spawnSeed;
uniform float deltaScale;
float moshHash1(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float moshHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec4 gsEffect(vec2 uv) {
  vec4 current = texture2D(gsInput, uv);
  vec4 previous = texture2D(gsHistory, uv);
  vec3 weights = vec3(0.299, 0.587, 0.114);
  float delta = abs(dot(current.rgb, weights) - dot(previous.rgb, weights)) * deltaScale;
  float threshold = thresholdMax * (1.0 - exp(-thresholdRamp * gsTime));
  float index = floor(gsTime * spawnSpeed);
  bool spawn = moshHash2(floor(uv * moshHash1(index + spawnSeed) * spawnScale) + index) > spawnRate;
  return spawn || delta >= threshold ? current : previous;
}`,
      }],
      setParams(changed) {
        for (const key of Object.keys(uniforms) as Array<keyof DatamoshParams>) {
          const value = changed[key];
          if (value !== undefined) uniforms[key].value = value;
        }
      },
      dispose() {},
    };
  },
});
