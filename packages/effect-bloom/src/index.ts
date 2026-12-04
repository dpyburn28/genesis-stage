import { defineEffect, type EffectInstance } from "@gen-stage/contract";

export interface BloomParams {
  threshold: number;
  intensity: number;
  radius: number;
}

export type Rgb = [number, number, number];

const ranges: Record<keyof BloomParams, [number, number]> = {
  threshold: [0, 2],
  intensity: [0, 3],
  radius: [0, 10],
};

function validate(params: BloomParams): void {
  for (const key of Object.keys(ranges) as Array<keyof BloomParams>) {
    const value = params[key];
    if (!Number.isFinite(value)) {
      throw new Error(`Bloom "${key}" must be a finite number`);
    }
    const [min, max] = ranges[key];
    if (value < min || value > max) {
      throw new Error(`Bloom "${key}" must be between ${min} and ${max}`);
    }
  }
}

function luma(rgb: readonly [number, number, number]): number {
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}

/**
 * CPU mirror of the soft highlight extraction used before blurring.
 * Pixels at or below `threshold` contribute nothing to the bloom.
 */
export function bloomContribution(
  rgb: readonly [number, number, number],
  threshold: number,
): Rgb {
  const excess = Math.max(luma(rgb) - threshold, 0);
  return [rgb[0] * excess, rgb[1] * excess, rgb[2] * excess];
}

export const bloom = defineEffect<BloomParams>({
  id: "effect.bloom",
  apiVersion: 1,
  title: "Bloom",
  version: "0.1.0",
  role: "effect",
  deterministic: true,
  schema: {
    threshold: { type: "number", default: 0.7, min: 0, max: 2, step: 0.02, effect: "uniform" },
    intensity: { type: "number", default: 0.6, min: 0, max: 3, step: 0.05, effect: "uniform" },
    radius: { type: "number", default: 2.5, min: 0, max: 10, step: 0.1, effect: "uniform" },
  },
  presets: [
    { id: "bloom-subtle", title: "Subtle", params: { threshold: 0.8, intensity: 0.35, radius: 1.8 } },
    { id: "bloom-dreamy", title: "Dreamy", params: { threshold: 0.55, intensity: 0.9, radius: 4 } },
    { id: "bloom-neon", title: "Neon", params: { threshold: 0.4, intensity: 1.4, radius: 5.5 } },
  ],
  create(_ctx, initial): EffectInstance<BloomParams> {
    validate(initial);
    let params = { ...initial };
    const threshold = { value: params.threshold };
    const intensity = { value: params.intensity };
    const radius = { value: params.radius };

    return {
      passes: [
        {
          uniforms: { threshold, radius },
          fragmentShader: `
uniform float threshold;
uniform float radius;

float bloomLuma(vec3 color) {
  return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

vec4 gsEffect(vec2 uv) {
  vec2 texel = 1.0 / gsResolution;
  float spread = radius * texel.x;
  vec3 highlights = vec3(0.0);
  float totalWeight = 0.0;
  for (int i = -4; i <= 4; i += 1) {
    float offset = float(i);
    float weight = exp(-offset * offset * 0.18);
    vec3 sampleColor = texture2D(gsInput, uv + vec2(offset * spread, 0.0)).rgb;
    float excess = max(bloomLuma(sampleColor) - threshold, 0.0);
    highlights += sampleColor * excess * weight;
    totalWeight += weight;
  }
  return vec4(highlights / max(totalWeight, 0.0001), 1.0);
}`,
        },
        {
          uniforms: { intensity, radius },
          fragmentShader: `
uniform float intensity;
uniform float radius;

vec4 gsEffect(vec2 uv) {
  vec2 texel = 1.0 / gsResolution;
  float spread = radius * texel.y;
  vec3 bloomColor = vec3(0.0);
  float totalWeight = 0.0;
  for (int i = -4; i <= 4; i += 1) {
    float offset = float(i);
    float weight = exp(-offset * offset * 0.18);
    bloomColor += texture2D(gsInput, uv + vec2(0.0, offset * spread)).rgb * weight;
    totalWeight += weight;
  }
  vec4 original = texture2D(gsOriginal, uv);
  return vec4(original.rgb + bloomColor / max(totalWeight, 0.0001) * intensity, original.a);
}`,
        },
      ],
      setParams(changed) {
        const next = { ...params, ...changed };
        validate(next);
        params = next;
        if (changed.threshold !== undefined) threshold.value = params.threshold;
        if (changed.intensity !== undefined) intensity.value = params.intensity;
        if (changed.radius !== undefined) radius.value = params.radius;
      },
      dispose() {},
    };
  },
});
