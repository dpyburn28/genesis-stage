import type { CompositionFile, ElementTransform, OfflineTakeFile, Preset, PresetFile, RegisteredDefinition, VariationFile } from "@gen-stage/contract";
import type { CameraLookAtMode } from "@gen-stage/panel";
import type { CompositionRuntime, DefinitionRegistry, Recorder, ScorePlayback, Stage } from "@gen-stage/runtime";
import type { BrowserProjectStore } from "@gen-stage/project-store";
import type { Vector3 } from "three";
import type { CameraController } from "./camera";
import type { HistoryController } from "./history";
import type { HierarchyController } from "./hierarchy";
import type { PanelController } from "./panel";
import type { ProjectController } from "./project";
import type { RecordingController } from "./recording";
import type { ScoreEditor } from "./score-editor";
import type { ScoringController } from "./scoring";
import type { SelectionController } from "./selection";
import type { ViewportController } from "./viewport";

export function requireElement<T extends Element>(element: T | null, selector: string): T {
  if (!element) throw new Error(`Missing studio element: ${selector}`);
  return element;
}

function query<T extends Element>(selector: string): T {
  return requireElement(document.querySelector<T>(selector), selector);
}

function queryChild<T extends Element>(parent: Element, selector: string): T {
  return requireElement(parent.querySelector<T>(selector), selector);
}

export interface StudioElements {
  canvas: HTMLCanvasElement;
  controls: HTMLFormElement;
  cameraPanel: HTMLElement;
  stagePanel: HTMLElement;
  bindingsPanel: HTMLElement;
  fieldVizPanel: HTMLElement;
  panelFilterInput: HTMLInputElement;
  sceneControls: HTMLElement;
  sceneTree: HTMLElement;
  addControls: HTMLElement;
  selectionControls: HTMLElement;
  inspectorTitle: HTMLElement;
  stageSafeFrame: HTMLElement;
  safeFrameBox: HTMLElement;
  cameraToolbar: HTMLElement;
  studioToolbar: HTMLElement;
  demoSceneSelect: HTMLSelectElement;
  compositionSelect: HTMLSelectElement;
  addDefinitionSelect: HTMLSelectElement;
  addEffectDefinitionSelect: HTMLSelectElement;
  variationSelect: HTMLSelectElement;
  scoreTransport: HTMLElement;
  scoreSelect: HTMLSelectElement;
  refreshScoresButton: HTMLButtonElement;
  newScoreButton: HTMLButtonElement;
  editScoreButton: HTMLButtonElement;
  scoreEditorElement: HTMLElement;
  scoreEditorFeedback: HTMLOutputElement;
  loadScoreButton: HTMLButtonElement;
  exitScoreButton: HTMLButtonElement;
  playScoreButton: HTMLButtonElement;
  restartScoreButton: HTMLButtonElement;
  exportScoreButton: HTMLButtonElement;
  cancelExportButton: HTMLButtonElement;
  scorePosition: HTMLInputElement;
  scoreTime: HTMLOutputElement;
  recordDurationSelect: HTMLSelectElement;
  resetCameraButton: HTMLButtonElement;
  frameSceneButton: HTMLButtonElement;
  frameSelectedButton: HTMLButtonElement;
  gizmoModeButtons: HTMLButtonElement[];
  gizmoSpaceButton: HTMLButtonElement;
  deselectElementButton: HTMLButtonElement;
  toggleGridButton: HTMLButtonElement;
  toggleAxesButton: HTMLButtonElement;
  toggleSafeFrameButton: HTMLButtonElement;
  toggleFitAspectButton: HTMLButtonElement;
  fieldVisualizerSelect: HTMLSelectElement;
  saveCompositionButton: HTMLButtonElement;
  saveCompositionAsButton: HTMLButtonElement;
  undoEditButton: HTMLButtonElement;
  redoEditButton: HTMLButtonElement;
  addElementButton: HTMLButtonElement;
  addEffectButton: HTMLButtonElement;
  addRigDefinitionSelect: HTMLSelectElement;
  addRigButton: HTMLButtonElement;
  resumeCameraRigButton: HTMLButtonElement;
  createVariationButton: HTMLButtonElement;
  saveVariationButton: HTMLButtonElement;
  cleanViewButton: HTMLButtonElement;
  startRecordingButton: HTMLButtonElement;
  stopRecordingButton: HTMLButtonElement;
  projectActions: HTMLDivElement;
  projectStatus: HTMLOutputElement;
  modeIndicator: HTMLElement;
  saveStateIndicator: HTMLElement;
  saveStateText: HTMLElement;
  openProjectButton: HTMLButtonElement;
  exitCleanViewButton: HTMLButtonElement;
}

