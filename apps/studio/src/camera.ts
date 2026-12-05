import {
  compactCompositionCamera,
  DEFAULT_COMPOSITION_CAMERA,
  resolveCompositionCamera,
} from "@gen-stage/contract";
import type { CompositionCamera, RegisteredDefinition } from "@gen-stage/contract";
import { renderCameraControls } from "@gen-stage/panel";
import type { CameraConstraints, CameraLookAtMode, CameraState } from "@gen-stage/panel";
import { Box3, Euler, MathUtils, Sphere, Vector3, type Object3D } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { DemoSceneId } from "./demo-scenes";
import type { StudioContext } from "./studio-context";

export interface CameraController {
  controls: OrbitControls;
  isCameraRigDefinition(definitionId: string): boolean;
  rigConfigured(): boolean;
  syncRigTarget(): void;
  pauseRig(): void;
  syncPanel(): void;
  refreshElements(): void;
  applyCompositionCamera(camConfig: CompositionCamera): void;
  setDemoCamera(sceneId: DemoSceneId): void;
  frameScene(): void;
  focusSelection(): void;
  frameableSceneObjects(): Object3D[];
  applyLookAtElementTarget(): void;
  updateTargets(): void;
  dispose(): void;
}

export function createCameraController(ctx: StudioContext): CameraController {
  const { elements, stage, runtime, registry, state } = ctx;

  function status(message: string): void {
    elements.projectStatus.textContent = message;
  }

  const initialCameraPosition = new Vector3(317, 450, 374);
  const initialCameraTarget = new Vector3(0, 220, 0);
  const initialCameraFov = stage.camera.fov;
  stage.camera.position.copy(initialCameraPosition);
  stage.camera.far = 10000;
  stage.camera.lookAt(initialCameraTarget);
  const cameraControls = new OrbitControls(stage.camera, stage.renderer.domElement);
  cameraControls.target.copy(initialCameraTarget);
  cameraControls.enableDamping = true;
  cameraControls.dampingFactor = 0.08;
  cameraControls.minDistance = 2;
  cameraControls.maxDistance = 10000;
  cameraControls.update();
  cameraControls.saveState();
  const initialCameraFar = stage.camera.far;

  const defaultCameraView = {
    position: initialCameraPosition.clone(),
    target: initialCameraTarget.clone(),
    fov: initialCameraFov,
  };
  const cameraEuler = new Euler(0, 0, 0, "YXZ");
  const cameraForward = new Vector3();

  function isStageBackground(object: Object3D): boolean {
    let background = object.userData.stageBackground === true;
    object.traverse((child) => {
      if (child.userData.stageBackground === true) background = true;
    });
    return background;
  }

  function frameableSceneObjects(): Object3D[] {
    return stage.scene.children.filter((child) =>
      child.userData.definition !== "sun" && !isStageBackground(child));
  }

  function frameObjects(objects: Object3D[]): void {
    const bounds = new Box3();
    for (const object of objects) {
      if (object.userData.stageBackground === true) continue;
      object.updateWorldMatrix(true, true);
      bounds.expandByObject(object);
    }
    if (bounds.isEmpty()) {
      status("Cannot frame an empty scene");
      return;
    }

    const sphere = bounds.getBoundingSphere(new Sphere());
    const radius = Math.max(sphere.radius, 1);
    const verticalFov = MathUtils.degToRad(stage.camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * stage.camera.aspect);
    const limitingFov = Math.min(verticalFov, horizontalFov);
    const distance = radius / Math.sin(limitingFov / 2) * 1.15;
    const direction = stage.camera.position.clone().sub(cameraControls.target);
    if (direction.lengthSq() === 0) direction.set(1, 1, 1);
    direction.normalize();

    cameraControls.target.copy(sphere.center);
    stage.camera.position.copy(sphere.center).addScaledVector(direction, distance);
    stage.camera.far = Math.max(initialCameraFar, distance + radius * 2);
    stage.camera.updateProjectionMatrix();
    cameraControls.update();
  }

  function frameObject(object: Object3D): void {
    frameObjects([object]);
  }

  function setDemoCamera(sceneId: DemoSceneId): void {
    const views: Record<DemoSceneId, { position: Vector3; target: Vector3; fov: number }> = {
      m5: { position: initialCameraPosition, target: initialCameraTarget, fov: initialCameraFov },
      "dynamic-sky": { position: new Vector3(0, 95, 330), target: new Vector3(0, 55, 0), fov: 58 },
      "night-sky": { position: new Vector3(0, 95, 330), target: new Vector3(0, 55, 0), fov: 58 },
      grass: { position: new Vector3(0, 120, 300), target: new Vector3(0, 0, 0), fov: 60 },
      wildflowers: { position: new Vector3(0, 190, 430), target: new Vector3(0, 50, 0), fov: 60 },
      rain: { position: new Vector3(0, 180, 400), target: new Vector3(0, 100, 0), fov: 60 },
      fireflies: { position: new Vector3(0, 175, 420), target: new Vector3(0, 100, 0), fov: 60 },
      fog: { position: new Vector3(0, 180, 450), target: new Vector3(0, 65, 0), fov: 65 },
      water: { position: new Vector3(280, 180, 520), target: new Vector3(0, 15, 0), fov: 60 },
      rocks: { position: new Vector3(260, 185, 320), target: new Vector3(0, 65, 0), fov: 60 },
      "rocks-desert": { position: new Vector3(300, 175, 410), target: new Vector3(0, 55, 0), fov: 65 },
      birds: { position: new Vector3(0, 190, 650), target: new Vector3(100, 270, 0), fov: 60 },
      desert: { position: new Vector3(0, 150, 500), target: new Vector3(0, 50, 0), fov: 75 },
      "desert-sand": { position: new Vector3(0, 150, 500), target: new Vector3(0, 50, 0), fov: 75 },
      effects: { position: initialCameraPosition, target: initialCameraTarget, fov: initialCameraFov },
      "guide-trial": { position: new Vector3(7, 6, 9), target: new Vector3(0, 0.3, 0), fov: 60 },
    };
    const view = views[sceneId];
    defaultCameraView.position.copy(view.position);
    defaultCameraView.target.copy(view.target);
    defaultCameraView.fov = view.fov;
    stage.camera.fov = view.fov;
    stage.camera.position.copy(view.position);
    stage.camera.updateProjectionMatrix();
    cameraControls.target.copy(view.target);
    cameraControls.update();
    cameraControls.saveState();
  }

  function isCameraRigDefinition(definitionId: string): boolean {
    const def: RegisteredDefinition | undefined = registry.get(definitionId);
    if (!def || "members" in def || def.role !== "rig") return false;
    return (def.rigKind ?? "camera") === "camera";
  }

  function rigConfigured(): boolean {
    const rigs = (state.scoreInputs?.composition ?? state.baseComposition)?.rigs ?? [];
    return rigs.some((rig) => isCameraRigDefinition(rig.definition));
  }

  function syncRigTarget(): void {
    const target = runtime.cameraRigTarget;
    if (target) cameraControls.target.set(...target);
    else if (state.scorePlayer && state.scoreInitialTarget) cameraControls.target.copy(state.scoreInitialTarget);
  }

  function readCameraState(): CameraState {
    cameraEuler.setFromQuaternion(stage.camera.quaternion, "YXZ");
    const target = runtime.cameraRigTarget;
    return {
      position: [stage.camera.position.x, stage.camera.position.y, stage.camera.position.z],
      rotation: [
        MathUtils.radToDeg(cameraEuler.x),
        MathUtils.radToDeg(cameraEuler.y),
        MathUtils.radToDeg(cameraEuler.z),
      ],
      lookAtMode: state.cameraLookAtMode,
      lookAtPoint: target ? [...target] : [cameraControls.target.x, cameraControls.target.y, cameraControls.target.z],
      lookAtElementId: state.cameraLookAtElementId,
      settings: {
        fov: stage.camera.fov,
        near: stage.camera.near,
        far: stage.camera.far,
        zoom: stage.camera.zoom,
      },
      constraints: {
        minDistance: cameraControls.minDistance,
        maxDistance: cameraControls.maxDistance,
        minPolarAngle: MathUtils.radToDeg(cameraControls.minPolarAngle),
        maxPolarAngle: MathUtils.radToDeg(cameraControls.maxPolarAngle),
        limitAzimuth: state.limitAzimuth,
        minAzimuthAngle: state.minAzimuthDeg,
        maxAzimuthAngle: state.maxAzimuthDeg,
        enableDamping: cameraControls.enableDamping,
        dampingFactor: cameraControls.dampingFactor,
        enablePan: cameraControls.enablePan,
        enableZoom: cameraControls.enableZoom,
        enableRotate: cameraControls.enableRotate,
      },
    };
  }

  function applyCameraConstraints(changed: Partial<CameraConstraints>): void {
    if (changed.minDistance !== undefined && changed.minDistance >= 0) {
      cameraControls.minDistance = Math.min(changed.minDistance, cameraControls.maxDistance);
    }
    if (changed.maxDistance !== undefined && changed.maxDistance > 0) {
      cameraControls.maxDistance = Math.max(changed.maxDistance, cameraControls.minDistance);
    }
    if (changed.minPolarAngle !== undefined) {
      const clamped = MathUtils.clamp(changed.minPolarAngle, 0, 180);
      cameraControls.minPolarAngle = Math.min(MathUtils.degToRad(clamped), cameraControls.maxPolarAngle);
    }
    if (changed.maxPolarAngle !== undefined) {
      const clamped = MathUtils.clamp(changed.maxPolarAngle, 0, 180);
      cameraControls.maxPolarAngle = Math.max(MathUtils.degToRad(clamped), cameraControls.minPolarAngle);
    }
    if (changed.limitAzimuth !== undefined) state.limitAzimuth = changed.limitAzimuth;
    if (changed.minAzimuthAngle !== undefined) state.minAzimuthDeg = MathUtils.clamp(changed.minAzimuthAngle, -180, 180);
    if (changed.maxAzimuthAngle !== undefined) state.maxAzimuthDeg = MathUtils.clamp(changed.maxAzimuthAngle, -180, 180);
    if (state.minAzimuthDeg > state.maxAzimuthDeg) {
      if (changed.minAzimuthAngle !== undefined) state.maxAzimuthDeg = state.minAzimuthDeg;
      else state.minAzimuthDeg = state.maxAzimuthDeg;
    }
    cameraControls.minAzimuthAngle = state.limitAzimuth ? MathUtils.degToRad(state.minAzimuthDeg) : -Infinity;
    cameraControls.maxAzimuthAngle = state.limitAzimuth ? MathUtils.degToRad(state.maxAzimuthDeg) : Infinity;
    if (changed.enableDamping !== undefined) cameraControls.enableDamping = changed.enableDamping;
    if (changed.dampingFactor !== undefined && changed.dampingFactor > 0) {
      cameraControls.dampingFactor = MathUtils.clamp(changed.dampingFactor, 0.01, 1);
    }
    if (changed.enablePan !== undefined) cameraControls.enablePan = changed.enablePan;
    if (changed.enableZoom !== undefined) cameraControls.enableZoom = changed.enableZoom;
    if (changed.enableRotate !== undefined) cameraControls.enableRotate = changed.enableRotate;
    if (state.cameraLookAtMode !== "none" && (!rigConfigured() || runtime.rigPaused)) {
      cameraControls.update();
    }
  }

  function applyLookAtElementTarget(): void {
    if (state.cameraLookAtMode !== "element" || !state.cameraLookAtElementId) return;
    const center = runtime.getElementWorldCenter(state.cameraLookAtElementId);
    if (!center) return;
    if (rigConfigured() && !runtime.rigPaused) {
      runtime.setCameraRigTarget(center);
    } else {
      cameraControls.target.set(center[0], center[1], center[2]);
    }
  }

  const cameraPanelController = renderCameraControls(elements.cameraPanel, {
    initial: readCameraState(),
    onPositionChange(position) {
      pauseRig();
      stage.camera.position.set(position[0], position[1], position[2]);
      if (state.cameraLookAtMode !== "none") {
        stage.camera.lookAt(cameraControls.target);
        cameraControls.update();
      }
      syncPanel();
      persistCameraToComposition();
    },
    onRotationChange(rotation) {
      pauseRig();
      state.cameraLookAtMode = "none";
      stage.camera.rotation.set(
        MathUtils.degToRad(rotation[0]),
        MathUtils.degToRad(rotation[1]),
        MathUtils.degToRad(rotation[2]),
        "YXZ",
      );
      const distance = Math.max(1, stage.camera.position.distanceTo(cameraControls.target));
      cameraForward.set(0, 0, -1).applyQuaternion(stage.camera.quaternion);
      cameraControls.target.copy(stage.camera.position).addScaledVector(cameraForward, distance);
      syncPanel();
      persistCameraToComposition();
    },
    onLookAtModeChange(mode) {
      state.cameraLookAtMode = mode;
      if (mode === "none") {
        pauseRig();
      } else if (mode === "element") {
        if (!state.cameraLookAtElementId) {
          state.cameraLookAtElementId = runtime.getRenderableElementIds()[0] ?? "";
        }
        applyLookAtElementTarget();
        if (!rigConfigured() || runtime.rigPaused) cameraControls.update();
      } else if (!rigConfigured() || runtime.rigPaused) {
        cameraControls.update();
      }
      syncPanel();
      persistCameraToComposition();
    },
    onLookAtPointChange(point) {
      state.cameraLookAtMode = "point";
      if (rigConfigured() && !runtime.rigPaused) {
        if (!runtime.setCameraRigTarget(point)) pauseRig();
      }
      cameraControls.target.set(point[0], point[1], point[2]);
      if (!rigConfigured() || runtime.rigPaused) cameraControls.update();
      syncPanel();
      persistCameraToComposition();
    },
    onLookAtElementChange(elementId) {
      state.cameraLookAtElementId = elementId;
      state.cameraLookAtMode = "element";
      applyLookAtElementTarget();
      if (!rigConfigured() || runtime.rigPaused) cameraControls.update();
      syncPanel();
      persistCameraToComposition();
    },
    onSettingsChange(changed) {
      if (changed.fov !== undefined && changed.fov > 0 && changed.fov < 180) {
        stage.camera.fov = changed.fov;
      }
      if (changed.near !== undefined && changed.near > 0 && changed.near < stage.camera.far) {
        stage.camera.near = changed.near;
      }
      if (changed.far !== undefined && changed.far > stage.camera.near) {
        stage.camera.far = changed.far;
      }
      if (changed.zoom !== undefined && changed.zoom > 0) {
        stage.camera.zoom = changed.zoom;
      }
      stage.camera.updateProjectionMatrix();
      syncPanel();
      persistCameraToComposition();
    },
    onConstraintsChange(changed) {
      applyCameraConstraints(changed);
      syncPanel();
      persistCameraToComposition();
    },
  });

  function applyCompositionCamera(camConfig: CompositionCamera): void {
    const resolved = resolveCompositionCamera(camConfig);
    stage.camera.fov = resolved.fov;
    stage.camera.near = resolved.near;
    stage.camera.far = resolved.far;
    stage.camera.zoom = resolved.zoom;
    stage.camera.position.set(...resolved.position);
    stage.camera.updateProjectionMatrix();

    state.cameraLookAtMode = resolved.lookAt.mode;
    state.cameraLookAtElementId = resolved.lookAt.elementId;
    cameraControls.target.set(...resolved.lookAt.point);

    applyCameraConstraints(resolved.constraints);

    if (resolved.lookAt.mode === "none") {
      stage.camera.rotation.set(
        MathUtils.degToRad(resolved.rotation[0]),
        MathUtils.degToRad(resolved.rotation[1]),
        MathUtils.degToRad(resolved.rotation[2]),
        "YXZ",
      );
    } else {
      if (resolved.lookAt.mode === "element") applyLookAtElementTarget();
      cameraControls.update();
    }
    cameraControls.saveState();
  }

  function persistCameraToComposition(): void {
    if (!state.baseComposition || state.activeVariation || state.scorePlayer || state.scoreBusy) return;
    const cameraState = readCameraState();
    const compacted = compactCompositionCamera({
      position: cameraState.position,
      rotation: cameraState.rotation,
      lookAt: {
        mode: cameraState.lookAtMode,
        point: cameraState.lookAtPoint,
        elementId: cameraState.lookAtElementId,
      },
      fov: cameraState.settings.fov,
      near: cameraState.settings.near,
      far: cameraState.settings.far,
      zoom: cameraState.settings.zoom,
      constraints: cameraState.constraints,
    });
    if (compacted) {
      state.baseComposition.camera = compacted;
      state.composition.camera = structuredClone(compacted);
    } else {
      delete state.baseComposition.camera;
      delete state.composition.camera;
    }
    ctx.history.commit("camera change", "camera");
    ctx.project.scheduleCompositionSave();
  }

  function syncPanel(): void {
    cameraPanelController.sync(readCameraState());
    cameraPanelController.setRigStatus(rigConfigured(), runtime.rigPaused);
  }

  function refreshElements(): void {
    const ids = runtime.getRenderableElementIds();
    cameraPanelController.setElements(ids.map((id) => ({ id, label: id })));
    if (!state.cameraLookAtElementId || !ids.includes(state.cameraLookAtElementId)) {
      state.cameraLookAtElementId = ids[0] ?? "";
    }
  }

  function pauseRig(): void {
    if (!rigConfigured() || runtime.rigPaused) return;
    runtime.rigPaused = true;
    ctx.scoring.updateControls();
    syncPanel();
    status("Camera rig paused by manual control. Resume it from the camera toolbar.");
  }

  cameraControls.addEventListener("start", () => {
    pauseRig();
    if (state.cameraLookAtMode === "none") state.cameraLookAtMode = "point";
  });
  cameraControls.addEventListener("end", () => {
    persistCameraToComposition();
  });
  elements.resumeCameraRigButton.addEventListener("click", () => {
    const damping = cameraControls.enableDamping;
    cameraControls.enableDamping = false;
    cameraControls.update();
    cameraControls.enableDamping = damping;
    runtime.rigPaused = false;
    if (state.scorePlayer) void ctx.scoring.seek(state.scorePlayer.currentTime);
    else {
      applyLookAtElementTarget();
      runtime.updateRig();
      syncRigTarget();
    }
    ctx.scoring.updateControls();
    syncPanel();
    status("Camera rig resumed.");
  });

  elements.resetCameraButton.addEventListener("click", () => {
    pauseRig();
    runtime.resetRigTarget();
    const defaults = DEFAULT_COMPOSITION_CAMERA;
    state.cameraLookAtMode = defaults.lookAt.mode;
    state.cameraLookAtElementId = defaults.lookAt.elementId;
    stage.camera.fov = defaultCameraView.fov;
    stage.camera.near = defaults.near;
    stage.camera.far = defaults.far;
    stage.camera.zoom = defaults.zoom;
    stage.camera.position.copy(defaultCameraView.position);
    stage.camera.up.set(0, 1, 0);
    stage.camera.updateProjectionMatrix();

    cameraControls.target.copy(defaultCameraView.target);
    applyCameraConstraints(defaults.constraints);
    const damping = cameraControls.enableDamping;
    cameraControls.enableDamping = false;
    cameraControls.update();
    cameraControls.saveState();
    cameraControls.enableDamping = damping;

    syncPanel();
    persistCameraToComposition();
  });
  elements.frameSceneButton.addEventListener("click", () => {
    pauseRig();
    state.cameraLookAtMode = "point";
    frameObjects(frameableSceneObjects());
    syncPanel();
  });
  elements.frameSelectedButton.addEventListener("click", () => {
    const container = state.selectedElementId ? runtime.getElementContainer(state.selectedElementId) : undefined;
    if (!container) {
      status("Select an element in the viewport or panel to frame it");
      return;
    }
    pauseRig();
    state.cameraLookAtMode = "point";
    frameObject(container);
    syncPanel();
  });

  function frameScene(): void {
    pauseRig();
    state.cameraLookAtMode = "point";
    frameObjects(frameableSceneObjects());
    syncPanel();
  }

  function focusSelection(): void {
    const container = state.selectedElementId ? runtime.getElementContainer(state.selectedElementId) : undefined;
    pauseRig();
    state.cameraLookAtMode = "point";
    if (container) frameObject(container);
    else frameObjects(frameableSceneObjects());
    syncPanel();
  }

  function updateTargets(): void {
    if (rigConfigured() && !runtime.rigPaused) syncRigTarget();
    else if (state.scorePlayer && runtime.scoreCameraTarget) {
      cameraControls.target.set(...runtime.scoreCameraTarget);
    } else if (state.cameraLookAtMode !== "none") {
      cameraControls.update();
    }
  }

  function dispose(): void {
    cameraControls.dispose();
  }

  return {
    controls: cameraControls,
    isCameraRigDefinition,
    rigConfigured,
    syncRigTarget,
    pauseRig,
    syncPanel,
    refreshElements,
    applyCompositionCamera,
    setDemoCamera,
    frameScene,
    focusSelection,
    frameableSceneObjects,
    applyLookAtElementTarget,
    updateTargets,
    dispose,
  };
}
