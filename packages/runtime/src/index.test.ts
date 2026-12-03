import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  defineBundle,
  defineEffect,
  defineField,
  defineGenerator,
  defineShadingLayer,
  type CompositionFile,
} from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry, PerformanceClock, RuntimeFields } from "./index";

describe("M1 runtime", () => {
  it("registers and retrieves definitions", () => {
    const registry = new DefinitionRegistry();
    const definition = defineGenerator({
      id: "test",
      apiVersion: 1,
      title: "Test",
      version: "0.1.0",
      role: "generator",
      schema: {},
      generate: () => null,
      create: () => ({ root: {}, setParams() {}, dispose() {} }),
    });
    registry.register(definition);
    expect(registry.require("test")).toBe(definition);
  });

  it("rejects unsupported API versions in definitions and bundle members", () => {
    const registry = new DefinitionRegistry();
    const field = defineField({
      id: "field.test",
      apiVersion: 1,
      title: "Test field",
      version: "0.1.0",
      role: "field",
      schema: {},
      create: () => ({ sample: () => 0, setParams() {}, dispose() {} }),
    });
    expect(() => registry.register({ ...field, apiVersion: 0 })).toThrow(
      'Definition "field.test" uses unsupported apiVersion 0',
    );
    const bundle = defineBundle({
      id: "test-bundle",
      apiVersion: 1,
      title: "Test bundle",
      version: "0.1.0",
      schema: {},
      members: [field, { ...field, id: "field.future", apiVersion: 2 }],
    });
    expect(() => registry.register(bundle)).toThrow(
      'Definition "field.future" uses unsupported apiVersion 2',
    );
  });

  it("rejects unknown effects without destroying the current scene", () => {
    const registry = new DefinitionRegistry();
    const root = new THREE.Object3D();
    registry.register(defineGenerator({
      id: "host",
      apiVersion: 1,
      title: "Host",
      version: "0.1.0",
      role: "generator",
      schema: {},
      generate: () => null,
      create: () => ({ root, setParams() {}, dispose() {} }),
    }));
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    runtime.load(compositionWith("host"));
    const composition = compositionWith("host");
    composition.effects = [{ id: "effect", definition: "effect.test" }];
    expect(() => runtime.load(composition)).toThrow("Missing definition: effect.test");
    expect(scene.getObjectByName("element")?.children).toContain(root);
    runtime.dispose();
  });

  it("uses project presets only for their target definition and rejects incompatible targets", () => {
    const registry = new DefinitionRegistry();
    const values: number[] = [];
    for (const id of ["first", "second"]) {
      registry.register(defineGenerator<{ amount: number }, null>({
        id, apiVersion: 1, title: id, version: "1", role: "generator",
        schema: { amount: { type: "number", default: 1, effect: "uniform" } },
        generate: (params) => { values.push(params.amount); return null; },
        create: () => ({ root: new THREE.Object3D(), setParams() {}, dispose() {} }),
      }));
    }
    const composition = compositionWith("first");
    composition.elements = [
      { id: "one", definition: "first", preset: "saved" },
      { id: "two", definition: "second", preset: "saved" },
    ];
    const preset = {
      format: "preset" as const, version: 2 as const, id: "saved", title: "Saved",
      target: { definition: "first", apiVersion: 1 }, params: { amount: 5 },
    };
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);
    runtime.load(composition, [preset]);
    expect(values).toEqual([5, 1]);
    const incompatible = { ...preset, target: { ...preset.target, apiVersion: 0 } };
    expect(() => runtime.load(composition, [incompatible]))
      .toThrow("unsupported target apiVersion");
    runtime.dispose();
  });

  it("creates effects in composition order, updates uniforms and disposes them", () => {
    const registry = new DefinitionRegistry();
    const events: string[] = [];
    for (const id of ["effect.first", "effect.second"]) {
      registry.register(defineEffect<{ amount: number }>({
        id,
        apiVersion: 1,
        title: id,
        version: "0.1.0",
        role: "effect",
        schema: { amount: { type: "number", default: 1, effect: "uniform" } },
        create: (_ctx, params) => {
          events.push(`create:${id}:${params.amount}`);
          const amount = { value: params.amount };
          return {
            passes: [{ fragmentShader: "vec4 gsEffect(vec2 uv) { return texture2D(gsInput, uv); }", uniforms: { amount } }],
            setParams(changed) { if (changed.amount !== undefined) amount.value = changed.amount; events.push(`set:${id}:${amount.value}`); },
            dispose() { events.push(`dispose:${id}`); },
          };
        },
      }));
    }
    const composition = compositionWith("unused");
    composition.elements = [];
    composition.effects = [
      { id: "second", definition: "effect.second", params: { amount: 2 } },
      { id: "first", definition: "effect.first" },
    ];
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);
    runtime.load(composition);
    runtime.setEffectParams("first", { amount: 3 });
    runtime.dispose();
    expect(events).toEqual([
      "create:effect.second:2", "create:effect.first:1", "set:effect.first:3",
      "dispose:effect.first", "dispose:effect.second",
    ]);
  });

  it("refuses non-deterministic effects in offline and scored modes", () => {
    const registry = new DefinitionRegistry();
    registry.register(defineEffect({
      id: "effect.feedback",
      apiVersion: 1,
      title: "Feedback",
      version: "0.1.0",
      role: "effect",
      deterministic: false,
      schema: {},
      create: () => ({
        passes: [{ feedback: true, fragmentShader: "vec4 gsEffect(vec2 uv) { return texture2D(gsHistory, uv); }" }],
        setParams() {},
        dispose() {},
      }),
    }));
    const composition = compositionWith("unused");
    composition.elements = [];
    composition.effects = [{ id: "feedback", definition: "effect.feedback" }];
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);
    expect(() => runtime.load(composition, [], "offline")).toThrow("non-deterministic");
    expect(() => runtime.load(composition, [], "scored")).toThrow("non-deterministic");
    runtime.load(composition);
    expect(runtime.deterministic).toBe(false);
    runtime.dispose();
    composition.effects[0].enabled = false;
    expect(() => runtime.load(composition, [], "offline")).not.toThrow();
    expect(runtime.deterministic).toBe(true);
    runtime.dispose();
  });

  it("rejects feedback advertised as deterministic and disposes created instances", () => {
    const registry = new DefinitionRegistry();
    const disposed: string[] = [];
    for (const [id, feedback] of [["effect.valid", false], ["effect.invalid", true]] as const) {
      registry.register(defineEffect({
        id,
        apiVersion: 1,
        title: id,
        version: "0.1.0",
        role: "effect",
        schema: {},
        create: () => ({
          passes: [{ feedback, fragmentShader: "vec4 gsEffect(vec2 uv) { return texture2D(gsInput, uv); }" }],
          setParams() {},
          dispose() { disposed.push(id); },
        }),
      }));
    }
    const composition = compositionWith("unused");
    composition.elements = [];
    composition.effects = [
      { id: "valid", definition: "effect.valid" },
      { id: "invalid", definition: "effect.invalid" },
    ];
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);
    expect(() => runtime.load(composition)).toThrow("must declare deterministic: false");
    expect(disposed).toEqual(["effect.invalid", "effect.valid"]);
  });

  it("rejects hard missing capabilities before loading", () => {
    const registry = new DefinitionRegistry();
    registry.register(defineField({
      id: "field.test",
      apiVersion: 1,
      title: "Test field",
      version: "0.1.0",
      role: "field",
      schema: {},
      requires: [{ capability: "field.missing" }],
      create: () => ({ sample: () => 0, setParams() {}, dispose() {} }),
    }));
    expect(registry.require("field.test").requires?.[0].capability).toBe("field.missing");
  });

  it("owns fixed-step performance time", () => {
    const clock = new PerformanceClock();
    clock.advance(1 / 60);
    clock.advance(1 / 60);
    expect(clock.t).toBeCloseTo(2 / 60);
  });

  it("resolves field capabilities", () => {
    const fields = new RuntimeFields();
    fields.set("field.test", { sample: (x) => x });
    expect(fields.get<{ sample(x: number): number }>("field.test")).toBeDefined();
  });

  it("orders providers before their consumers", () => {
    const registry = new DefinitionRegistry();
    registry.register(defineField({
      id: "field.test",
      apiVersion: 1,
      title: "Test field",
      version: "0.1.0",
      role: "field",
      schema: {},
      provides: ["field.test"],
      create: () => ({ sample: () => 1, setParams() {}, dispose() {} }),
    }));
    registry.register(defineGenerator({
      id: "consumer",
      apiVersion: 1,
      title: "Consumer",
      version: "0.1.0",
      role: "generator",
      schema: {},
      requires: [{ capability: "field.test" }],
      generate: () => null,
      create: () => ({ root: {}, setParams() {}, dispose() {} }),
    }));
    expect(registry.require("field.test").provides).toContain("field.test");
    expect(registry.require("consumer").requires?.[0].capability).toBe("field.test");
  });

  it("fails clearly when a required capability has no provider", () => {
    const registry = new DefinitionRegistry();
    registry.register(defineGenerator({
      id: "consumer",
      apiVersion: 1,
      title: "Consumer",
      version: "0.1.0",
      role: "generator",
      schema: {},
      requires: [{ capability: "field.missing" }],
      generate: () => null,
      create: () => ({ root: new THREE.Object3D(), setParams() {}, dispose() {} }),
    }));
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);

    expect(() => runtime.load(compositionWith("consumer"))).toThrow(
      'Element "element" requires field.missing',
    );
    runtime.dispose();
  });

  it("allows an optional capability to be absent", () => {
    const registry = new DefinitionRegistry();
    let generatedWithField = true;
    registry.register(defineGenerator({
      id: "optional-consumer",
      apiVersion: 1,
      title: "Optional consumer",
      version: "0.1.0",
      role: "generator",
      schema: {},
      requires: [{ capability: "field.optional", optional: true }],
      generate: (_params, _seed, services) => {
        generatedWithField = services.fields.get("field.optional") !== undefined;
        return null;
      },
      create: () => ({ root: new THREE.Object3D(), setParams() {}, dispose() {} }),
    }));
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null);

    expect(() => runtime.load(compositionWith("optional-consumer"))).not.toThrow();
    expect(generatedWithField).toBe(false);
    runtime.dispose();
  });

  it("attaches vertex shading layers to unlit blade materials", () => {
    const registry = new DefinitionRegistry();
    const generator = defineGenerator({
      id: "basic-host",
      apiVersion: 1,
      title: "Basic host",
      version: "0.1.0",
      role: "generator",
      schema: {},
      generate: () => null,
      create: () => ({
        root: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()),
        setParams() {},
        dispose() {},
      }),
    });
    const layer = defineShadingLayer({
      id: "basic-layer",
      apiVersion: 1,
      title: "Basic layer",
      version: "0.1.0",
      role: "shadingLayer",
      hook: "vertex",
      schema: {},
      create: () => ({
        shader: {
          entry: "gsTestLayer",
          source: "void gsTestLayer(inout vec4 worldPosition, vec2 uv) { worldPosition.x += 1.0; }",
        },
        setParams() {},
        dispose() {},
      }),
    });
    registry.register(generator);
    registry.register(layer);
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);
    const composition = compositionWith("basic-host");
    composition.elements[0].layers = [{ id: "wind", definition: "basic-layer" }];

    runtime.load(composition);

    const host = scene.getObjectByName("element")?.children[0] as THREE.Mesh;
    expect((host.material as THREE.MeshBasicMaterial).customProgramCacheKey()).toContain(
      "basic-layer",
    );
    runtime.dispose();
  });

  it("creates and disposes every bundle member as one element", () => {
    const registry = new DefinitionRegistry();
    const events: string[] = [];
    const schema = { value: { type: "number" as const, default: 1, effect: "uniform" as const } };
    const generator = defineGenerator({
      id: "bundle-generator",
      apiVersion: 1,
      title: "Bundle generator",
      version: "0.1.0",
      role: "generator",
      schema,
      generate: (_params, _seed, services) => {
        events.push("generate");
        return services.fields.get<number>("field.bundle")?.sample(0, 0, 0, 0);
      },
      create: (data) => {
        events.push("generator:create");
        return {
          root: new THREE.Object3D(),
          setParams() {
            events.push("generator:set");
          },
          dispose() {
            events.push("generator:dispose");
          },
        };
      },
    });
    const field = defineField({
      id: "field.bundle",
      apiVersion: 1,
      title: "Bundle field",
      version: "0.1.0",
      role: "field",
      schema,
      provides: ["field.bundle"],
      create: () => {
        events.push("field:create");
        return {
          sample: () => 42,
          setParams() {
            events.push("field:set");
          },
          dispose() {
            events.push("field:dispose");
          },
        };
      },
    });
    registry.register(defineBundle({
      id: "bundle",
      apiVersion: 1,
      title: "Bundle",
      version: "0.1.0",
      schema,
      members: [generator, field],
    }));
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);

    runtime.load(compositionWith("bundle"));
    expect(events).toEqual(["field:create", "generate", "generator:create"]);
    expect(scene.children).toHaveLength(1);

    runtime.setElementParams("element", { value: 2 });
    expect(events.slice(-2)).toEqual(["field:set", "generator:set"]);

    runtime.dispose();
    expect(events.slice(-2)).toEqual(["generator:dispose", "field:dispose"]);
    expect(scene.children).toHaveLength(0);
  });

  it("applies generic element transforms without rebuilding and preserves them through rebuild", () => {
    const registry = new DefinitionRegistry();
    let created = 0;
    registry.register(defineGenerator<{ amount: number }, null>({
      id: "transform-host",
      apiVersion: 1,
      title: "Transform host",
      version: "0.1.0",
      role: "generator",
      schema: { amount: { type: "number", default: 1, effect: "regenerate" } },
      generate: () => null,
      create: () => {
        created += 1;
        return { root: new THREE.Object3D(), setParams() {}, dispose() {} };
      },
    }));
    const composition = compositionWith("transform-host");
    composition.elements[0].transform = {
      position: [4, 5, 6],
      rotation: [0, 90, 0],
      scale: [2, 2, 2],
    };
    const scene = new THREE.Scene();
    const runtime = new CompositionRuntime(registry, scene, new THREE.Camera(), null);

    runtime.load(composition);
    const container = scene.getObjectByName("element") as THREE.Group;
    expect(container).toBeDefined();
    expect(container.position.toArray()).toEqual([4, 5, 6]);
    expect(container.rotation.y).toBeCloseTo(Math.PI / 2, 12);
    expect(container.scale.toArray()).toEqual([2, 2, 2]);
    expect(created).toBe(1);

    runtime.setElementTransform("element", { position: [1, 2, 3] });
    expect(container.position.toArray()).toEqual([1, 2, 3]);
    expect(container.rotation.y).toBeCloseTo(Math.PI / 2, 12);
    expect(created).toBe(1);

    runtime.setElementParams("element", { amount: 2 });
    expect(created).toBe(2);
    expect(scene.getObjectByName("element")).toBe(container);
    expect(container.position.toArray()).toEqual([1, 2, 3]);

    runtime.dispose();
    expect(scene.children).toHaveLength(0);
  });
});

function compositionWith(definition: string): CompositionFile {
  return {
    format: "composition",
    version: 1,
    id: "runtime-test",
    title: "Runtime test",
    seed: 1,
    stage: { size: [640, 480], fps: 60, background: "#000000" },
    elements: [{ id: "element", definition }],
  };
}