export function queryStudioElements(): StudioElements {
  const canvas = query<HTMLCanvasElement>("#stage");
  const controls = query<HTMLFormElement>("#controls");
  const cameraPanel = query<HTMLElement>("#camera-panel");
  const stagePanel = query<HTMLElement>("#stage-panel");
  const bindingsPanel = query<HTMLElement>("#bindings-panel");
  const fieldVizPanel = query<HTMLElement>("#field-viz-panel");
  const panelFilterInput = query<HTMLInputElement>("#panel-filter");
  const sceneControls = query<HTMLElement>("#scene-controls");
  const sceneTree = query<HTMLElement>("#scene-tree");
  const addControls = query<HTMLElement>("#add-controls");
  const selectionControls = query<HTMLElement>("#selection-controls");
  const inspectorTitle = query<HTMLElement>("#inspector-selection-name");
  const stageSafeFrame = query<HTMLElement>("#stage-safe-frame");
  const safeFrameBox = queryChild<HTMLElement>(stageSafeFrame, ".safe-frame-box");
  const cameraToolbar = query<HTMLElement>("#camera-controls");
  const studioToolbar = query<HTMLElement>("#studio-toolbar");
  const demoSceneSelect = query<HTMLSelectElement>("#demo-scene");
  const compositionSelect = query<HTMLSelectElement>("#composition-select");
  const addDefinitionSelect = query<HTMLSelectElement>("#add-definition");
  const addEffectDefinitionSelect = query<HTMLSelectElement>("#add-effect-definition");
  const variationSelect = query<HTMLSelectElement>("#variation-select");
  const scoreTransport = query<HTMLElement>("#score-transport");
  const scoreSelect = query<HTMLSelectElement>("#score-select");
  const refreshScoresButton = query<HTMLButtonElement>("#refresh-scores");
  const newScoreButton = query<HTMLButtonElement>("#new-score");
  const editScoreButton = query<HTMLButtonElement>("#edit-score");
  const scoreEditorElement = query<HTMLElement>("#score-editor");
  const scoreEditorFeedback = query<HTMLOutputElement>("#score-editor-feedback");
  const loadScoreButton = query<HTMLButtonElement>("#load-score");
  const exitScoreButton = query<HTMLButtonElement>("#exit-score");
  const playScoreButton = query<HTMLButtonElement>("#play-score");
  const restartScoreButton = query<HTMLButtonElement>("#restart-score");
  const exportScoreButton = query<HTMLButtonElement>("#export-score");
  const cancelExportButton = query<HTMLButtonElement>("#cancel-export");
  const scorePosition = query<HTMLInputElement>("#score-position");
  const scoreTime = query<HTMLOutputElement>("#score-time");
  const recordDurationSelect = query<HTMLSelectElement>("#record-duration");
  const resetCameraButton = queryChild<HTMLButtonElement>(cameraToolbar, "[data-camera-action='reset']");
  const frameSceneButton = queryChild<HTMLButtonElement>(cameraToolbar, "[data-camera-action='frame-scene']");
  const frameSelectedButton = queryChild<HTMLButtonElement>(cameraToolbar, "[data-camera-action='frame-selected']");
  const gizmoModeButtons = Array.from(cameraToolbar.querySelectorAll<HTMLButtonElement>("[data-gizmo-mode]"));
  const gizmoSpaceButton = query<HTMLButtonElement>("#gizmo-space");
  const deselectElementButton = query<HTMLButtonElement>("#deselect-element");
  const toggleGridButton = query<HTMLButtonElement>("#toggle-grid");
  const toggleAxesButton = query<HTMLButtonElement>("#toggle-axes");
  const toggleSafeFrameButton = query<HTMLButtonElement>("#toggle-safe-frame");
  const toggleFitAspectButton = query<HTMLButtonElement>("#toggle-fit-aspect");
  const fieldVisualizerSelect = query<HTMLSelectElement>("#field-visualizer-select");
  const saveCompositionButton = query<HTMLButtonElement>("#save-composition");
  const saveCompositionAsButton = query<HTMLButtonElement>("#save-composition-as");
  const undoEditButton = query<HTMLButtonElement>("#undo-edit");
  const redoEditButton = query<HTMLButtonElement>("#redo-edit");
  const addElementButton = query<HTMLButtonElement>("#add-element");
  const addEffectButton = query<HTMLButtonElement>("#add-effect");
  const addRigDefinitionSelect = query<HTMLSelectElement>("#add-rig-definition");
  const addRigButton = query<HTMLButtonElement>("#add-rig");
  const resumeCameraRigButton = query<HTMLButtonElement>("#resume-camera-rig");
  const createVariationButton = query<HTMLButtonElement>("#create-variation");
  const saveVariationButton = query<HTMLButtonElement>("#save-variation");
  const cleanViewButton = query<HTMLButtonElement>("#toggle-clean");
  const startRecordingButton = query<HTMLButtonElement>("#start-recording");
  const stopRecordingButton = query<HTMLButtonElement>("#stop-recording");
  const projectActions = query<HTMLDivElement>("#project-actions");
  const projectStatus = query<HTMLOutputElement>("#project-status");
  const modeIndicator = query<HTMLElement>("#mode-indicator");
  const saveStateIndicator = query<HTMLElement>("#save-state");
  const saveStateText = query<HTMLElement>("#save-state-text");
  const openProjectButton = query<HTMLButtonElement>("#open-project");
  const exitCleanViewButton = query<HTMLButtonElement>("#exit-clean-view");

  for (const overlay of [controls, cameraToolbar, studioToolbar, projectActions, scoreEditorElement]) {
    overlay.addEventListener("pointerdown", (event) => event.stopPropagation());
    overlay.addEventListener("wheel", (event) => event.stopPropagation(), { passive: true });
  }

  return {
    canvas,
    controls,
    cameraPanel,
    stagePanel,
    bindingsPanel,
    fieldVizPanel,
    panelFilterInput,
    sceneControls,
    sceneTree,
    addControls,
    selectionControls,
    inspectorTitle,
    stageSafeFrame,
    safeFrameBox,
    cameraToolbar,
    studioToolbar,
    demoSceneSelect,
    compositionSelect,
    addDefinitionSelect,
    addEffectDefinitionSelect,
    variationSelect,
    scoreTransport,
    scoreSelect,
    refreshScoresButton,
    newScoreButton,
    editScoreButton,
    scoreEditorElement,
    scoreEditorFeedback,
    loadScoreButton,
    exitScoreButton,
    playScoreButton,
    restartScoreButton,
    exportScoreButton,
    cancelExportButton,
    scorePosition,
    scoreTime,
    recordDurationSelect,
    resetCameraButton,
    frameSceneButton,
    frameSelectedButton,
    gizmoModeButtons,
    gizmoSpaceButton,
    deselectElementButton,
    toggleGridButton,
    toggleAxesButton,
    toggleSafeFrameButton,
    toggleFitAspectButton,
    fieldVisualizerSelect,
    saveCompositionButton,
    saveCompositionAsButton,
    undoEditButton,
    redoEditButton,
    addElementButton,
    addEffectButton,
    addRigDefinitionSelect,
    addRigButton,
    resumeCameraRigButton,
    createVariationButton,
    saveVariationButton,
    cleanViewButton,
    startRecordingButton,
    stopRecordingButton,
    projectActions,
    projectStatus,
    modeIndicator,
    saveStateIndicator,
    saveStateText,
    openProjectButton,
    exitCleanViewButton,
  };
}

