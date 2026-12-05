import { renderFieldVisualizerControls } from "@gen-stage/panel";
import { AxesHelper, GridHelper } from "three";
import { FieldVisualizer } from "./field-visualizer";
import type { StudioContext } from "./studio-context";

export interface ViewportController {
  updateSafeFrameOverlay(): void;
  setHelpersVisible(visible: boolean): void;
  refreshFieldChoices(): void;
  updateFieldVisualizer(): void;
  toggleGrid(): void;
  setCleanView(enabled: boolean): void;
}

export function createViewportController(ctx: StudioContext): ViewportController {
  const { elements, stage, runtime, state } = ctx;

  let showGrid = false;
  let showAxes = false;
  let showSafeFrame = false;
  let fitStageAspect = false;

  const gridHelper = new GridHelper(2000, 40, 0x475569, 0x1e293b);
  gridHelper.visible = false;
  gridHelper.userData.stageBackground = true;
  stage.scene.add(gridHelper);

  const axesHelper = new AxesHelper(250);
  axesHelper.visible = false;
  axesHelper.userData.stageBackground = true;
  stage.scene.add(axesHelper);

  const fieldVisualizer = new FieldVisualizer();
  stage.scene.add(fieldVisualizer.root);

  const fieldVizPanelController = renderFieldVisualizerControls(elements.fieldVizPanel, {
    initial: fieldVisualizer.getState(),
    capabilities: [],
    onChange(changed) {
      fieldVisualizer.setParams(changed);
      if (changed.capability !== undefined) {
        elements.fieldVisualizerSelect.value = fieldVisualizer.activeCapability;
      }
      fieldVisualizer.update(runtime, runtime.clock.t);
    },
  });

  function refreshFieldChoices(): void {
    const previous = elements.fieldVisualizerSelect.value;
    const capabilities = runtime.getFieldCapabilities();
    elements.fieldVisualizerSelect.replaceChildren();
    elements.fieldVisualizerSelect.append(new Option("Off", ""));
    for (const cap of capabilities) {
      elements.fieldVisualizerSelect.append(new Option(cap, cap));
    }
    elements.fieldVisualizerSelect.disabled = capabilities.length === 0;
    if (capabilities.includes(previous)) {
      elements.fieldVisualizerSelect.value = previous;
    } else {
      elements.fieldVisualizerSelect.value = "";
    }
    fieldVisualizer.setCapability(elements.fieldVisualizerSelect.value);
    fieldVizPanelController.sync(fieldVisualizer.getState(), capabilities);
  }

  function viewportSize(): [number, number] {
    const cell = elements.canvas.parentElement;
    const width = cell?.clientWidth ?? window.innerWidth;
    const height = cell?.clientHeight ?? window.innerHeight;
    return [Math.max(1, width), Math.max(1, height)];
  }

  function updateSafeFrameOverlay(): void {
    const [stageW, stageH] = state.baseComposition?.stage?.size ?? [1920, 1080];
    const targetAspect = stageW / Math.max(1, stageH);
    const [viewW, viewH] = viewportSize();
    const viewAspect = viewW / Math.max(1, viewH);
    let boxW = viewW;
    let boxH = viewH;
    if (viewAspect > targetAspect) {
      boxH = viewH;
      boxW = Math.round(boxH * targetAspect);
    } else {
      boxW = viewW;
      boxH = Math.round(boxW / targetAspect);
    }
    if (fitStageAspect) {
      elements.canvas.style.width = `${boxW}px`;
      elements.canvas.style.height = `${boxH}px`;
    } else {
      elements.canvas.style.width = "100%";
      elements.canvas.style.height = "100%";
    }
    elements.stageSafeFrame.hidden = !showSafeFrame;
    if (!showSafeFrame) return;
    elements.safeFrameBox.style.width = `${boxW}px`;
    elements.safeFrameBox.style.height = `${boxH}px`;
  }

  function setHelpersVisible(visible: boolean): void {
    if (!visible) {
      gridHelper.visible = false;
      axesHelper.visible = false;
      fieldVisualizer.setVisible(false);
      ctx.selection.hideForRender();
      elements.stageSafeFrame.hidden = true;
    } else {
      gridHelper.visible = showGrid;
      axesHelper.visible = showAxes;
      fieldVisualizer.setVisible(true);
      updateSafeFrameOverlay();
      ctx.selection.refresh();
    }
  }

  function toggleGrid(): void {
    showGrid = !showGrid;
    gridHelper.visible = showGrid;
    elements.toggleGridButton.setAttribute("aria-pressed", String(showGrid));
  }

  function setCleanView(enabled: boolean): void {
    document.body.classList.toggle("clean-stage", enabled);
    elements.cleanViewButton.setAttribute("aria-pressed", String(enabled));
    elements.cleanViewButton.textContent = enabled ? "Exit clean view" : "Clean view";
    elements.exitCleanViewButton.hidden = !enabled;
    updateSafeFrameOverlay();
  }

  function updateFieldVisualizer(): void {
    fieldVisualizer.update(runtime, runtime.clock.t);
  }

  window.addEventListener("resize", updateSafeFrameOverlay);

  elements.toggleGridButton.addEventListener("click", toggleGrid);
  elements.toggleAxesButton.addEventListener("click", () => {
    showAxes = !showAxes;
    axesHelper.visible = showAxes;
    elements.toggleAxesButton.setAttribute("aria-pressed", String(showAxes));
  });
  elements.toggleSafeFrameButton.addEventListener("click", () => {
    showSafeFrame = !showSafeFrame;
    elements.toggleSafeFrameButton.setAttribute("aria-pressed", String(showSafeFrame));
    updateSafeFrameOverlay();
  });
  elements.toggleFitAspectButton.addEventListener("click", () => {
    fitStageAspect = !fitStageAspect;
    elements.toggleFitAspectButton.setAttribute("aria-pressed", String(fitStageAspect));
    updateSafeFrameOverlay();
  });
  elements.fieldVisualizerSelect.addEventListener("change", () => {
    fieldVisualizer.setCapability(elements.fieldVisualizerSelect.value);
    fieldVisualizer.update(runtime, runtime.clock.t);
    fieldVizPanelController.sync(fieldVisualizer.getState(), runtime.getFieldCapabilities());
  });

  return {
    updateSafeFrameOverlay,
    setHelpersVisible,
    refreshFieldChoices,
    updateFieldVisualizer,
    toggleGrid,
    setCleanView,
  };
}
