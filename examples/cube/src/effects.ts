import { defineEffect } from "@gen-stage/contract";

export const colorGain = defineEffect<{ gain: number }>({
  id: "effect.color-gain",
  apiVersion: 1,
  title: "Color gain",
  version: "0.1.0",
  role: "effect",
  schema: { gain: { type: "number", default: 1.2, min: 0, max: 2, step: 0.05, effect: "uniform" } },
  create(_ctx, params) {
    const gain = { value: params.gain };
    return {
      passes: [{
        uniforms: { gain },
        fragmentShader: "uniform float gain; vec4 gsEffect(vec2 uv) { vec4 color = texture2D(gsInput, uv); return vec4(color.rgb * gain, color.a); }",
      }],
      setParams(changed) { if (changed.gain !== undefined) gain.value = changed.gain; },
      dispose() {},
    };
  },
});

export const feedbackTrail = defineEffect<{ retention: number }>({
  id: "effect.feedback-trail",
  apiVersion: 1,
  title: "Feedback trail",
  version: "0.1.0",
  role: "effect",
  deterministic: false,
  schema: { retention: { type: "number", default: 0.8, min: 0, max: 0.99, step: 0.01, effect: "uniform" } },
  create(_ctx, params) {
    const retention = { value: params.retention };
    return {
      passes: [{
        feedback: true,
        uniforms: { retention },
        fragmentShader: "uniform float retention; vec4 gsEffect(vec2 uv) { return mix(texture2D(gsInput, uv), texture2D(gsHistory, uv), retention); }",
      }],
      setParams(changed) { if (changed.retention !== undefined) retention.value = changed.retention; },
      dispose() {},
    };
  },
});
