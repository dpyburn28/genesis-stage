import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  defineGenerator,
  type CompositionFile,
  type RegisteredDefinition,
} from "@gen-stage/contract";
import { CompositionRuntime, DefinitionRegistry } from "./index";
import { RuntimeAssets, type ParsedAsset } from "./assets";

function fakeScene(): ParsedAsset {
  const material = new THREE.MeshStandardMaterial();
  material.name = "Bodymat";
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  const scene = new THREE.Group();
  scene.add(mesh);
  return { scene, animations: [] };
}

function modelDefinition(onCreate: (hasAsset: boolean) => void) {
  return defineGenerator({
    id: "model-test",
    apiVersion: 1,
    title: "Model test",
    version: "0.1.0",
    role: "generator",
    schema: {},
    assets: { model: "model.glb" },
    generate: () => null,
    create: (_data, _ctx, _params, assets) => {
      const loaded = assets?.require("model");
      onCreate(loaded !== undefined);
      return { root: new THREE.Group(), setParams() {}, dispose() {} };
    },
  });
}

const composition: CompositionFile = {
  format: "composition",
  version: 1,
  id: "model-scene",
  title: "Model scene",
  seed: 1,
  stage: { size: [640, 360], fps: 60, background: "#000000" },
  elements: [{ id: "man", definition: "model-test" }],
};

describe("RuntimeAssets", () => {
  it("preloads once per definition asset and scopes names", async () => {
    let loads = 0;
    const assets = new RuntimeAssets(async () => {
      loads += 1;
      return fakeScene();
    });
    const definition = modelDefinition(() => {}) as RegisteredDefinition;

    await assets.preloadDefinitions([definition]);
    await assets.preloadDefinitions([definition]);
    expect(loads).toBe(1);

    const scope = assets.scope("model-test");
    expect(scope.has("model")).toBe(true);
    expect(scope.require("model").materials).toEqual(["Bodymat"]);
    expect(() => assets.scope("another").require("model")).toThrow(/was not preloaded/);
  });
});

describe("CompositionRuntime assets", () => {
  it("threads a scoped asset bag into create and survives reloads", async () => {
    const registry = new DefinitionRegistry();
    const seen: boolean[] = [];
    registry.register(modelDefinition((hasAsset) => seen.push(hasAsset)) as RegisteredDefinition);

    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null, async () => fakeScene());
    await runtime.preloadAssets(composition);

    runtime.load(composition);
    expect(seen).toEqual([true]);

    // A reload (as score playback does) reuses the cached asset instead of dropping it.
    runtime.load(composition);
    expect(seen).toEqual([true, true]);

    runtime.dispose();
    runtime.disposeAssets();
  });

  it("fails loudly if a model is used without preloading", () => {
    const registry = new DefinitionRegistry();
    registry.register(modelDefinition(() => {}) as RegisteredDefinition);
    const runtime = new CompositionRuntime(registry, new THREE.Scene(), new THREE.Camera(), null, async () => fakeScene());
    expect(() => runtime.load(composition)).toThrow(/was not preloaded/);
    runtime.dispose();
  });
});
