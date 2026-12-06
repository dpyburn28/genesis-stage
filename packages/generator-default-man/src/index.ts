import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  defineGenerator,
  type Assets,
  type GeneratorInstance,
} from "@gen-stage/contract";
import { generateDefaultManData, type DefaultManData, type DefaultManParams } from "./generate";

/** Resolved by Vite at build time and preloaded by the runtime before `create`. */
const MODEL_URL = new URL("../assets/default-man.glb", import.meta.url).href;

/** The single material in the source model. */
const BODY_MATERIAL = "Bodymat";

/** Clips present in the shipped model, exposed as the `clip` enum. */
export const DEFAULT_MAN_CLIPS = ["mixamo.com"] as const;

export const defaultMan = defineGenerator<DefaultManParams, DefaultManData>({
  id: "default-man",
  apiVersion: 1,
  title: "Default man",
  version: "0.1.0",
  role: "generator",
  assets: { model: MODEL_URL },
  schema: {
    clip: { type: "enum", default: "mixamo.com", options: [...DEFAULT_MAN_CLIPS], effect: "uniform" },
    clipSpeed: { type: "number", default: 1, min: 0, max: 3, step: 0.05, effect: "uniform" },
    clipOffset: { type: "number", default: 0, min: 0, max: 60, step: 0.1, unit: "s", effect: "uniform" },
    loop: { type: "boolean", default: true, effect: "uniform" },
    height: { type: "number", default: 100, min: 1, max: 4000, step: 1, unit: "units", effect: "uniform" },
    bodyColor: { type: "color", default: "#ffffff", effect: "uniform" },
    bodyRoughness: { type: "number", default: 1, min: 0, max: 1, step: 0.01, effect: "uniform" },
    bodyMetalness: { type: "number", default: 0, min: 0, max: 1, step: 0.01, effect: "uniform" },
  },
  requires: [{ capability: "field.height", optional: true }],
  generate(params, seed, services) {
    return generateDefaultManData(params, seed, services);
  },
  create(data, ctx, params, assets): GeneratorInstance<DefaultManParams> {
    const asset = requireModel(assets);
    const root = cloneSkeleton(asset.scene as THREE.Object3D);
    root.name = "Default man";

    // Scene units are much larger than the model's native metres, so expose a
    // scene-unit height instead of making the man a ~2-unit speck.
    const nativeHeight = measureHeight(asset.scene as THREE.Object3D);
    const applyHeight = (height: number): void => {
      root.scale.setScalar(height / nativeHeight);
    };
    applyHeight(params.height);

    const clips = asset.animations as THREE.AnimationClip[];
    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of clips) actions.set(clip.name, mixer.clipAction(clip));

    const config = { ...data };
    let action = pickAction(actions, config.clip);
    configureAction(action, config.loop);
    action?.play();

    // Clone the shared materials so separate elements do not share shading state.
    // Geometry and textures stay owned by the runtime asset.
    const clonedMaterials: THREE.Material[] = [];
    const bodyMaterials: THREE.MeshStandardMaterial[] = [];
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const cloned = source.map((material) => material.clone());
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
      for (const material of cloned) {
        clonedMaterials.push(material);
        // The source model is authored alphaMode BLEND + doubleSided, which makes
        // GLTFLoader disable depth writes and render back faces. On a solid body
        // that shows the torso through the arms and the mouth through the head, so
        // normalize to an opaque, single-sided, depth-writing material.
        material.transparent = false;
        material.depthWrite = true;
        material.opacity = 1;
        material.side = THREE.FrontSide;
        const standard = material as THREE.MeshStandardMaterial;
        if (standard.isMeshStandardMaterial && (standard.name === BODY_MATERIAL || !standard.name)) {
          bodyMaterials.push(standard);
        }
      }
    });

    const applyMaterialParams = (changed: Partial<DefaultManParams>): void => {
      if (typeof changed.bodyColor === "string") {
        for (const material of bodyMaterials) material.color.set(changed.bodyColor);
      }
      if (typeof changed.bodyRoughness === "number") {
        for (const material of bodyMaterials) material.roughness = changed.bodyRoughness;
      }
      if (typeof changed.bodyMetalness === "number") {
        for (const material of bodyMaterials) material.metalness = changed.bodyMetalness;
      }
    };
    applyMaterialParams(params);

    const updateEnvironment = (updateCtx: typeof ctx): void => {
      const height = updateCtx.fields.get<number>("field.height");
      root.position.y = height?.sample(0, 0, 0, updateCtx.time.t) ?? 0;
    };
    updateEnvironment(ctx);

    return {
      root,
      update(_dt, updateCtx) {
        updateEnvironment(updateCtx);
        if (!action) return;
        const clip = action.getClip();
        if (!clip || clip.duration <= 0) return;
        const raw = updateCtx.time.t * config.clipSpeed + config.clipOffset;
        const phase = config.loop
          ? THREE.MathUtils.euclideanModulo(raw, clip.duration)
          : THREE.MathUtils.clamp(raw, 0, clip.duration);
        // Absolute-time sampling: set the action time and evaluate, never integrate dt.
        action.time = phase;
        mixer.update(0);
      },
      setParams(changed) {
        if (typeof changed.clip === "string" && changed.clip !== config.clip) {
          action?.stop();
          action = pickAction(actions, changed.clip) ?? action;
          configureAction(action, config.loop);
          action?.play();
          config.clip = changed.clip;
        }
        if (typeof changed.clipSpeed === "number") config.clipSpeed = changed.clipSpeed;
        if (typeof changed.clipOffset === "number") config.clipOffset = changed.clipOffset;
        if (typeof changed.height === "number") applyHeight(changed.height);
        if (typeof changed.loop === "boolean" && changed.loop !== config.loop) {
          config.loop = changed.loop;
          configureAction(action, config.loop);
        }
        applyMaterialParams(changed);
      },
      dispose() {
        mixer.stopAllAction();
        mixer.uncacheRoot(root);
        for (const material of clonedMaterials) material.dispose();
        root.removeFromParent();
      },
    };
  },
});

function requireModel(assets: Assets | undefined) {
  if (!assets) throw new Error("default-man requires its model asset, but no asset bag was provided");
  return assets.require("model");
}

function pickAction(
  actions: Map<string, THREE.AnimationAction>,
  clip: string,
): THREE.AnimationAction | undefined {
  return actions.get(clip) ?? actions.values().next().value;
}

function configureAction(
  action: THREE.AnimationAction | undefined,
  loop: boolean,
): void {
  if (!action) return;
  action.loop = loop ? THREE.LoopRepeat : THREE.LoopOnce;
  action.clampWhenFinished = !loop;
  action.timeScale = 1;
}

/** Native extent of the model in its own units (bind pose), robust to orientation. */
function measureHeight(source: THREE.Object3D): number {
  source.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(source);
  if (box.isEmpty()) return 1.79;
  const size = box.getSize(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z);
  if (!(largest > 1e-6)) return 1.79;
  // Prefer the vertical extent; if it is not the dominant axis the model may be
  // oriented differently, so use the largest dimension instead.
  return size.y >= largest * 0.5 ? size.y : largest;
}
