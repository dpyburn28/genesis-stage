import * as THREE from "three";
import type { CompositionRuntimeState } from "./internals";

export function updateRig(state: CompositionRuntimeState): void {
    state.ctx.time.t = state.clock.t;
    state.ctx.time.dt = state.clock.dt;
    for (const rig of state.rigs) {
      const isCameraRig = (rig.definition.rigKind ?? "camera") === "camera";
      if (isCameraRig && state.rigPaused) continue;
      rig.instance.update?.(state.clock.dt, state.ctx);
      if (isCameraRig) {
        const target = rig.instance.cameraTarget?.();
        if (target) state.lastCameraRigTarget = target;
      }
    }

}

export function resetRigTarget(state: CompositionRuntimeState): void {
    state.lastCameraRigTarget = undefined;
    state.lastScoreCameraTarget = undefined;

}

export function setCameraRigTarget(state: CompositionRuntimeState, target: [number, number, number]): boolean {
    let handled = false;
    for (const rig of state.rigs) {
      if (rig.instance.setCameraTarget) {
        rig.instance.setCameraTarget(target);
        state.lastCameraRigTarget = rig.instance.cameraTarget?.() ?? [...target];
        handled = true;
      }
    }
    return handled;

}

export function setRigParams(state: CompositionRuntimeState, id: string, changed: Record<string, unknown>): void {
    state.scoreState = undefined;
    const rig = state.rigs.find((candidate) => candidate.id === id);
    if (!rig) throw new Error(`No loaded rig: ${id}`);
    const params = { ...rig.params, ...changed };
    if (rig.instance.setParams) rig.instance.setParams(changed);
    else {
      const instance = rig.definition.create(state.ctx, params);
      if (rig.instance.root instanceof THREE.Object3D) rig.instance.root.removeFromParent();
      rig.instance.dispose();
      if (instance.root instanceof THREE.Object3D) state.scene.add(instance.root);
      rig.instance = instance;
    }
    rig.params = params;

}
