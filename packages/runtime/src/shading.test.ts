import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { defineShadingLayer, layerHookTokens } from "@gen-stage/contract";
import { snowLayer } from "@gen-stage/layer-snow";
import { emissivePulseLayer } from "@gen-stage/layer-emissive-pulse";
import { colorTintLayer } from "@gen-stage/layer-color-tint";
import { attachShadingLayers } from "./shading";

describe("shading layer hooks", () => {
  it("injects normal, emissive, and output hooks with blend modes on ShaderMaterial", () => {
    const material = new THREE.ShaderMaterial({
      vertexShader: `void main() { vec4 worldPosition = vec4(position, 1.0); /* ${layerHookTokens.vertex} */ gl_Position = projectionMatrix * viewMatrix * worldPosition; }`,
      fragmentShader: `void main() { vec3 baseColor = vec3(1.0); vec3 normal = vec3(0.0, 1.0, 0.0); vec3 emissive = vec3(0.0); /* ${layerHookTokens.baseColor} */ /* ${layerHookTokens.normal} */ /* ${layerHookTokens.emissive} */ gl_FragColor = vec4(baseColor + emissive, 1.0); /* ${layerHookTokens.output} */ }`,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);

    const normalLayer = defineShadingLayer({
      id: "layer.normal-test",
      apiVersion: 1,
      title: "Normal",
      version: "1.0.0",
      role: "shadingLayer",
      hook: "normal",
      blend: "add",
      schema: {},
      create: () => ({
        shader: { entry: "nrmFn", source: "vec3 nrmFn(vec3 n, vec2 uv) { return vec3(0.1, 0.0, 0.0); }" },
        setParams() {},
        dispose() {},
      }),
    });

    const emissiveLayer = defineShadingLayer({
      id: "layer.emissive-test",
      apiVersion: 1,
      title: "Emissive",
      version: "1.0.0",
      role: "shadingLayer",
      hook: "emissive",
      blend: "mix",
      schema: {},
      create: () => ({
        shader: { entry: "emFn", source: "vec3 emFn(vec3 e, vec2 uv) { return vec3(1.0, 0.5, 0.0); }" },
        setParams() {},
        dispose() {},
      }),
    });

    const outputLayer = defineShadingLayer({
      id: "layer.output-test",
      apiVersion: 1,
      title: "Output",
      version: "1.0.0",
      role: "shadingLayer",
      hook: "output",
      blend: "multiply",
      schema: {},
      create: () => ({
        shader: { entry: "outFn", source: "vec3 outFn(vec3 c, vec2 uv) { return vec3(0.8); }" },
        setParams() {},
        dispose() {},
      }),
    });

    const ctx = {} as never;
    attachShadingLayers(mesh, [
      { definition: normalLayer, instance: normalLayer.create(ctx, {}) },
      { definition: emissiveLayer, instance: emissiveLayer.create(ctx, {}) },
      { definition: outputLayer, instance: outputLayer.create(ctx, {}) },
    ]);

    expect(material.fragmentShader).toContain("normal += nrmFn(normal, vUv);");
    expect(material.fragmentShader).toContain("normal = normalize(normal);");
    expect(material.fragmentShader).toContain("emissive = mix(emissive, emFn(emissive, vUv), 0.5);");
    expect(material.fragmentShader).toContain("gl_FragColor.rgb *= outFn(gl_FragColor.rgb, vUv);");
  });

  it("injects normal, emissive, and output hooks into MeshStandardMaterial onBeforeCompile", () => {
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);

    const emissiveLayer = defineShadingLayer({
      id: "layer.std-emissive",
      apiVersion: 1,
      title: "Emissive",
      version: "1.0.0",
      role: "shadingLayer",
      hook: "emissive",
      blend: "add",
      schema: {},
      create: () => ({
        shader: { entry: "stdEmFn", source: "vec3 stdEmFn(vec3 e, vec2 uv) { return vec3(0.2); }" },
        setParams() {},
        dispose() {},
      }),
    });

    attachShadingLayers(mesh, [
      { definition: emissiveLayer, instance: emissiveLayer.create({} as never, {}) },
    ]);

    const mockShader = {
      vertexShader: "#include <project_vertex>",
      fragmentShader: "#include <emissivemap_fragment>\n#include <dithering_fragment>",
      uniforms: {},
    };
    material.onBeforeCompile(mockShader as never, {} as never);
    expect(mockShader.fragmentShader).toContain("totalEmissiveRadiance += stdEmFn(totalEmissiveRadiance, vUv);");
    expect(material.customProgramCacheKey()).toContain("layer.std-emissive@1.0.0:emissive:add");
  });

  it("attaches snowLayer, emissivePulseLayer, and colorTintLayer and animates emissive pulse", () => {
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    const ctx = { time: { t: 0, dt: 0 } } as never;

    const snow = snowLayer.create(ctx, { color: "#ffffff", amount: 0.5, uvBias: 0.2 });
    const pulse = emissivePulseLayer.create(ctx, { color: "#38bdf8", intensity: 2, speed: 1, phase: 0 });
    const tint = colorTintLayer.create(ctx, { color: "#ffd2a6", mix: 0.4, brightness: 1.1 });

    attachShadingLayers(mesh, [
      { definition: snowLayer, instance: snow },
      { definition: emissivePulseLayer, instance: pulse },
      { definition: colorTintLayer, instance: tint },
    ]);

    const mockShader = {
      vertexShader: "#include <project_vertex>",
      fragmentShader: "#include <color_fragment>\n#include <emissivemap_fragment>\n#include <dithering_fragment>",
      uniforms: {} as Record<string, { value: unknown }>,
    };
    material.onBeforeCompile(mockShader as never, {} as never);
    expect(mockShader.fragmentShader).toContain("#ifdef USE_UV");
    expect(mockShader.fragmentShader).toContain("gsSnowLayer(diffuseColor.rgb, vec2(0.0))");
    expect(mockShader.fragmentShader).toContain("gsEmissivePulse(totalEmissiveRadiance, vUv)");
    expect(mockShader.fragmentShader).toContain("gsColorTint(gl_FragColor.rgb, vUv)");

    pulse.update?.(0.25, { time: { t: 0.25, dt: 0.25 } } as never);
    expect(mockShader.uniforms.u_emissivePulseLevel.value).toBeCloseTo(2);
  });

  it("supports MeshPhongMaterial and MeshBasicMaterial emissive layers", () => {
    const phong = new THREE.MeshPhongMaterial();
    const basic = new THREE.MeshBasicMaterial();
    const ctx = { time: { t: 0, dt: 0 } } as never;

    attachShadingLayers(new THREE.Mesh(new THREE.BoxGeometry(), phong), [
      { definition: snowLayer, instance: snowLayer.create(ctx, { color: "#ffffff", amount: 0.5, uvBias: 0 }) },
    ]);
    const phongShader = {
      vertexShader: "#include <project_vertex>",
      fragmentShader: "#include <color_fragment>",
      uniforms: {} as Record<string, { value: unknown }>,
    };
    phong.onBeforeCompile(phongShader as never, {} as never);
    expect(phongShader.fragmentShader).toContain("gsSnowLayer");

    attachShadingLayers(new THREE.Mesh(new THREE.BoxGeometry(), basic), [
      { definition: emissivePulseLayer, instance: emissivePulseLayer.create(ctx, { color: "#38bdf8", intensity: 1, speed: 1, phase: 0 }) },
    ]);
    const basicShader = {
      vertexShader: "#include <project_vertex>",
      fragmentShader: "#include <dithering_fragment>",
      uniforms: {} as Record<string, { value: unknown }>,
    };
    basic.onBeforeCompile(basicShader as never, {} as never);
    expect(basicShader.fragmentShader).toContain("gl_FragColor.rgb += gsEmissivePulse(gl_FragColor.rgb,");
  });
});
