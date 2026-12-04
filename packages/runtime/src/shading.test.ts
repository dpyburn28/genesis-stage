import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { defineShadingLayer, layerHookTokens } from "@gen-stage/contract";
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
});
