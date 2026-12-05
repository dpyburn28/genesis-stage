import { compactElementTransform } from "@gen-stage/contract";
import type { ElementTransform } from "@gen-stage/contract";
import { BoxHelper, Group, MathUtils, Raycaster, Vector2 } from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type { StudioContext, StudioSelection } from "./studio-context";

export interface SelectionController {
  select(id: string | undefined, scrollIntoView?: boolean): void;
  selectSelection(selection: StudioSelection | undefined, scrollIntoView?: boolean): void;
  refresh(): void;
  refreshBox(): void;
  hideForRender(): void;
  setGizmoMode(mode: "translate" | "rotate" | "scale"): void;
  /** Register a listener notified when the selection changes through the public entry points. */
  addSelectionListener(listener: () => void): void;
}

export function createSelectionController(ctx: StudioContext): SelectionController {
  const { elements, stage, runtime, state } = ctx;

  function status(message: string): void {
    elements.projectStatus.textContent = message;
  }

  const selectionBox = new BoxHelper(new Group(), 0x60a5fa);
  selectionBox.visible = false;
  selectionBox.userData.stageBackground = true;
  stage.scene.add(selectionBox);

  const transformControls = new TransformControls(stage.camera, stage.renderer.domElement);
  transformControls.setMode(state.gizmoMode);
  transformControls.setSpace(state.gizmoSpace);
  const transformGizmoHelper = transformControls.getHelper();
  transformGizmoHelper.userData.stageBackground = true;
  transformGizmoHelper.traverse((child) => {
    child.userData.stageBackground = true;
  });
  stage.scene.add(transformGizmoHelper);

  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  let pointerDownPos: { x: number; y: number } | undefined;

  function selectionPanel(selection: StudioSelection | undefined): HTMLElement | null {
    if (!selection) return null;
    if (selection.kind === "element") {
      return elements.sceneControls.querySelector<HTMLElement>(`.control-panel[data-element-id="${CSS.escape(selection.id)}"]`);
    }
    if (selection.kind === "effect") {
      return elements.sceneControls.querySelector<HTMLElement>(`.control-panel[data-effect-id="${CSS.escape(selection.id)}"]`);
    }
    if (selection.kind === "rig") {
      return elements.sceneControls.querySelector<HTMLElement>(`.control-panel[data-rig-id="${CSS.escape(selection.id)}"]`);
    }
    return elements.sceneControls.querySelector<HTMLElement>(`.control-panel[data-layer-id="${CSS.escape(selection.layerId)}"]`);
  }

  const selectionListeners: Array<() => void> = [];

  function addSelectionListener(listener: () => void): void {
    selectionListeners.push(listener);
  }

  function notifySelectionChange(): void {
    for (const listener of selectionListeners) listener();
  }

  function refresh(): void {
    const container = state.selectedElementId ? runtime.getElementContainer(state.selectedElementId) : undefined;
    const canEditTransform = Boolean(
      container && !state.activeVariation && !state.scorePlayer && !state.recorder && !state.recordingStarting && !state.offlineAbort,
    );
    elements.frameSelectedButton.disabled = !container;
    elements.deselectElementButton.hidden = !container;

    for (const panel of elements.sceneControls.querySelectorAll<HTMLElement>(".control-panel.is-selected")) {
      panel.classList.remove("is-selected");
    }
    selectionPanel(state.selection)?.classList.add("is-selected");

    if (container) {
      selectionBox.setFromObject(container);
      selectionBox.visible = true;
    } else {
      selectionBox.visible = false;
    }

    if (canEditTransform && container) {
      if (transformControls.object !== container) transformControls.attach(container);
    } else {
      transformControls.detach();
    }
  }

  function select(id: string | undefined, scrollIntoView = false): void {
    const element = id ? state.baseComposition.elements.find((candidate) => candidate.id === id) : undefined;
    if (id && !element) id = undefined;
    const container = id ? runtime.getElementContainer(id) : undefined;
    state.selectedElementId = container ? id : undefined;
    state.selection = id ? { kind: "element", id } : undefined;
    refresh();
    notifySelectionChange();
    if (id && scrollIntoView) {
      selectionPanel(state.selection)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  function selectSelection(selection: StudioSelection | undefined, scrollIntoView = false): void {
    if (!selection) {
      select(undefined);
      return;
    }
    if (selection.kind === "element") {
      select(selection.id, scrollIntoView);
      return;
    }
    state.selection = selection;
    state.selectedElementId = undefined;
    refresh();
    if (scrollIntoView) {
      selectionPanel(selection)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    notifySelectionChange();
  }

  function setGizmoMode(mode: "translate" | "rotate" | "scale"): void {
    state.gizmoMode = mode;
    transformControls.setMode(mode);
    for (const button of elements.gizmoModeButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.gizmoMode === mode));
    }
  }

  function hideForRender(): void {
    selectionBox.visible = false;
    transformControls.detach();
  }

  function refreshBox(): void {
    const container = state.selectedElementId ? runtime.getElementContainer(state.selectedElementId) : undefined;
    if (container) selectionBox.setFromObject(container);
  }

  transformControls.addEventListener("dragging-changed", (event) => {
    ctx.camera.controls.enabled = !event.value;
    if (!event.value) {
      ctx.history.commit("transform gizmo");
      ctx.project.scheduleCompositionSave();
    }
  });

  transformControls.addEventListener("objectChange", () => {
    if (!state.selectedElementId || state.activeVariation || state.scorePlayer) return;
    const container = runtime.getElementContainer(state.selectedElementId);
    if (!container) return;

    const round = (n: number) => Number(n.toFixed(3));
    const nextTransform: ElementTransform = {
      position: [round(container.position.x), round(container.position.y), round(container.position.z)],
      rotation: [
        round(MathUtils.radToDeg(container.rotation.x)),
        round(MathUtils.radToDeg(container.rotation.y)),
        round(MathUtils.radToDeg(container.rotation.z)),
      ],
      scale: [round(container.scale.x), round(container.scale.y), round(container.scale.z)],
    };
    runtime.setElementTransform(state.selectedElementId, nextTransform);
    selectionBox.setFromObject(container);

    const compact = compactElementTransform(nextTransform);
    const element = state.composition.elements.find((candidate) => candidate.id === state.selectedElementId);
    if (element) {
      if (compact) element.transform = compact;
      else delete element.transform;
    }
    const baseTarget = state.baseComposition.elements.find((candidate) => candidate.id === state.selectedElementId);
    if (baseTarget) {
      if (compact) baseTarget.transform = structuredClone(compact);
      else delete baseTarget.transform;
    }
    state.elementTransformSyncs.get(state.selectedElementId)?.(nextTransform);
  });

  stage.renderer.domElement.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    pointerDownPos = { x: event.clientX, y: event.clientY };
  });

  stage.renderer.domElement.addEventListener("pointerup", (event) => {
    if (event.button !== 0 || !pointerDownPos) return;
    const dx = event.clientX - pointerDownPos.x;
    const dy = event.clientY - pointerDownPos.y;
    pointerDownPos = undefined;
    if (dx * dx + dy * dy > 25 || transformControls.dragging || state.scorePlayer || state.offlineAbort) return;

    const rect = stage.renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, stage.camera);
    const hits = raycaster.intersectObjects(ctx.camera.frameableSceneObjects(), true);
    let pickedId: string | undefined;
    for (const hit of hits) {
      if (hit.object.userData.stageBackground === true) continue;
      const id = runtime.getElementIdForObject(hit.object);
      if (id) {
        pickedId = id;
        break;
      }
    }
    select(pickedId, true);
  });

  for (const button of elements.gizmoModeButtons) {
    button.addEventListener("click", () => {
      const mode = button.dataset.gizmoMode;
      if (mode === "translate" || mode === "rotate" || mode === "scale") setGizmoMode(mode);
    });
  }

  elements.gizmoSpaceButton.addEventListener("click", () => {
    state.gizmoSpace = state.gizmoSpace === "world" ? "local" : "world";
    transformControls.setSpace(state.gizmoSpace);
    elements.gizmoSpaceButton.textContent = state.gizmoSpace === "world" ? "World" : "Local";
  });

  elements.deselectElementButton.addEventListener("click", () => select(undefined));

  return { select, selectSelection, refresh, refreshBox, hideForRender, setGizmoMode, addSelectionListener };
}