export type StudioSelection =
  | { kind: "element"; id: string }
  | { kind: "layer"; elementId: string; layerId: string }
  | { kind: "effect"; id: string }
  | { kind: "rig"; id: string };

export class StudioState {
  composition!: CompositionFile;
  baseComposition!: CompositionFile;
  compositionPath = "";
  activeVariation: VariationFile | undefined;
  variationPath = "";
  lastCompositionJson = "";
  reloadTimer: number | undefined;
  saveTimer: number | undefined;
  variationSaveTimer: number | undefined;
  savingComposition = false;
  savingVariation = false;
  recordingTimer: number | undefined;
  recorder: Recorder | undefined;
  recordingStarting = false;
  recordingStartedAt = 0;
  projectOpen = false;
  legacyPanels = false;
  projectPresets: PresetFile[] = [];
  scorePlayer: ScorePlayback | undefined;
  scoreBusy = false;
  scoreSeeking = false;
  scorePlaying = false;
  scoreWantedTime = 0;
  scoreSeekAbort: AbortController | undefined;
  lastScoreWarnings = "";
  scoreInputs: OfflineTakeFile["inputs"] | undefined;
  scoreInitialTarget: Vector3 | undefined;
  scoreEditor: ScoreEditor | undefined;
  previewingDraft = false;
  openingScoreProject = false;
  offlineAbort: AbortController | undefined;
  offlineFinalizing = false;
  scoreDisabledControls = new Map<HTMLButtonElement | HTMLSelectElement, boolean>();
  elementScaleLocks = new Map<string, boolean>();
  elementTransformSyncs = new Map<string, (value: ElementTransform) => void>();
  panelCollapsed = new Map<string, boolean>();
  elementVisibility = new Map<string, boolean>();
  selectedElementId: string | undefined;
  selection: StudioSelection | undefined;
  gizmoMode: "translate" | "rotate" | "scale" = "translate";
  gizmoSpace: "world" | "local" = "world";
  cameraLookAtMode: CameraLookAtMode = "point";
  cameraLookAtElementId = "";
  limitAzimuth = false;
  minAzimuthDeg = -180;
  maxAzimuthDeg = 180;
}

export interface StudioContext {
  elements: StudioElements;
  registry: DefinitionRegistry;
  stage: Stage;
  runtime: CompositionRuntime;
  store: BrowserProjectStore;
  definitions: readonly RegisteredDefinition[];
  shippedPresets: Preset[];
  state: StudioState;
  camera: CameraController;
  history: HistoryController;
  selection: SelectionController;
  viewport: ViewportController;
  panel: PanelController;
  hierarchy: HierarchyController;
  project: ProjectController;
  scoring: ScoringController;
  recording: RecordingController;
}

export function projectId(id: string): string {
  if (!id || id === "." || id === ".." || id.includes("/") || id.includes("\\")) {
    throw new Error(`Invalid project file id "${id}"`);
  }
  return id;
}
