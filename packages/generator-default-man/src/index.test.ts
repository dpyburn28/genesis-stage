import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Assets, Context, GenerateServices, LoadedAsset } from "@gen-stage/contract";
import { defaultMan } from "./index";
import { generateDefaultManData, type DefaultManParams } from "./generate";

const PARAMS: DefaultManParams = {
  clip: "mixamo.com",
  clipSpeed: 1,
  clipOffset: 0,
  loop: true,
  height: 100,
  bodyColor: "#ffffff",
  bodyRoughness: 1,
  bodyMetalness: 0,
};

function makeContext(time = { t: 0, dt: 0 }): Context {
  return {
    renderer: null,
    camera: null,
    time,
    fields: { get: () => undefined },
    random: () => ({ next: () => 0 }),
    resources: { track: (resource) => resource, dispose() {} },
  } as unknown as Context;
}

function makeServices(): GenerateServices {
  return {
    random: () => ({ next: () => 0 }),
    fields: { get: () => undefined },
  };
}

/** Builds a stand-in model: one mesh with the real material name plus a moving clip. */
function makeFakeAsset(): { asset: LoadedAsset; material: THREE.MeshStandardMaterial } {
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff" });
  material.name = "Bodymat";
  // Mirror the source model's problematic flags (alphaMode BLEND + doubleSided)
  // so the test proves create() normalizes them.
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  mesh.name = "Body";
  const scene = new THREE.Group();
  scene.add(mesh);
  const clip = new THREE.AnimationClip("mixamo.com", 1, [
    new THREE.VectorKeyframeTrack("Body.position", [0, 1], [0, 0, 0, 1, 0, 0]),
  ]);
  return {
    asset: {
      scene,
      animations: [clip],
      materials: ["Bodymat"],
      dispose() {},
    },
    material,
  };
}

function makeAssets(asset: LoadedAsset): Assets {
  return {
    require: () => asset,
    has: () => true,
  };
}

function firstMesh(root: THREE.Object3D): THREE.Mesh {
  let found: THREE.Mesh | undefined;
  root.traverse((object) => {
    if (!found && (object as THREE.Mesh).isMesh) found = object as THREE.Mesh;
  });
  if (!found) throw new Error("No mesh in model root");
  return found;
}

describe("generateDefaultManData", () => {
  it("returns the same selection for the same params", () => {
    const a = generateDefaultManData(PARAMS, 1, makeServices());
    const b = generateDefaultManData(PARAMS, 999, makeServices());
    expect(a).toEqual(b);
    expect(a).toEqual({
      clip: "mixamo.com",
      clipSpeed: 1,
      clipOffset: 0,
      loop: true,
    });
  });
});

describe("defaultMan.create", () => {
  it("clones the model and its materials per instance", () => {
    const { asset, material } = makeFakeAsset();
    const data = generateDefaultManData(PARAMS, 1, makeServices());
    const instance = defaultMan.create(data, makeContext(), PARAMS, makeAssets(asset));
    const mesh = firstMesh(instance.root);
    expect(mesh.material).not.toBe(material);
    const cloned = mesh.material as THREE.MeshStandardMaterial;
    expect(cloned.color.getHexString()).toBe("ffffff");
    // The BLEND + double-sided source is normalized to an opaque solid body.
    expect(cloned.transparent).toBe(false);
    expect(cloned.depthWrite).toBe(true);
    expect(cloned.opacity).toBe(1);
    expect(cloned.side).toBe(THREE.FrontSide);
    instance.dispose();
  });

  it("samples the clip by absolute time, wrapping when looped", () => {
    const { asset } = makeFakeAsset();
    const data = generateDefaultManData(PARAMS, 1, makeServices());
    const ctx = makeContext();
    const instance = defaultMan.create(data, ctx, PARAMS, makeAssets(asset));
    const mesh = firstMesh(instance.root);

    ctx.time.t = 0.5;
    instance.update(0, ctx);
    expect(mesh.position.x).toBeCloseTo(0.5, 2);

    ctx.time.t = 1.25; // wraps to 0.25 of a 1s clip
    instance.update(0, ctx);
    expect(mesh.position.x).toBeCloseTo(0.25, 2);

    instance.dispose();
  });

  it("applies uniform material changes through setParams", () => {
    const { asset } = makeFakeAsset();
    const data = generateDefaultManData(PARAMS, 1, makeServices());
    const instance = defaultMan.create(data, makeContext(), PARAMS, makeAssets(asset));
    const mesh = firstMesh(instance.root);
    instance.setParams({ bodyColor: "#112233", bodyMetalness: 0.7 });
    const material = mesh.material as THREE.MeshStandardMaterial;
    expect(material.color.getHexString()).toBe("112233");
    expect(material.metalness).toBeCloseTo(0.7, 5);
    instance.dispose();
  });

  it("fails clearly when no asset was provided", () => {
    const data = generateDefaultManData(PARAMS, 1, makeServices());
    expect(() => defaultMan.create(data, makeContext(), PARAMS, undefined)).toThrow(/requires its model asset/);
  });
});
