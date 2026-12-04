import { defineEffect, type EffectInstance } from "@gen-stage/contract";

export interface ColorGradeParams {
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  vignette: number;
}

export type Rgb = [number, number, number];

const ranges: Record<keyof ColorGradeParams, [number, number]> = {
  exposure: [-3, 3],
  contrast: [0, 2],
  saturation: [0, 2],
  temperature: [-1, 1],
  vignette: [0, 1],
};

function validate(params: ColorGradeParams): void {
  for (const key of Object.keys(ranges) as Array<keyof ColorGradeParams>) {
    const value = params[key];
    if (!Number.isFinite(value)) {
      throw new Error(`Color grade "${key}" must be a finite number`);
    }
    const [min, max] = ranges[key];
    if (value < min || value > max) {
      throw new Error(`Color grade "${key}" must be between ${min} and ${max}`);
    }
  }
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * CPU mirror of the shader math so grading can be verified deterministically.
 * `uv` and the returned color channels are in the 0..1 range.
 */
export function evaluateColorGrade(
  rgb: readonly [number, number, number],
  uv: readonly [number, number],
  params: ColorGradeParams,
): Rgb {
  const exposure = Math.pow(2, params.exposure);
  let r = rgb[0] * exposure;
  let g = rgb[1] * exposure;
  let b = rgb[2] * exposure;

  r *= 1 + params.temperature * 0.15;
  g *= 1 + params.temperature * 0.03;
  b *= 1 - params.temperature * 0.15;

  r = (r - 0.5) * params.contrast + 0.5;
  g = (g - 0.5) * params.contrast + 0.5;
  b = (b - 0.5) * params.contrast + 0.5;

  const luma = r * 0.2126 + g * 0.7152 + b * 0.0722;
  r = luma + (r - luma) * params.saturation;
  g = luma + (g - luma) * params.saturation;
  b = luma + (b - luma) * params.saturation;

  const distanceFromCenter = Math.hypot(uv[0] - 0.5, uv[1] - 0.5) * Math.SQRT2;
  const falloff = smoothstep(0.35, 1, distanceFromCenter);
  const factor = 1 - params.vignette * falloff;

  return [Math.max(r * factor, 0), Math.max(g * factor, 0), Math.max(b * factor, 0)];
}

export const colorGrade = defineEffect<ColorGradeParams>({
  id: "effect.color-grade",
  apiVersion: 1,
  title: "Color grade",
  version: "0.1.0",
  role: "effect",
  deterministic: true,
  schema: {
    exposure: { type: "number", default: 0, min: -3, max: 3, step: 0.05, unit: "stops", effect: "uniform" },
    contrast: { type: "number", default: 1, min: 0, max: 2, step: 0.02, effect: "uniform" },
    saturation: { type: "number", default: 1, min: 0, max: 2, step: 0.02, effect: "uniform" },
    temperature: { type: "number", default: 0, min: -1, max: 1, step: 0.02, effect: "uniform" },
    vignette: { type: "number", default: 0.2, min: 0, max: 1, step: 0.02, effect: "uniform" },
  },
  presets: [
    {
      id: "grade-neutral",
      title: "Neutral",
      params: { exposure: 0, contrast: 1, saturation: 1, temperature: 0, vignette: 0 },
    },
    {
      id: "grade-warm-cinema",
      title: "Warm cinema",
      params: { exposure: 0.1, contrast: 1.15, saturation: 1.1, temperature: 0.25, vignette: 0.35 },
    },
    {
      id: "grade-cool-noir",
      title: "Cool noir",
      params: { exposure: -0.15, contrast: 1.35, saturation: 0.25, temperature: -0.3, vignette: 0.5 },
    },
  ],
  create(_ctx, initial): EffectInstance<ColorGradeParams> {
    validate(initial);
    let params = { ...initial };
    const exposure = { value: params.exposure };
    const contrast = { value: params.contrast };
    const saturation = { value: params.saturation };
    const temperature = { value: params.temperature };
    const vignette = { value: params.vignette };

    return {
      passes: [{
        uniforms: { exposure, contrast, saturation, temperature, vignette },
        fragmentShader: `
uniform float exposure;
uniform float contrast;
uniform float saturation;
uniform float temperature;
uniform float vignette;

vec4 gsEffect(vec2 uv) {
  vec4 source = texture2D(gsInput, uv);
  vec3 color = source.rgb * exp2(exposure);
  color *= vec3(
    1.0 + temperature * 0.15,
    1.0 + temperature * 0.03,
    1.0 - temperature * 0.15
  );
  color = (color - 0.5) * contrast + 0.5;
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, saturation);
  float distanceFromCenter = length(uv - 0.5) * 1.41421356237;
  float falloff = smoothstep(0.35, 1.0, distanceFromCenter);
  color *= 1.0 - vignette * falloff;
  return vec4(max(color, vec3(0.0)), source.a);
}`,
      }],
      setParams(changed) {
        const next = { ...params, ...changed };
        validate(next);
        params = next;
        if (changed.exposure !== undefined) exposure.value = params.exposure;
        if (changed.contrast !== undefined) contrast.value = params.contrast;
        if (changed.saturation !== undefined) saturation.value = params.saturation;
        if (changed.temperature !== undefined) temperature.value = params.temperature;
        if (changed.vignette !== undefined) vignette.value = params.vignette;
      },
      dispose() {},
    };
  },
});
