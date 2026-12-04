import { CompositionRuntime, DefinitionRegistry, PerformanceClock, ScoreEvaluator, ScorePlayback, Stage, lfoModulator, recordScore } from "@gen-stage/runtime";
import { fieldWind } from "@gen-stage/field-wind";
import { fieldTurbulence } from "@gen-stage/field-turbulence";
import { fieldDensity } from "@gen-stage/field-density";
import { terrain } from "@gen-stage/bundle-terrain";
import { sun } from "@gen-stage/bundle-sun";
import { skyDesert, skyTemperate } from "@gen-stage/generator-sky";
import { skyAtmosphere } from "@gen-stage/generator-sky-atmosphere";
import { scatter } from "@gen-stage/generator-scatter";
import { grass, windSway } from "@gen-stage/generator-grass";
import { wildflowers } from "@gen-stage/generator-wildflowers";
import { rain } from "@gen-stage/generator-rain";
import { fireflies } from "@gen-stage/generator-fireflies";
import { fogBanks } from "@gen-stage/generator-fog-banks";
import { waterOcean } from "@gen-stage/generator-water-ocean";
import { rockFormations } from "@gen-stage/generator-rock-formations";
import { flockingBirds } from "@gen-stage/generator-flocking-birds";
import { tree } from "@gen-stage/generator-tree";
import { orbitDots } from "@gen-stage/generator-orbit-dots";
import { sproutPatch } from "@gen-stage/generator-sprout-patch";
import { dither } from "@gen-stage/effect-dither";
import { datamosh } from "@gen-stage/effect-datamosh";
import { colorGrade } from "@gen-stage/effect-color-grade";
import { bloom } from "@gen-stage/effect-bloom";
import { orbitRig } from "@gen-stage/rig-orbit";
import { pathRig } from "@gen-stage/rig-path";
import { driftRig } from "@gen-stage/rig-drift";
import { threePointRig } from "@gen-stage/rig-three-point";
import { ambientHemiRig } from "@gen-stage/rig-ambient-hemi";
import { noiseModulator } from "@gen-stage/modulator-noise";
import { envelopeModulator } from "@gen-stage/modulator-envelope";
import { snowLayer } from "@gen-stage/layer-snow";
import { emissivePulseLayer } from "@gen-stage/layer-emissive-pulse";
import { colorTintLayer } from "@gen-stage/layer-color-tint";
import { sand } from "@gen-stage/simulation-sand";
import { renderBindingsControls, renderCameraControls, renderFieldVisualizerControls, renderPanel, renderStageControls } from "@gen-stage/panel";
import type { BindingTargetOption, CameraConstraints, CameraLookAtMode, CameraState, ModulatorOption } from "@gen-stage/panel";
import { createProjectStore } from "./desktop-store";
import type { Recorder, RecorderOutput } from "@gen-stage/runtime";
import {
  assertScoreFile,
  compactCompositionCamera,
  compactElementTransform,
  DEFAULT_COMPOSITION_CAMERA,
  resolveCompositionCamera,
  resolveElementTransform,
  resolveParams,
  resolveVariation,
} from "@gen-stage/contract";
import type {
  CompositionCamera,
  CompositionFile,
  ElementTransform,
  OfflineTakeFile,
  Preset,
  PresetFile,
  RegisteredDefinition,
  Schema,
  ScoreFile,
  TakeFile,
  VariationFile,
} from "@gen-stage/contract";
import { AxesHelper, Box3, BoxHelper, Color, Euler, GridHelper, Group, MathUtils, Raycaster, REVISION, Sphere, Vector2, Vector3, type Object3D } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { LIVE_RECORDING_MIME, LiveCanvasRecorder } from "./live-recorder";
import { colorGain, feedbackTrail } from "./effects";
import { FieldVisualizer } from "./field-visualizer";
import { ScoreEditor, scoreEntries, scoreTargets } from "./score-editor";
import { confirmAction, promptText } from "./studio-dialog";
import "./style.css";

function requireElement<T extends Element>(element: T | null, selector: string): T {
  if (!element) throw new Error(`Missing studio element: ${selector}`);
  return element;
}

const canvas = requireElement(document.querySelector<HTMLCanvasElement>("#stage"), "#stage");
const controls = requireElement(document.querySelector<HTMLFormElement>("#controls"), "#controls");
const cameraPanel = requireElement(document.querySelector<HTMLElement>("#camera-panel"), "#camera-panel");
const stagePanel = requireElement(document.querySelector<HTMLElement>("#stage-panel"), "#stage-panel");
const bindingsPanel = requireElement(document.querySelector<HTMLElement>("#bindings-panel"), "#bindings-panel");
const fieldVizPanel = requireElement(document.querySelector<HTMLElement>("#field-viz-panel"), "#field-viz-panel");
const panelFilterInput = requireElement(document.querySelector<HTMLInputElement>("#panel-filter"), "#panel-filter");
const sceneControls = requireElement(document.querySelector<HTMLElement>("#scene-controls"), "#scene-controls");
const stageSafeFrame = requireElement(document.querySelector<HTMLElement>("#stage-safe-frame"), "#stage-safe-frame");
const safeFrameBox = requireElement(stageSafeFrame.querySelector<HTMLElement>(".safe-frame-box"), ".safe-frame-box");
const cameraToolbar = requireElement(document.querySelector<HTMLElement>("#camera-controls"), "#camera-controls");
const studioToolbar = requireElement(document.querySelector<HTMLElement>("#studio-toolbar"), "#studio-toolbar");
const demoSceneSelect = requireElement(document.querySelector<HTMLSelectElement>("#demo-scene"), "#demo-scene");
const compositionSelect = requireElement(document.querySelector<HTMLSelectElement>("#composition-select"), "#composition-select");
const addDefinitionSelect = requireElement(document.querySelector<HTMLSelectElement>("#add-definition"), "#add-definition");
const addEffectDefinitionSelect = requireElement(document.querySelector<HTMLSelectElement>("#add-effect-definition"), "#add-effect-definition");
const variationSelect = requireElement(document.querySelector<HTMLSelectElement>("#variation-select"), "#variation-select");
const scoreTransport = requireElement(document.querySelector<HTMLElement>("#score-transport"), "#score-transport");
const scoreSelect = requireElement(document.querySelector<HTMLSelectElement>("#score-select"), "#score-select");
const refreshScoresButton = requireElement(document.querySelector<HTMLButtonElement>("#refresh-scores"), "#refresh-scores");
const newScoreButton = requireElement(document.querySelector<HTMLButtonElement>("#new-score"), "#new-score");
const editScoreButton = requireElement(document.querySelector<HTMLButtonElement>("#edit-score"), "#edit-score");
const scoreEditorElement = requireElement(document.querySelector<HTMLElement>("#score-editor"), "#score-editor");
const scoreEditorFeedback = requireElement(document.querySelector<HTMLOutputElement>("#score-editor-feedback"), "#score-editor-feedback");
const loadScoreButton = requireElement(document.querySelector<HTMLButtonElement>("#load-score"), "#load-score");
const exitScoreButton = requireElement(document.querySelector<HTMLButtonElement>("#exit-score"), "#exit-score");
const playScoreButton = requireElement(document.querySelector<HTMLButtonElement>("#play-score"), "#play-score");
const restartScoreButton = requireElement(document.querySelector<HTMLButtonElement>("#restart-score"), "#restart-score");
const exportScoreButton = requireElement(document.querySelector<HTMLButtonElement>("#export-score"), "#export-score");
const cancelExportButton = requireElement(document.querySelector<HTMLButtonElement>("#cancel-export"), "#cancel-export");
const scorePosition = requireElement(document.querySelector<HTMLInputElement>("#score-position"), "#score-position");
const scoreTime = requireElement(document.querySelector<HTMLOutputElement>("#score-time"), "#score-time");
const recordDurationSelect = requireElement(document.querySelector<HTMLSelectElement>("#record-duration"), "#record-duration");
const resetCameraButton = requireElement(
  cameraToolbar.querySelector<HTMLButtonElement>("[data-camera-action='reset']"),
  "reset camera",
);
const frameSceneButton = requireElement(
  cameraToolbar.querySelector<HTMLButtonElement>("[data-camera-action='frame-scene']"),
  "frame scene",
);
const frameSelectedButton = requireElement(
  cameraToolbar.querySelector<HTMLButtonElement>("[data-camera-action='frame-selected']"),
  "frame selected",
);
const gizmoModeButtons = Array.from(
  cameraToolbar.querySelectorAll<HTMLButtonElement>("[data-gizmo-mode]"),
);
const gizmoSpaceButton = requireElement(document.querySelector<HTMLButtonElement>("#gizmo-space"), "#gizmo-space");
const deselectElementButton = requireElement(document.querySelector<HTMLButtonElement>("#deselect-element"), "#deselect-element");
const toggleGridButton = requireElement(document.querySelector<HTMLButtonElement>("#toggle-grid"), "#toggle-grid");
const toggleAxesButton = requireElement(document.querySelector<HTMLButtonElement>("#toggle-axes"), "#toggle-axes");
const toggleSafeFrameButton = requireElement(document.querySelector<HTMLButtonElement>("#toggle-safe-frame"), "#toggle-safe-frame");
const toggleFitAspectButton = requireElement(document.querySelector<HTMLButtonElement>("#toggle-fit-aspect"), "#toggle-fit-aspect");
const fieldVisualizerSelect = requireElement(document.querySelector<HTMLSelectElement>("#field-visualizer-select"), "#field-visualizer-select");
const saveCompositionButton = requireElement(document.querySelector<HTMLButtonElement>("#save-composition"), "#save-composition");
const saveCompositionAsButton = requireElement(document.querySelector<HTMLButtonElement>("#save-composition-as"), "#save-composition-as");
const undoEditButton = requireElement(document.querySelector<HTMLButtonElement>("#undo-edit"), "#undo-edit");
const redoEditButton = requireElement(document.querySelector<HTMLButtonElement>("#redo-edit"), "#redo-edit");
const addElementButton = requireElement(document.querySelector<HTMLButtonElement>("#add-element"), "#add-element");
const addEffectButton = requireElement(document.querySelector<HTMLButtonElement>("#add-effect"), "#add-effect");
const addRigDefinitionSelect = requireElement(document.querySelector<HTMLSelectElement>("#add-rig-definition"), "#add-rig-definition");
const addRigButton = requireElement(document.querySelector<HTMLButtonElement>("#add-rig"), "#add-rig");
const resumeCameraRigButton = requireElement(document.querySelector<HTMLButtonElement>("#resume-camera-rig"), "#resume-camera-rig");
const createVariationButton = requireElement(document.querySelector<HTMLButtonElement>("#create-variation"), "#create-variation");
const saveVariationButton = requireElement(document.querySelector<HTMLButtonElement>("#save-variation"), "#save-variation");
const cleanViewButton = requireElement(document.querySelector<HTMLButtonElement>("#toggle-clean"), "#toggle-clean");
const startRecordingButton = requireElement(document.querySelector<HTMLButtonElement>("#start-recording"), "#start-recording");
const stopRecordingButton = requireElement(document.querySelector<HTMLButtonElement>("#stop-recording"), "#stop-recording");

const registry = new DefinitionRegistry();
registry.register(fieldWind);
registry.register(fieldTurbulence);
registry.register(fieldDensity);
registry.register(terrain);
registry.register(sun);
registry.register(skyTemperate);
registry.register(skyDesert);
registry.register(skyAtmosphere);
registry.register(scatter);
registry.register(grass);
registry.register(windSway);
registry.register(snowLayer);
registry.register(emissivePulseLayer);
registry.register(colorTintLayer);
registry.register(wildflowers);
registry.register(rain);
registry.register(fireflies);
registry.register(fogBanks);
registry.register(waterOcean);
registry.register(rockFormations);
registry.register(flockingBirds);
registry.register(tree);
registry.register(orbitDots);
registry.register(sproutPatch);
registry.register(colorGain);
registry.register(feedbackTrail);
registry.register(dither);
registry.register(datamosh);
registry.register(colorGrade);
registry.register(bloom);
registry.register(lfoModulator);
registry.register(noiseModulator);
registry.register(envelopeModulator);
registry.register(orbitRig);
registry.register(pathRig);
registry.register(driftRig);
registry.register(threePointRig);
registry.register(ambientHemiRig);
registry.register(sand);
const stage = new Stage(canvas, [1920, 1080]);
stage.scene.background = new Color("#111827");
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
const runtime = new CompositionRuntime(
  registry,
  stage.scene,
  stage.camera,
  stage.renderer,
);
const shippedPresets: Preset[] = [
  ...(fieldWind.presets ?? []),
  ...(fieldTurbulence.presets ?? []),
  ...(fieldDensity.presets ?? []),
  ...(terrain.presets ?? []),
  ...(sun.presets ?? []),
  ...(skyTemperate.presets ?? []),
  ...(skyDesert.presets ?? []),
  ...(skyAtmosphere.presets ?? []),
  ...(scatter.presets ?? []),
  ...(grass.presets ?? []),
  ...(windSway.presets ?? []),
  ...(wildflowers.presets ?? []),
  ...(rain.presets ?? []),
  ...(fireflies.presets ?? []),
  ...(fogBanks.presets ?? []),
  ...(waterOcean.presets ?? []),
  ...(rockFormations.presets ?? []),
  ...(flockingBirds.presets ?? []),
  ...(tree.presets ?? []),
  ...(colorGrade.presets ?? []),
  ...(bloom.presets ?? []),
];

const store = createProjectStore();
let projectPresets: PresetFile[] = [];
const projectActions = requireElement(document.querySelector<HTMLDivElement>("#project-actions"), "#project-actions");
const projectStatus = requireElement(document.querySelector<HTMLOutputElement>("#project-status"), "#project-status");
const openProjectButton = requireElement(document.querySelector<HTMLButtonElement>("#open-project"), "#open-project");
const exitCleanViewButton = requireElement(
  document.querySelector<HTMLButtonElement>("#exit-clean-view"),
  "#exit-clean-view",
);

for (const overlay of [controls, cameraToolbar, studioToolbar, projectActions, scoreEditorElement]) {
  overlay.addEventListener("pointerdown", (event) => event.stopPropagation());
  overlay.addEventListener("wheel", (event) => event.stopPropagation(), { passive: true });
}

let composition: CompositionFile;
let baseComposition: CompositionFile;
let compositionPath = "";
let activeVariation: VariationFile | undefined;
let variationPath = "";
let lastCompositionJson = "";
let reloadTimer: number | undefined;
let saveTimer: number | undefined;
let variationSaveTimer: number | undefined;
let recordingTimer: number | undefined;
let recorder: Recorder | undefined;
let recordingStarting = false;
let projectOpen = false;
let scorePlayer: ScorePlayback | undefined;
let scoreBusy = false;
let scoreSeeking = false;
let scorePlaying = false;
let scoreWantedTime = 0;
let scoreSeekAbort: AbortController | undefined;
let lastScoreWarnings = "";
let scoreInputs: OfflineTakeFile["inputs"] | undefined;
let scoreInitialTarget: Vector3 | undefined;
let scoreEditor: ScoreEditor | undefined;
let previewingDraft = false;
let openingScoreProject = false;
let offlineAbort: AbortController | undefined;
let offlineFinalizing = false;
const scoreDisabledControls = new Map<HTMLButtonElement | HTMLSelectElement, boolean>();
const elementScaleLocks = new Map<string, boolean>();
const elementTransformSyncs = new Map<string, (value: ElementTransform) => void>();
const panelCollapsed = new Map<string, boolean>();
const elementVisibility = new Map<string, boolean>();
const history: Array<{ composition: CompositionFile; label: string; coalesceKey?: string; at: number }> = [];
let historyIndex = -1;
let applyingHistory = false;
function updateHistoryButtons(): void {
  const locked = Boolean(activeVariation || scorePlayer || scoreBusy || scoreEditor || recorder || recordingStarting || offlineAbort);
  undoEditButton.disabled = locked || historyIndex <= 0;
  redoEditButton.disabled = locked || historyIndex < 0 || historyIndex >= history.length - 1;
}

function resetHistory(label = "Initial"): void {
  if (!baseComposition) return;
  history.length = 0;
  history.push({ composition: structuredClone(baseComposition), label, at: performance.now() });
  historyIndex = 0;
  updateHistoryButtons();
}

function commitHistory(label: string, coalesceKey?: string): void {
  if (applyingHistory || !baseComposition || activeVariation || scorePlayer || scoreBusy) return;
  const now = performance.now();
  history.length = historyIndex + 1;
  const last = history[historyIndex];
  if (coalesceKey && last?.coalesceKey === coalesceKey && now - last.at < 600) {
    history[historyIndex] = { composition: structuredClone(baseComposition), label, coalesceKey, at: now };
  } else {
    history.push({ composition: structuredClone(baseComposition), label, coalesceKey, at: now });
    if (history.length > 50) history.shift();
    historyIndex = history.length - 1;
  }
  updateHistoryButtons();
}

function undoEdit(): void {
  if (activeVariation || scorePlayer || scoreBusy || scoreEditor || historyIndex <= 0) return;
  const currentLabel = history[historyIndex]?.label ?? "edit";
  historyIndex -= 1;
  applyingHistory = true;
  try {
    if (applyBaseComposition(history[historyIndex].composition, compositionPath, false)) {
      if (projectOpen) scheduleCompositionSave();
      status(`Undid ${currentLabel}`);
    }
  } finally {
    applyingHistory = false;
    updateHistoryButtons();
  }
}

function redoEdit(): void {
  if (activeVariation || scorePlayer || scoreBusy || scoreEditor || historyIndex < 0 || historyIndex >= history.length - 1) return;
  historyIndex += 1;
  const nextEntry = history[historyIndex];
  applyingHistory = true;
  try {
    if (applyBaseComposition(nextEntry.composition, compositionPath, false)) {
      if (projectOpen) scheduleCompositionSave();
      status(`Redid ${nextEntry.label}`);
    }
  } finally {
    applyingHistory = false;
    updateHistoryButtons();
  }
}

function applyPanelFilter(): void {
  const query = panelFilterInput.value.trim().toLowerCase();
  for (const panel of sceneControls.querySelectorAll<HTMLElement>(".control-panel")) {
    if (panel.classList.contains("control-panel-layer")) continue;
    if (!query) {
      panel.hidden = false;
      continue;
    }
    const id = panel.dataset.elementId ?? panel.dataset.effectId ?? panel.dataset.rigId ?? "";
    const heading = panel.querySelector("h3")?.textContent ?? "";
    panel.hidden = !id.toLowerCase().includes(query) && !heading.toLowerCase().includes(query);
  }
}

let selectedElementId: string | undefined;
let gizmoMode: "translate" | "rotate" | "scale" = "translate";
let gizmoSpace: "world" | "local" = "world";

const selectionBox = new BoxHelper(new Group(), 0x60a5fa);
selectionBox.visible = false;
selectionBox.userData.stageBackground = true;
stage.scene.add(selectionBox);

const transformControls = new TransformControls(stage.camera, stage.renderer.domElement);
transformControls.setMode(gizmoMode);
transformControls.setSpace(gizmoSpace);
const transformGizmoHelper = transformControls.getHelper();
transformGizmoHelper.userData.stageBackground = true;
transformGizmoHelper.traverse((child) => {
  child.userData.stageBackground = true;
});
stage.scene.add(transformGizmoHelper);

const raycaster = new Raycaster();
const pointerNdc = new Vector2();
let pointerDownPos: { x: number; y: number } | undefined;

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

const fieldVizPanelController = renderFieldVisualizerControls(fieldVizPanel, {
  initial: fieldVisualizer.getState(),
  capabilities: [],
  onChange(changed) {
    fieldVisualizer.setParams(changed);
    if (changed.capability !== undefined) {
      fieldVisualizerSelect.value = fieldVisualizer.activeCapability;
    }
    fieldVisualizer.update(runtime, runtime.clock.t);
  },
});

function refreshFieldVisualizerChoices(): void {
  const previous = fieldVisualizerSelect.value;
  const capabilities = runtime.getFieldCapabilities();
  fieldVisualizerSelect.replaceChildren();
  fieldVisualizerSelect.append(new Option("Off", ""));
  for (const cap of capabilities) {
    fieldVisualizerSelect.append(new Option(cap, cap));
  }
  fieldVisualizerSelect.disabled = capabilities.length === 0;
  if (capabilities.includes(previous)) {
    fieldVisualizerSelect.value = previous;
  } else {
    fieldVisualizerSelect.value = "";
  }
  fieldVisualizer.setCapability(fieldVisualizerSelect.value);
  fieldVizPanelController.sync(fieldVisualizer.getState(), capabilities);
}

function updateSafeFrameOverlay(): void {
  const [stageW, stageH] = baseComposition?.stage?.size ?? [1920, 1080];
  const targetAspect = stageW / Math.max(1, stageH);
  const viewW = window.innerWidth;
  const viewH = window.innerHeight;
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
    canvas.style.width = `${boxW}px`;
    canvas.style.height = `${boxH}px`;
  } else {
    canvas.style.width = "100vw";
    canvas.style.height = "100vh";
  }
  stageSafeFrame.hidden = !showSafeFrame;
  if (!showSafeFrame) return;
  safeFrameBox.style.width = `${boxW}px`;
  safeFrameBox.style.height = `${boxH}px`;
}

window.addEventListener("resize", updateSafeFrameOverlay);

function setHelpersVisibleForRender(visible: boolean): void {
  if (!visible) {
    gridHelper.visible = false;
    axesHelper.visible = false;
    selectionBox.visible = false;
    fieldVisualizer.setVisible(false);
    transformControls.detach();
    stageSafeFrame.hidden = true;
  } else {
    gridHelper.visible = showGrid;
    axesHelper.visible = showAxes;
    fieldVisualizer.setVisible(true);
    updateSafeFrameOverlay();
    refreshSelectionHelpers();
  }
}
const demoSceneFiles = {
  m5: "/composition.json",
  "dynamic-sky": "/dynamic-sky-composition.json",
  "night-sky": "/night-sky-composition.json",
  grass: "/grass-composition.json",
  wildflowers: "/wildflowers-composition.json",
  rain: "/rain-composition.json",
  fireflies: "/fireflies-composition.json",
  fog: "/fog-composition.json",
  water: "/water-composition.json",
  rocks: "/rocks-circle-composition.json",
  "rocks-desert": "/rocks-desert-composition.json",
  birds: "/birds-composition.json",
  desert: "/desert-composition.json",
  "desert-sand": "/desert-sand-composition.json",
  effects: "/effect-composition.json",
  "guide-trial": "/guide-trial-composition.json",
} as const;

const sampleScores: Record<string, { title: string; score: string; composition: string }> = {
  sample: { title: "Wind study", score: "/score.json", composition: "/composition.json" },
  "sample-sky": { title: "Sky study", score: "/sky-score.json", composition: "/dynamic-sky-composition.json" },
  "sample-sand": { title: "Sand study", score: "/sand-score.json", composition: "/desert-sand-composition.json" },
  "sample-rain": { title: "Rain study", score: "/rain-score.json", composition: "/rain-composition.json" },
  "sample-fireflies": { title: "Firefly study", score: "/fireflies-score.json", composition: "/fireflies-composition.json" },
  "sample-fog": { title: "Fog drift study", score: "/fog-score.json", composition: "/fog-composition.json" },
  "sample-water": { title: "Water study", score: "/water-score.json", composition: "/water-composition.json" },
  "sample-birds": { title: "Bird flight", score: "/birds-score.json", composition: "/birds-composition.json" },
};

function status(message: string): void {
  projectStatus.textContent = message;
}

async function writeActiveComposition(): Promise<void> {
  if (!projectOpen) {
    status("Open a project folder before saving this composition.");
    return;
  }
  if (!baseComposition || !compositionPath) {
    status("No saved composition is selected.");
    return;
  }
  const snapshot = structuredClone(baseComposition);
  try {
    snapshot.modified = new Date().toISOString();
    await store.writeJson(compositionPath, snapshot);
    if (snapshot.id === baseComposition.id) {
      baseComposition.modified = snapshot.modified;
      lastCompositionJson = JSON.stringify(baseComposition);
    }
    status(`Saved ${snapshot.title}`);
  } catch (error) {
    status(error instanceof Error ? error.message : "Could not save composition");
  }
}

function scheduleCompositionSave(): void {
  if (!projectOpen || activeVariation) return;
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  const snapshot = structuredClone(baseComposition);
  const path = compositionPath;
  saveTimer = window.setTimeout(() => {
    snapshot.modified = new Date().toISOString();
    void store.writeJson(path, snapshot).then(() => {
      if (snapshot.id === baseComposition.id && path === compositionPath) {
        baseComposition.modified = snapshot.modified;
        lastCompositionJson = JSON.stringify(baseComposition);
      }
      status(`Saved ${snapshot.title}`);
    }).catch((error: unknown) => {
      status(error instanceof Error ? error.message : "Could not save composition");
    });
  }, 250);
}

async function writeActiveVariation(): Promise<void> {
  if (!projectOpen) {
    status("Open a project folder before saving a variation.");
    return;
  }
  if (!activeVariation || !variationPath) {
    status("Select or create a variation before saving it.");
    return;
  }
  const snapshot = structuredClone(activeVariation);
  const path = variationPath;
  try {
    snapshot.modified = new Date().toISOString();
    await store.writeJson(path, snapshot);
    if (activeVariation?.id === snapshot.id && variationPath === path) {
      activeVariation.modified = snapshot.modified;
    }
    status(`Saved variation ${snapshot.title}`);
  } catch (error) {
    status(error instanceof Error ? error.message : "Could not save variation");
  }
}

function scheduleVariationSave(): void {
  if (!projectOpen || !activeVariation) return;
  if (variationSaveTimer !== undefined) window.clearTimeout(variationSaveTimer);
  const snapshot = structuredClone(activeVariation);
  const path = variationPath;
  variationSaveTimer = window.setTimeout(() => {
    snapshot.modified = new Date().toISOString();
    void store.writeJson(path, snapshot).then(() => {
      if (activeVariation?.id === snapshot.id && variationPath === path) {
        activeVariation.modified = snapshot.modified;
      }
      status(`Saved variation ${snapshot.title}`);
    }).catch((error: unknown) => {
      status(error instanceof Error ? error.message : "Could not save variation");
    });
  }, 250);
}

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

function setDemoCamera(sceneId: keyof typeof demoSceneFiles): void {
  const views = {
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
  const def = registry.get(definitionId);
  if (!def || "members" in def || def.role !== "rig") return false;
  return (def.rigKind ?? "camera") === "camera";
}

function rigConfigured(): boolean {
  const rigs = (scoreInputs?.composition ?? baseComposition)?.rigs ?? [];
  return rigs.some((rig) => isCameraRigDefinition(rig.definition));
}

function syncRigTarget(): void {
  const target = runtime.cameraRigTarget;
  if (target) cameraControls.target.set(...target);
  else if (scorePlayer && scoreInitialTarget) cameraControls.target.copy(scoreInitialTarget);
}

let cameraLookAtMode: CameraLookAtMode = "point";
let cameraLookAtElementId = "";
let limitAzimuth = false;
let minAzimuthDeg = -180;
let maxAzimuthDeg = 180;
const cameraEuler = new Euler(0, 0, 0, "YXZ");
const cameraForward = new Vector3();
const defaultCameraView = {
  position: initialCameraPosition.clone(),
  target: initialCameraTarget.clone(),
  fov: initialCameraFov,
};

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
    lookAtMode: cameraLookAtMode,
    lookAtPoint: target ? [...target] : [cameraControls.target.x, cameraControls.target.y, cameraControls.target.z],
    lookAtElementId: cameraLookAtElementId,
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
      limitAzimuth,
      minAzimuthAngle: minAzimuthDeg,
      maxAzimuthAngle: maxAzimuthDeg,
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
  if (changed.limitAzimuth !== undefined) limitAzimuth = changed.limitAzimuth;
  if (changed.minAzimuthAngle !== undefined) minAzimuthDeg = MathUtils.clamp(changed.minAzimuthAngle, -180, 180);
  if (changed.maxAzimuthAngle !== undefined) maxAzimuthDeg = MathUtils.clamp(changed.maxAzimuthAngle, -180, 180);
  if (minAzimuthDeg > maxAzimuthDeg) {
    if (changed.minAzimuthAngle !== undefined) maxAzimuthDeg = minAzimuthDeg;
    else minAzimuthDeg = maxAzimuthDeg;
  }
  cameraControls.minAzimuthAngle = limitAzimuth ? MathUtils.degToRad(minAzimuthDeg) : -Infinity;
  cameraControls.maxAzimuthAngle = limitAzimuth ? MathUtils.degToRad(maxAzimuthDeg) : Infinity;
  if (changed.enableDamping !== undefined) cameraControls.enableDamping = changed.enableDamping;
  if (changed.dampingFactor !== undefined && changed.dampingFactor > 0) {
    cameraControls.dampingFactor = MathUtils.clamp(changed.dampingFactor, 0.01, 1);
  }
  if (changed.enablePan !== undefined) cameraControls.enablePan = changed.enablePan;
  if (changed.enableZoom !== undefined) cameraControls.enableZoom = changed.enableZoom;
  if (changed.enableRotate !== undefined) cameraControls.enableRotate = changed.enableRotate;
  if (cameraLookAtMode !== "none" && (!rigConfigured() || runtime.rigPaused)) {
    cameraControls.update();
  }
}

function applyLookAtElementTarget(): void {
  if (cameraLookAtMode !== "element" || !cameraLookAtElementId) return;
  const center = runtime.getElementWorldCenter(cameraLookAtElementId);
  if (!center) return;
  if (rigConfigured() && !runtime.rigPaused) {
    runtime.setCameraRigTarget(center);
  } else {
    cameraControls.target.set(center[0], center[1], center[2]);
  }
}

const cameraPanelController = renderCameraControls(cameraPanel, {
  initial: readCameraState(),
  onPositionChange(position) {
    pauseCameraRig();
    stage.camera.position.set(position[0], position[1], position[2]);
    if (cameraLookAtMode !== "none") {
      stage.camera.lookAt(cameraControls.target);
      cameraControls.update();
    }
    syncCameraPanel();
    persistCameraToComposition();
  },
  onRotationChange(rotation) {
    pauseCameraRig();
    cameraLookAtMode = "none";
    stage.camera.rotation.set(
      MathUtils.degToRad(rotation[0]),
      MathUtils.degToRad(rotation[1]),
      MathUtils.degToRad(rotation[2]),
      "YXZ",
    );
    const distance = Math.max(1, stage.camera.position.distanceTo(cameraControls.target));
    cameraForward.set(0, 0, -1).applyQuaternion(stage.camera.quaternion);
    cameraControls.target.copy(stage.camera.position).addScaledVector(cameraForward, distance);
    syncCameraPanel();
    persistCameraToComposition();
  },
  onLookAtModeChange(mode) {
    cameraLookAtMode = mode;
    if (mode === "none") {
      pauseCameraRig();
    } else if (mode === "element") {
      if (!cameraLookAtElementId) {
        cameraLookAtElementId = runtime.getRenderableElementIds()[0] ?? "";
      }
      applyLookAtElementTarget();
      if (!rigConfigured() || runtime.rigPaused) cameraControls.update();
    } else if (!rigConfigured() || runtime.rigPaused) {
      cameraControls.update();
    }
    syncCameraPanel();
    persistCameraToComposition();
  },
  onLookAtPointChange(point) {
    cameraLookAtMode = "point";
    if (rigConfigured() && !runtime.rigPaused) {
      if (!runtime.setCameraRigTarget(point)) pauseCameraRig();
    }
    cameraControls.target.set(point[0], point[1], point[2]);
    if (!rigConfigured() || runtime.rigPaused) cameraControls.update();
    syncCameraPanel();
    persistCameraToComposition();
  },
  onLookAtElementChange(elementId) {
    cameraLookAtElementId = elementId;
    cameraLookAtMode = "element";
    applyLookAtElementTarget();
    if (!rigConfigured() || runtime.rigPaused) cameraControls.update();
    syncCameraPanel();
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
    syncCameraPanel();
    persistCameraToComposition();
  },
  onConstraintsChange(changed) {
    applyCameraConstraints(changed);
    syncCameraPanel();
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

  cameraLookAtMode = resolved.lookAt.mode;
  cameraLookAtElementId = resolved.lookAt.elementId;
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
  if (!baseComposition || activeVariation || scorePlayer || scoreBusy) return;
  const state = readCameraState();
  const compacted = compactCompositionCamera({
    position: state.position,
    rotation: state.rotation,
    lookAt: {
      mode: state.lookAtMode,
      point: state.lookAtPoint,
      elementId: state.lookAtElementId,
    },
    fov: state.settings.fov,
    near: state.settings.near,
    far: state.settings.far,
    zoom: state.settings.zoom,
    constraints: state.constraints,
  });
  if (compacted) {
    baseComposition.camera = compacted;
    composition.camera = structuredClone(compacted);
  } else {
    delete baseComposition.camera;
    delete composition.camera;
  }
  commitHistory("camera change", "camera");
  scheduleCompositionSave();
}

const stagePanelController = renderStageControls(stagePanel, {
  initial: {
    background: "#111827",
    size: [1920, 1080],
    fps: 60,
    seed: 1,
  },
  onRandomizeSeed() {
    if (!baseComposition || activeVariation || scorePlayer || scoreBusy) return;
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    const seed = Math.max(1, array[0] % 100000);
    const draft = structuredClone(baseComposition);
    draft.seed = seed;
    if (applyBaseComposition(draft, compositionPath, false)) {
      commitHistory("randomize seed");
      if (projectOpen) scheduleCompositionSave();
      else status(`Updated composition seed to ${seed}`);
    }
  },
  onChange(changed) {
    if (!baseComposition || activeVariation || scorePlayer || scoreBusy) return;
    if (changed.background !== undefined) {
      baseComposition.stage.background = changed.background;
      composition.stage.background = changed.background;
      stage.scene.background = new Color(changed.background);
      commitHistory("stage background", "stage-bg");
      scheduleCompositionSave();
    }
    if (changed.size !== undefined) {
      baseComposition.stage.size = [...changed.size];
      composition.stage.size = [...changed.size];
      stage.setSize(changed.size[0], changed.size[1]);
      updateSafeFrameOverlay();
      commitHistory("stage resolution", "stage-size");
      scheduleCompositionSave();
    }
    if (changed.fps !== undefined) {
      baseComposition.stage.fps = changed.fps;
      composition.stage.fps = changed.fps;
      commitHistory("stage FPS", "stage-fps");
      scheduleCompositionSave();
    }
    if (changed.seed !== undefined) {
      const draft = structuredClone(baseComposition);
      draft.seed = changed.seed;
      if (applyBaseComposition(draft, compositionPath, false)) {
        commitHistory("composition seed", "stage-seed");
        if (projectOpen) scheduleCompositionSave();
      }
    }
  },
});

function syncStagePanel(): void {
  if (!baseComposition) return;
  stagePanelController.sync(
    {
      background: baseComposition.stage.background,
      size: [...baseComposition.stage.size] as [number, number],
      fps: baseComposition.stage.fps,
      seed: baseComposition.seed,
    },
    Boolean(activeVariation || scorePlayer || scoreBusy),
  );
}

function syncCameraPanel(): void {
  cameraPanelController.sync(readCameraState());
  cameraPanelController.setRigStatus(rigConfigured(), runtime.rigPaused);
}

function refreshCameraElements(): void {
  const ids = runtime.getRenderableElementIds();
  cameraPanelController.setElements(ids.map((id) => ({ id, label: id })));
  if (!cameraLookAtElementId || !ids.includes(cameraLookAtElementId)) {
    cameraLookAtElementId = ids[0] ?? "";
  }
}

function pauseCameraRig(): void {
  if (!rigConfigured() || runtime.rigPaused) return;
  runtime.rigPaused = true;
  updateScoreControls();
  syncCameraPanel();
  status("Camera rig paused by manual control. Resume it from the camera toolbar.");
}

cameraControls.addEventListener("start", () => {
  pauseCameraRig();
  if (cameraLookAtMode === "none") cameraLookAtMode = "point";
});
cameraControls.addEventListener("end", () => {
  persistCameraToComposition();
});
resumeCameraRigButton.addEventListener("click", () => {
  const damping = cameraControls.enableDamping;
  cameraControls.enableDamping = false;
  cameraControls.update();
  cameraControls.enableDamping = damping;
  runtime.rigPaused = false;
  if (scorePlayer) void seekScore(scorePlayer.currentTime);
  else {
    applyLookAtElementTarget();
    runtime.updateRig();
    syncRigTarget();
  }
  updateScoreControls();
  syncCameraPanel();
  status("Camera rig resumed.");
});

resetCameraButton.addEventListener("click", () => {
  pauseCameraRig();
  runtime.resetRigTarget();
  const defaults = DEFAULT_COMPOSITION_CAMERA;
  cameraLookAtMode = defaults.lookAt.mode;
  cameraLookAtElementId = defaults.lookAt.elementId;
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

  syncCameraPanel();
  persistCameraToComposition();
});
frameSceneButton.addEventListener("click", () => {
  pauseCameraRig();
  cameraLookAtMode = "point";
  frameObjects(frameableSceneObjects());
  syncCameraPanel();
});
frameSelectedButton.addEventListener("click", () => {
  const container = selectedElementId ? runtime.getElementContainer(selectedElementId) : undefined;
  if (!container) {
    status("Select an element in the viewport or panel to frame it");
    return;
  }
  pauseCameraRig();
  cameraLookAtMode = "point";
  frameObject(container);
  syncCameraPanel();
});

function setGizmoMode(mode: "translate" | "rotate" | "scale"): void {
  gizmoMode = mode;
  transformControls.setMode(mode);
  for (const button of gizmoModeButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.gizmoMode === mode));
  }
}

for (const button of gizmoModeButtons) {
  button.addEventListener("click", () => {
    const mode = button.dataset.gizmoMode;
    if (mode === "translate" || mode === "rotate" || mode === "scale") setGizmoMode(mode);
  });
}

gizmoSpaceButton.addEventListener("click", () => {
  gizmoSpace = gizmoSpace === "world" ? "local" : "world";
  transformControls.setSpace(gizmoSpace);
  gizmoSpaceButton.textContent = gizmoSpace === "world" ? "World" : "Local";
});

deselectElementButton.addEventListener("click", () => selectElement(undefined));

function toggleGrid(): void {
  showGrid = !showGrid;
  gridHelper.visible = showGrid;
  toggleGridButton.setAttribute("aria-pressed", String(showGrid));
}

toggleGridButton.addEventListener("click", toggleGrid);
toggleAxesButton.addEventListener("click", () => {
  showAxes = !showAxes;
  axesHelper.visible = showAxes;
  toggleAxesButton.setAttribute("aria-pressed", String(showAxes));
});
toggleSafeFrameButton.addEventListener("click", () => {
  showSafeFrame = !showSafeFrame;
  toggleSafeFrameButton.setAttribute("aria-pressed", String(showSafeFrame));
  updateSafeFrameOverlay();
});
toggleFitAspectButton.addEventListener("click", () => {
  fitStageAspect = !fitStageAspect;
  toggleFitAspectButton.setAttribute("aria-pressed", String(fitStageAspect));
  updateSafeFrameOverlay();
});
fieldVisualizerSelect.addEventListener("change", () => {
  fieldVisualizer.setCapability(fieldVisualizerSelect.value);
  fieldVisualizer.update(runtime, runtime.clock.t);
  fieldVizPanelController.sync(fieldVisualizer.getState(), runtime.getFieldCapabilities());
});

function refreshSelectionHelpers(): void {
  const container = selectedElementId ? runtime.getElementContainer(selectedElementId) : undefined;
  const canEditTransform = Boolean(container && !activeVariation && !scorePlayer && !recorder && !recordingStarting && !offlineAbort);
  frameSelectedButton.disabled = !container;
  deselectElementButton.hidden = !container;

  for (const panel of sceneControls.querySelectorAll<HTMLElement>(".control-panel[data-element-id]")) {
    panel.classList.toggle("is-selected", panel.dataset.elementId === selectedElementId);
  }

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

function selectElement(id: string | undefined, scrollIntoView = false): void {
  if (id && !runtime.getElementContainer(id)) id = undefined;
  selectedElementId = id;
  refreshSelectionHelpers();
  if (id && scrollIntoView) {
    const panel = sceneControls.querySelector<HTMLElement>(`.control-panel[data-element-id="${CSS.escape(id)}"]`);
    panel?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

transformControls.addEventListener("dragging-changed", (event) => {
  cameraControls.enabled = !event.value;
  if (!event.value) {
    commitHistory("transform gizmo");
    scheduleCompositionSave();
  }
});

transformControls.addEventListener("objectChange", () => {
  if (!selectedElementId || activeVariation || scorePlayer) return;
  const container = runtime.getElementContainer(selectedElementId);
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
  runtime.setElementTransform(selectedElementId, nextTransform);
  selectionBox.setFromObject(container);

  const compact = compactElementTransform(nextTransform);
  const element = composition.elements.find((candidate) => candidate.id === selectedElementId);
  if (element) {
    if (compact) element.transform = compact;
    else delete element.transform;
  }
  const baseTarget = baseComposition.elements.find((candidate) => candidate.id === selectedElementId);
  if (baseTarget) {
    if (compact) baseTarget.transform = structuredClone(compact);
    else delete baseTarget.transform;
  }
  elementTransformSyncs.get(selectedElementId)?.(nextTransform);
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
  if (dx * dx + dy * dy > 25 || transformControls.dragging || scorePlayer || offlineAbort) return;

  const rect = stage.renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, stage.camera);
  const hits = raycaster.intersectObjects(frameableSceneObjects(), true);
  let pickedId: string | undefined;
  for (const hit of hits) {
    if (hit.object.userData.stageBackground === true) continue;
    const id = runtime.getElementIdForObject(hit.object);
    if (id) {
      pickedId = id;
      break;
    }
  }
  selectElement(pickedId, true);
});

function resolveDefinitionParams(
  definition: RegisteredDefinition,
  presetId: string | undefined,
  elementParams: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const preset = projectPresets.find((candidate) =>
    candidate.target.definition === definition.id && candidate.id === presetId,
  ) ?? definition.presets?.find((candidate) => candidate.id === presetId);
  return resolveParams({
    schema: definition.schema as Schema,
    preset: preset?.params,
    element: elementParams,
  });
}

function hasRenderableRoot(definition: RegisteredDefinition): boolean {
  if ("members" in definition) {
    return definition.members.some((member) => member.role === "generator" || member.role === "simulation");
  }
  return definition.role === "generator" || definition.role === "simulation";
}

function makeButton(label: string, action: () => void, title?: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  if (title) button.title = title;
  button.addEventListener("click", action);
  return button;
}

function renderEnabledToggle(section: HTMLElement, targetId: string, enabled: boolean): void {
  if (!activeVariation) return;
  const label = document.createElement("label");
  label.className = "variation-enabled";
  label.textContent = "Enabled";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = enabled;
  input.addEventListener("change", () => {
    if (!activeVariation) return;
    const next = structuredClone(activeVariation);
    const key = `${targetId}.enabled`;
    if (input.checked) {
      const baseEffect = baseComposition.effects?.find((effect) => effect.id === targetId);
      if (baseEffect?.enabled === false) next.overrides[key] = true;
      else delete next.overrides[key];
    }
    else next.overrides[key] = false;
    if (applyActiveVariation(next, variationPath)) scheduleVariationSave();
  });
  label.append(input);
  section.append(label);
}

function updateVariationOverrides(targetId: string, values: Record<string, unknown>): void {
  if (!activeVariation) return;
  for (const [key, value] of Object.entries(values)) {
    activeVariation.overrides[`${targetId}.${key}`] = value;
  }
  scheduleVariationSave();
}

function renderEffectActions(panel: HTMLElement, effectId: string, enabled: boolean): void {
  if (activeVariation) {
    renderEnabledToggle(panel, effectId, enabled);
    return;
  }
  const index = (baseComposition.effects ?? []).findIndex((effect) => effect.id === effectId);
  const effect = baseComposition.effects?.[index];
  if (!effect) return;
  const label = document.createElement("label");
  label.className = "variation-enabled";
  label.textContent = "Enabled";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = enabled;
  input.addEventListener("change", () => editBaseComposition((draft) => {
    const target = draft.effects?.find((candidate) => candidate.id === effectId);
    if (target) target.enabled = input.checked;
  }));
  label.append(input);
  const mixLabel = document.createElement("label");
  mixLabel.textContent = "Mix";
  const mix = document.createElement("input");
  mix.type = "range";
  mix.min = "0";
  mix.max = "1";
  mix.step = "0.01";
  mix.value = String(effect.mix ?? 1);
  mix.setAttribute("aria-label", `${effectId} mix`);
  mix.addEventListener("change", () => editBaseComposition((draft) => {
    const target = draft.effects?.find((candidate) => candidate.id === effectId);
    if (target) target.mix = Number(mix.value);
  }));
  mixLabel.append(mix);
  const actions = document.createElement("div");
  actions.className = "element-actions";
  const up = makeButton("↑", () => editBaseComposition((draft) => {
    const effects = draft.effects ?? [];
    const currentIndex = effects.findIndex((candidate) => candidate.id === effectId);
    if (currentIndex <= 0) return;
    const [current] = effects.splice(currentIndex, 1);
    effects.splice(currentIndex - 1, 0, current);
  }), "Move effect up");
  const down = makeButton("↓", () => editBaseComposition((draft) => {
    const effects = draft.effects ?? [];
    const currentIndex = effects.findIndex((candidate) => candidate.id === effectId);
    if (currentIndex < 0 || currentIndex >= effects.length - 1) return;
    const [current] = effects.splice(currentIndex, 1);
    effects.splice(currentIndex + 1, 0, current);
  }), "Move effect down");
  up.disabled = index <= 0;
  down.disabled = index >= (baseComposition.effects?.length ?? 0) - 1;
  actions.append(up, down, makeButton("Remove", () => editBaseComposition((draft) => {
    draft.effects = (draft.effects ?? []).filter((candidate) => candidate.id !== effectId);
  })));
  panel.append(label, mixLabel, actions);
}

function editBaseComposition(edit: (draft: CompositionFile) => void): void {
  if (activeVariation) {
    status("Switch to the base composition to edit its elements");
    return;
  }
  const draft = structuredClone(baseComposition);
  edit(draft);
  if (!applyBaseComposition(draft, compositionPath, false)) return;
  commitHistory("edit composition");
  if (projectOpen) scheduleCompositionSave();
  else status(`Edited demo composition; open a project folder to save these changes.${runtime.deterministic ? "" : " Contains live-only, non-deterministic effects."}`);
}

function rebuildPanel(): void {
  elementTransformSyncs.clear();
  sceneControls.replaceChildren();
  for (const baseElement of baseComposition.elements) {
    const element = composition.elements.find((candidate) => candidate.id === baseElement.id);
    const enabled = Boolean(element);
    const definition = registry.get(baseElement.definition);
    const elementPanel = document.createElement("section");
    elementPanel.className = "control-panel";
    elementPanel.dataset.elementId = baseElement.id;
    sceneControls.append(elementPanel);

    if (!enabled) {
      const heading = document.createElement("h3");
      heading.textContent = `${baseElement.id} · disabled`;
      elementPanel.append(heading);
      renderEnabledToggle(elementPanel, baseElement.id, false);
      continue;
    }
    if (!definition || !element) {
      const missing = document.createElement("h3");
      missing.textContent = `${baseElement.id}: missing definition ${baseElement.definition}`;
      elementPanel.append(missing);
      renderEnabledToggle(elementPanel, baseElement.id, true);
      continue;
    }

    const params = resolveDefinitionParams(definition, element.preset, element.params);
    const resolvedTransform = resolveElementTransform(element.transform);
    const scaleLocked = elementScaleLocks.get(element.id)
      ?? (resolvedTransform.scale[0] === resolvedTransform.scale[1]
        && resolvedTransform.scale[1] === resolvedTransform.scale[2]);
    const isRenderable = hasRenderableRoot(definition);
    const isVisible = elementVisibility.get(element.id) ?? true;
    const container = isRenderable ? runtime.getElementContainer(element.id) : undefined;
    if (container) container.visible = isVisible;

    renderPanel(elementPanel, {
      id: element.id,
      title: `${element.id} · ${definition.title}`,
      schema: definition.schema as Schema,
      params,
      collapsed: panelCollapsed.get(element.id) ?? false,
      onToggleCollapse: (collapsed) => { panelCollapsed.set(element.id, collapsed); },
      visible: isRenderable ? isVisible : undefined,
      onToggleVisible: isRenderable ? (visible) => {
        elementVisibility.set(element.id, visible);
        const target = runtime.getElementContainer(element.id);
        if (target) target.visible = visible;
      } : undefined,
      onSelect: isRenderable ? () => selectElement(element.id) : undefined,
      generic: isRenderable ? {
        transform: {
          value: resolvedTransform,
          disabled: Boolean(activeVariation),
          scaleLocked,
          onScaleLockChange: (locked) => {
            elementScaleLocks.set(element.id, locked);
          },
          onReady: (sync) => {
            elementTransformSyncs.set(element.id, sync);
          },
          onChange: (transform) => {
            if (activeVariation) {
              status("Switch to the base composition to edit element transforms");
              return;
            }
            runtime.setElementTransform(element.id, transform);
            if (selectedElementId === element.id) {
              const container = runtime.getElementContainer(element.id);
              if (container) selectionBox.setFromObject(container);
            }
            const compact = compactElementTransform(transform);
            if (compact) element.transform = compact;
            else delete element.transform;
            const baseTarget = baseComposition.elements.find((candidate) => candidate.id === element.id);
            if (baseTarget) {
              if (compact) baseTarget.transform = structuredClone(compact);
              else delete baseTarget.transform;
            }
            commitHistory(`transform ${element.id}`, `transform:${element.id}`);
            scheduleCompositionSave();
          },
        },
      } : undefined,
      presets: [
        ...(definition.presets ?? []).filter((preset) =>
          !projectPresets.some((saved) => saved.target.definition === definition.id && saved.id === preset.id)),
        ...projectPresets.filter((preset) => preset.target.definition === definition.id),
      ].map((preset) => ({
        id: preset.id,
        title: preset.title,
        params: preset.params as Record<string, unknown>,
      })),
      onSavePreset: projectOpen ? () => void saveEntryPreset(`presets/generators/${projectId(definition.id)}`, definition, params, element.id) : undefined,
      onChange: (changed) => {
        element.params = { ...element.params, ...changed };
        runtime.setElementParams(element.id, changed);
        if (activeVariation) {
          updateVariationOverrides(element.id, changed);
        } else {
          const baseTarget = baseComposition.elements.find((candidate) => candidate.id === element.id);
          if (baseTarget) baseTarget.params = { ...baseTarget.params, ...changed };
          commitHistory(`edit ${element.id}`, `param:${element.id}`);
          scheduleCompositionSave();
        }
      },
      onPreset: (preset) => {
        if (activeVariation) {
          const next = structuredClone(activeVariation);
          next.overrides[`${element.id}.preset`] = preset.id;
          for (const [key, value] of Object.entries(preset.params)) {
            next.overrides[`${element.id}.${key}`] = value;
          }
          if (applyActiveVariation(next, variationPath)) scheduleVariationSave();
        } else {
          element.preset = preset.id;
          element.params = { ...element.params, ...preset.params };
          const baseTarget = baseComposition.elements.find((candidate) => candidate.id === element.id);
          if (baseTarget) {
            baseTarget.preset = preset.id;
            baseTarget.params = { ...baseTarget.params, ...preset.params };
          }
          runtime.setElementParams(element.id, preset.params);
          commitHistory(`preset ${element.id}`);
          scheduleCompositionSave();
          rebuildPanel();
        }
      },
    });

    const elementActions = document.createElement("div");
    elementActions.className = "element-actions";
    renderEnabledToggle(elementActions, element.id, true);
    if (!activeVariation) {
      const index = baseComposition.elements.findIndex((candidate) => candidate.id === element.id);
      elementActions.append(
        makeButton("↑", () => editBaseComposition((draft) => {
          const currentIndex = draft.elements.findIndex((candidate) => candidate.id === element.id);
          if (currentIndex <= 0) return;
          const [current] = draft.elements.splice(currentIndex, 1);
          draft.elements.splice(currentIndex - 1, 0, current);
        }), "Move element up"),
        makeButton("↓", () => editBaseComposition((draft) => {
          const currentIndex = draft.elements.findIndex((candidate) => candidate.id === element.id);
          if (currentIndex < 0 || currentIndex >= draft.elements.length - 1) return;
          const [current] = draft.elements.splice(currentIndex, 1);
          draft.elements.splice(currentIndex + 1, 0, current);
        }), "Move element down"),
        makeButton("Remove", () => editBaseComposition((draft) => {
          draft.elements = draft.elements.filter((candidate) => candidate.id !== element.id);
        })),
      );
      const actionButtons = elementActions.querySelectorAll<HTMLButtonElement>("button");
      if (actionButtons[0]) actionButtons[0].disabled = index <= 0;
      if (actionButtons[1]) actionButtons[1].disabled = index >= baseComposition.elements.length - 1;
    }
    elementPanel.append(elementActions);
    if (hasRenderableRoot(definition)) {
      const heading = elementPanel.querySelector("h3");
      if (heading) {
        heading.style.cursor = "pointer";
        heading.title = "Click to select in viewport";
        heading.addEventListener("click", () => selectElement(element.id));
      }
    }

    for (const baseLayer of baseElement.layers ?? []) {
      const layer = element.layers?.find((candidate) => candidate.id === baseLayer.id);
      if (!layer) {
        const disabledLayer = document.createElement("section");
        disabledLayer.className = "control-panel control-panel-layer";
        disabledLayer.dataset.layerId = baseLayer.id;
        const heading = document.createElement("h3");
        heading.textContent = `${baseLayer.id} · disabled`;
        disabledLayer.append(heading);
        renderEnabledToggle(disabledLayer, baseLayer.id, false);
        elementPanel.append(disabledLayer);
        continue;
      }

      const layerDefinition = registry.get(layer.definition);
      if (!layerDefinition || "members" in layerDefinition || layerDefinition.role !== "shadingLayer") continue;
      const layerPanel = document.createElement("section");
      layerPanel.className = "control-panel control-panel-layer";
      layerPanel.dataset.layerId = layer.id;
      elementPanel.append(layerPanel);

      const layerPreset = layerDefinition.presets?.find((candidate) => candidate.id === layer.preset);
      const layerParams = resolveParams({
        schema: layerDefinition.schema as Schema,
        preset: layerPreset?.params,
        element: layer.params,
      });
      renderPanel(layerPanel, {
        id: layer.id,
        title: `${layer.id} · ${layerDefinition.title}`,
        schema: layerDefinition.schema as Schema,
        params: layerParams,
        presets: [
          ...(layerDefinition.presets ?? []).filter((preset) =>
            !projectPresets.some((saved) => saved.target.definition === layerDefinition.id && saved.id === preset.id)),
          ...projectPresets.filter((preset) => preset.target.definition === layerDefinition.id),
        ].map((preset) => ({
          id: preset.id,
          title: preset.title,
          params: preset.params as Record<string, unknown>,
        })),
        onSavePreset: projectOpen ? () => void saveEntryPreset("presets/layers", layerDefinition, layerParams, layer.id) : undefined,
        onChange: (changed) => {
          layer.params = { ...layer.params, ...changed };
          runtime.setLayerParams(layer.id, changed);
          if (activeVariation) {
            updateVariationOverrides(layer.id, changed);
            const baseLayer = baseComposition.elements
              .flatMap((candidate) => candidate.layers ?? [])
              .find((candidate) => candidate.id === layer.id);
            if (baseLayer) baseLayer.params = { ...baseLayer.params, ...changed };
            commitHistory(`edit ${layer.id}`, `param:${layer.id}`);
            scheduleCompositionSave();
          }
        },
        onPreset: (preset) => {
          if (activeVariation) {
            const next = structuredClone(activeVariation);
            next.overrides[`${layer.id}.preset`] = preset.id;
            for (const [key, value] of Object.entries(preset.params)) {
              next.overrides[`${layer.id}.${key}`] = value;
            }
            if (applyActiveVariation(next, variationPath)) scheduleVariationSave();
          } else {
            layer.preset = preset.id;
            layer.params = { ...layer.params, ...preset.params };
            const baseLayer = baseComposition.elements
              .flatMap((candidate) => candidate.layers ?? [])
              .find((candidate) => candidate.id === layer.id);
            if (baseLayer) {
              baseLayer.preset = preset.id;
              baseLayer.params = { ...baseLayer.params, ...preset.params };
            }
            runtime.setLayerParams(layer.id, preset.params);
            commitHistory(`preset ${layer.id}`);
            scheduleCompositionSave();
            rebuildPanel();
          }
        },
      });
      renderEnabledToggle(layerPanel, layer.id, true);
      if (!activeVariation) {
        const layerIndex = (baseElement.layers ?? []).findIndex((candidate) => candidate.id === layer.id);
        const layerActions = document.createElement("div");
        layerActions.className = "element-actions";
        const upBtn = makeButton("↑", () => editBaseComposition((draft) => {
          const target = draft.elements.find((candidate) => candidate.id === element.id);
          const layers = target?.layers ?? [];
          const idx = layers.findIndex((candidate) => candidate.id === layer.id);
          if (idx <= 0) return;
          const [moved] = layers.splice(idx, 1);
          layers.splice(idx - 1, 0, moved);
        }), "Move layer up");
        const downBtn = makeButton("↓", () => editBaseComposition((draft) => {
          const target = draft.elements.find((candidate) => candidate.id === element.id);
          const layers = target?.layers ?? [];
          const idx = layers.findIndex((candidate) => candidate.id === layer.id);
          if (idx < 0 || idx >= layers.length - 1) return;
          const [moved] = layers.splice(idx, 1);
          layers.splice(idx + 1, 0, moved);
        }), "Move layer down");
        upBtn.disabled = layerIndex <= 0;
        downBtn.disabled = layerIndex >= (baseElement.layers?.length ?? 0) - 1;
        layerActions.append(upBtn, downBtn, makeButton("Remove", () => editBaseComposition((draft) => {
          const target = draft.elements.find((candidate) => candidate.id === element.id);
          if (!target?.layers) return;
          target.layers = target.layers.filter((candidate) => candidate.id !== layer.id);
          if (target.layers.length === 0) delete target.layers;
        })));
        layerPanel.append(layerActions);
      }
    }
    if (!activeVariation && isRenderable) {
      const layerAddRow = document.createElement("div");
      layerAddRow.className = "layer-add-row";
      const layerSelect = document.createElement("select");
      layerSelect.setAttribute("aria-label", `Add shading layer to ${element.id}`);
      const layerDefs = registry.list().filter(
        (def): def is Exclude<RegisteredDefinition, { members: unknown }> & { role: "shadingLayer" } =>
          !("members" in def) && def.role === "shadingLayer",
      );
      for (const layerDef of layerDefs) {
        layerSelect.append(new Option(`${layerDef.id} · ${layerDef.title}`, layerDef.id));
      }
      const addLayerBtn = makeButton("Add layer", () => {
        const defId = layerSelect.value;
        if (!defId) return;
        editBaseComposition((draft) => {
          const target = draft.elements.find((candidate) => candidate.id === element.id);
          if (!target) return;
          target.layers ??= [];
          target.layers.push({ id: createElementId(defId), definition: defId });
        });
      });
      layerAddRow.append(layerSelect, addLayerBtn);
      elementPanel.append(layerAddRow);
    }
  }
  for (const baseEffect of baseComposition.effects ?? []) {
    const effect = composition.effects?.find((candidate) => candidate.id === baseEffect.id);
    const enabled = Boolean(effect && effect.enabled !== false);
    const definition = registry.get(baseEffect.definition);
    const panel = document.createElement("section");
    panel.className = "control-panel";
    panel.dataset.effectId = baseEffect.id;
    sceneControls.append(panel);
    if (!enabled || !effect || !definition || "members" in definition || definition.role !== "effect") {
      const heading = document.createElement("h3");
      heading.textContent = `${baseEffect.id} · disabled`;
      panel.append(heading);
      renderEffectActions(panel, baseEffect.id, false);
      continue;
    }
    const effectParams = resolveDefinitionParams(definition, effect.preset, effect.params);
    renderPanel(panel, {
      id: effect.id,
      title: `${effect.id} · ${definition.title}`,
      schema: definition.schema as Schema,
      params: effectParams,
      collapsed: panelCollapsed.get(effect.id) ?? false,
      onToggleCollapse: (collapsed) => { panelCollapsed.set(effect.id, collapsed); },
      presets: [
        ...(definition.presets ?? []).filter((preset) =>
          !projectPresets.some((saved) => saved.target.definition === definition.id && saved.id === preset.id)),
        ...projectPresets.filter((preset) => preset.target.definition === definition.id),
      ].map((preset) => ({
        id: preset.id,
        title: preset.title,
        params: preset.params as Record<string, unknown>,
      })),
      onSavePreset: projectOpen ? () => void saveEntryPreset("presets/effects", definition, effectParams, effect.id) : undefined,
      onPreset: (preset) => {
        if (activeVariation) {
          const next = structuredClone(activeVariation);
          next.overrides[`${effect.id}.preset`] = preset.id;
          for (const [key, value] of Object.entries(preset.params)) {
            next.overrides[`${effect.id}.${key}`] = value;
          }
          if (applyActiveVariation(next, variationPath)) scheduleVariationSave();
        } else {
          effect.preset = preset.id;
          effect.params = { ...effect.params, ...preset.params };
          baseEffect.preset = preset.id;
          baseEffect.params = { ...baseEffect.params, ...preset.params };
          try { runtime.setEffectParams(effect.id, preset.params); } catch { applyBaseComposition(baseComposition, compositionPath); }
          scheduleCompositionSave();
          rebuildPanel();
        }
      },
      onChange: (changed) => {
        try {
          runtime.setEffectParams(effect.id, changed);
          effect.params = { ...effect.params, ...changed };
          if (activeVariation) updateVariationOverrides(effect.id, changed);
          else {
            baseEffect.params = { ...baseEffect.params, ...changed };
            scheduleCompositionSave();
          }
        } catch (error) {
          status(error instanceof Error ? error.message : "Could not update effect");
        }
      },
    });
    renderEffectActions(panel, effect.id, true);
  }
  for (const baseRig of baseComposition.rigs ?? []) {
    const rig = composition.rigs?.find((candidate) => candidate.id === baseRig.id);
    const definition = registry.get(baseRig.definition);
    const panel = document.createElement("section");
    panel.className = "control-panel";
    panel.dataset.rigId = baseRig.id;
    sceneControls.append(panel);
    if (!rig || !definition || "members" in definition || definition.role !== "rig") {
      const heading = document.createElement("h3");
      heading.textContent = `${baseRig.id} · disabled`;
      panel.append(heading);
      renderEnabledToggle(panel, baseRig.id, false);
      continue;
    }
    const rigParams = resolveDefinitionParams(definition, rig.preset, rig.params);
    renderPanel(panel, {
      id: rig.id,
      title: `${rig.id} · ${definition.title}`,
      schema: definition.schema as Schema,
      params: rigParams,
      collapsed: panelCollapsed.get(rig.id) ?? false,
      onToggleCollapse: (collapsed) => { panelCollapsed.set(rig.id, collapsed); },
      presets: [
        ...(definition.presets ?? []).filter((preset) =>
          !projectPresets.some((saved) => saved.target.definition === definition.id && saved.id === preset.id)),
        ...projectPresets.filter((preset) => preset.target.definition === definition.id),
      ].map((preset) => ({
        id: preset.id,
        title: preset.title,
        params: preset.params as Record<string, unknown>,
      })),
      onSavePreset: projectOpen ? () => void saveEntryPreset("presets/rigs", definition, rigParams, rig.id) : undefined,
      onPreset: (preset) => {
        if (activeVariation) {
          const next = structuredClone(activeVariation);
          next.overrides[`${rig.id}.preset`] = preset.id;
          for (const [key, value] of Object.entries(preset.params)) {
            next.overrides[`${rig.id}.${key}`] = value;
          }
          if (applyActiveVariation(next, variationPath)) scheduleVariationSave();
        } else {
          rig.preset = preset.id;
          rig.params = { ...rig.params, ...preset.params };
          baseRig.preset = preset.id;
          baseRig.params = { ...baseRig.params, ...preset.params };
          runtime.setRigParams(rig.id, preset.params);
          scheduleCompositionSave();
          rebuildPanel();
        }
      },
      onChange: (changed) => {
        try {
          runtime.setRigParams(rig.id, changed);
          rig.params = { ...rig.params, ...changed };
          if (activeVariation) updateVariationOverrides(rig.id, changed);
          else {
            baseRig.params = { ...baseRig.params, ...changed };
            scheduleCompositionSave();
          }
        } catch (error) {
          status(error instanceof Error ? error.message : "Could not update rig");
        }
      },
    });
    renderEnabledToggle(panel, rig.id, true);
    if (!activeVariation) {
      panel.append(makeButton("Remove", () => editBaseComposition((draft) => {
        draft.rigs = (draft.rigs ?? []).filter((candidate) => candidate.id !== rig.id);
      })));
    }
  }
  const bindingTargets: BindingTargetOption[] = [
    ...scoreTargets({ ...baseComposition, bindings: undefined }, registry).map(({ path, descriptor }) => ({
      path,
      label: path,
      min: "min" in descriptor ? descriptor.min : undefined,
      max: "max" in descriptor ? descriptor.max : undefined,
      defaultValue: typeof descriptor.default === "number" ? descriptor.default : undefined,
    })),
    ...scoreEntries(baseComposition).flatMap(({ id, definition }) => {
      const schema = registry.require(definition).schema as Schema;
      return Object.entries(schema).flatMap(([key, descriptor]) => {
        if (descriptor.type !== "vector" || descriptor.automatable === false) return [];
        const path = `${id}.${key}`;
        return [{ path, label: `${path} (vec${descriptor.size})`, min: -100, max: 100 }];
      });
    }),
  ];
  const modulatorOptions: ModulatorOption[] = registry.list()
    .filter((def): def is Exclude<RegisteredDefinition, { members: unknown }> & { role: "modulator" } =>
      !("members" in def) && def.role === "modulator")
    .map((def) => ({ id: def.id, title: def.title, schema: def.schema as Schema }));
  renderBindingsControls(bindingsPanel, {
    bindings: baseComposition.bindings ?? [],
    targets: bindingTargets,
    modulators: modulatorOptions,
    disabled: Boolean(activeVariation || scorePlayer || scoreBusy),
    onChange(next) {
      editBaseComposition((draft) => {
        if (next.length) draft.bindings = next;
        else delete draft.bindings;
      });
    },
  });
  refreshCameraElements();
  refreshFieldVisualizerChoices();
  syncCameraPanel();
  refreshSelectionHelpers();
  applyPanelFilter();
}

function loadEffectiveComposition(next: CompositionFile): boolean {
  transformControls.detach();
  selectionBox.visible = false;
  try {
    runtime.load(next, [...projectPresets, ...shippedPresets]);
    composition = next;
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load composition";
    if (composition) {
      try {
        runtime.load(composition, [...projectPresets, ...shippedPresets]);
      } catch (restoreError) {
        const restoreMessage = restoreError instanceof Error
          ? restoreError.message
          : "Could not restore the previous composition";
        status(`${message}; restoring previous composition also failed: ${restoreMessage}`);
        return false;
      }
    }
    status(message);
    return false;
  }
}

function applyBaseComposition(next: CompositionFile, path?: string, shouldResetHistory = true): boolean {
  if (scoreBusy || scorePlayer) return false;
  const candidate = structuredClone(next);
  const width = Number.isInteger(candidate.stage?.size?.[0]) && candidate.stage.size[0] >= 64 ? candidate.stage.size[0] : 1920;
  const height = Number.isInteger(candidate.stage?.size?.[1]) && candidate.stage.size[1] >= 64 ? candidate.stage.size[1] : 1080;
  const fps = Number.isInteger(candidate.stage?.fps) && candidate.stage.fps >= 1 ? candidate.stage.fps : 60;
  candidate.stage = {
    ...candidate.stage,
    size: [width, height],
    fps,
  };
  if (!loadEffectiveComposition(candidate)) return false;
  stage.setSize(width, height);
  stage.scene.background = new Color(candidate.stage.background);
  baseComposition = structuredClone(candidate);
  activeVariation = undefined;
  elementScaleLocks.clear();
  variationPath = "";
  compositionPath = path ?? (projectOpen ? `compositions/${candidate.id}.json` : "");
  lastCompositionJson = JSON.stringify(baseComposition);
  compositionSelect.value = baseComposition.id;
  variationSelect.value = "";
  if (candidate.camera) applyCompositionCamera(candidate.camera);
  if (shouldResetHistory) resetHistory(`Load ${baseComposition.title}`);
  rebuildPanel();
  updateStudioControls();
  updateSafeFrameOverlay();
  status(`Loaded ${baseComposition.title}${runtime.deterministic ? "" : " — contains live-only, non-deterministic effects."}`);
  return true;
}

function applyActiveVariation(next: VariationFile, path: string): boolean {
  if (scoreBusy || scorePlayer) return false;
  if (!baseComposition || next.base.composition !== baseComposition.id) {
    status("This variation belongs to a different composition");
    return false;
  }
  const resolved = resolveVariation(baseComposition, next, (definitionId) => {
    const definition = registry.get(definitionId);
    return definition?.schema as Schema | undefined;
  });
  if (!loadEffectiveComposition(resolved.composition)) return false;
  activeVariation = next;
  variationPath = path;
  variationSelect.value = next.id;
  rebuildPanel();
  updateStudioControls();
  if (resolved.warnings.length) status(resolved.warnings.join("; "));
  else status(`Playing variation ${next.title}${runtime.deterministic ? "" : " — contains live-only, non-deterministic effects."}`);
  return true;
}

function updateStudioControls(): void {
  const editingBase = !activeVariation;
  addDefinitionSelect.disabled = !editingBase;
  addElementButton.disabled = !editingBase;
  addEffectDefinitionSelect.disabled = !editingBase;
  addEffectButton.disabled = !editingBase;
  const selectedRigIsCamera = isCameraRigDefinition(addRigDefinitionSelect.value);
  addRigDefinitionSelect.disabled = !editingBase;
  addRigButton.disabled = !editingBase || (selectedRigIsCamera && rigConfigured());
  addDefinitionSelect.title = editingBase
    ? "Choose an element definition to add to the base composition"
    : "Switch to Base composition before adding elements";
  addElementButton.title = editingBase
    ? "Add the selected definition to the base composition"
    : "Switch to Base composition before adding elements";
  createVariationButton.disabled = !projectOpen;
  saveVariationButton.disabled = !projectOpen || !activeVariation;
  saveCompositionButton.disabled = !projectOpen;
  saveCompositionAsButton.disabled = !projectOpen;
  compositionSelect.disabled = !projectOpen;
  variationSelect.disabled = !projectOpen;
  saveCompositionButton.title = projectOpen
    ? "Save the current base composition"
    : "Open a project folder to save this composition";
  saveCompositionAsButton.title = projectOpen
    ? "Save this composition as a separate copy"
    : "Open a project folder to save a copy";
  compositionSelect.title = projectOpen
    ? "Choose a saved base composition"
    : "Open a project folder to browse saved compositions";
  variationSelect.title = projectOpen
    ? "Choose the base composition or one of its variations"
    : "Open a project folder to browse or create variations";
  createVariationButton.title = projectOpen
    ? "Create a named variation of the base composition"
    : "Open a project folder to create a variation";
  saveVariationButton.title = activeVariation
    ? "Save the active variation and its overrides"
    : "Select or create a variation before saving it";
  openProjectButton.textContent = projectOpen ? "Change Project Folder" : "Open Project Folder";
  syncStagePanel();
  updateHistoryButtons();
  updateScoreControls();
}

function updateScoreControls(): void {
  const preview = Boolean(scorePlayer);
  const editing = Boolean(scoreEditor);
  const locked = preview || scoreBusy || editing || openingScoreProject;
  const offline = Boolean(offlineAbort);
  const recording = Boolean(recorder) || recordingStarting || offline;
  controls.inert = locked || recording;
  projectActions.inert = locked || recording;
  demoSceneSelect.disabled = locked || recording;
  cameraToolbar.inert = offline || editing && !preview;
  resumeCameraRigButton.hidden = !rigConfigured() || !runtime.rigPaused;
  resumeCameraRigButton.disabled = scoreSeeking || scoreBusy || offline;
  if (locked) {
    studioToolbar.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("button, select").forEach((control) => {
      if (!scoreTransport.contains(control) && control !== cleanViewButton) {
        if (!scoreDisabledControls.has(control)) scoreDisabledControls.set(control, control.disabled);
        control.disabled = true;
      }
    });
  } else {
    for (const [control, disabled] of scoreDisabledControls) control.disabled = disabled;
    scoreDisabledControls.clear();
  }
  scoreSelect.disabled = locked || recording;
  refreshScoresButton.disabled = locked || recording;
  newScoreButton.disabled = locked || recording;
  editScoreButton.disabled = locked || recording || !scoreSelect.value;
  newScoreButton.title = projectOpen ? "Create a score" : "Choose a project folder to create a score";
  editScoreButton.title = projectOpen ? "Edit the selected score" : "Choose a project folder to edit a score";
  loadScoreButton.disabled = locked || recording || !scoreSelect.value;
  loadScoreButton.hidden = preview;
  exitScoreButton.hidden = !preview;
  exitScoreButton.disabled = recording;
  playScoreButton.disabled = !preview || scoreBusy || scoreSeeking || recording;
  restartScoreButton.disabled = !preview || scoreBusy || scoreSeeking || recording;
  scorePosition.disabled = !preview || scoreBusy || recording;
  cleanViewButton.disabled = recording;
  exportScoreButton.disabled = !preview || !projectOpen || scoreBusy || scoreSeeking || recording;
  exportScoreButton.textContent = previewingDraft ? "Export draft snapshot" : "Export offline take";
  cancelExportButton.hidden = !offline;
  cancelExportButton.disabled = offlineFinalizing;
  playScoreButton.textContent = scorePlaying ? "Pause" : "Play";
  refreshSelectionHelpers();
}

async function refreshScoreChoices(): Promise<void> {
  const selected = scoreSelect.value;
  scoreSelect.replaceChildren();
  for (const [id, sample] of Object.entries(sampleScores)) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = `Sample: ${sample.title.toLowerCase()}`;
    scoreSelect.append(option);
  }
  if (projectOpen) {
    for (const id of await store.listJson("scores")) {
      const option = document.createElement("option");
      option.value = `project:${id}`;
      option.textContent = id;
      scoreSelect.append(option);
    }
  }
  if ([...scoreSelect.options].some((option) => option.value === selected)) scoreSelect.value = selected;
  updateScoreControls();
}

function projectId(id: string): string {
  if (!id || id === "." || id === ".." || id.includes("/") || id.includes("\\")) {
    throw new Error(`Invalid project file id "${id}"`);
  }
  return id;
}

async function scoreVariations(score: ScoreFile, base: CompositionFile): Promise<VariationFile[]> {
  const ids = new Set<string>();
  if (score.base.variation) ids.add(score.base.variation);
  for (const cue of score.cues) if (cue.action === "variation") ids.add(cue.value);
  const result: VariationFile[] = [];
  for (const id of ids) {
    if (!projectOpen) throw new Error(`Open a project folder to load variation "${id}"`);
    const variation = activeVariation?.id === id && base.id === baseComposition.id
      ? structuredClone(activeVariation)
      : await store.readJson<VariationFile>(`variations/${projectId(id)}.json`);
    if (!variation || variation.format !== "variation" || variation.version !== 1 || variation.id !== id
      || variation.base?.composition !== base.id || !variation.overrides
      || typeof variation.overrides !== "object" || Array.isArray(variation.overrides)) {
      throw new Error(`Invalid or incompatible variation "${id}"`);
    }
    result.push(variation);
  }
  return result;
}

async function scorePresets(
  score: ScoreFile, base: CompositionFile, variations: VariationFile[],
): Promise<PresetFile[]> {
  const targets = new Map<string, { definition: string; directory: string; preset?: string }>();
  for (const element of base.elements) {
    targets.set(element.id, { definition: element.definition, directory: `presets/generators/${projectId(element.definition)}`, preset: element.preset });
    for (const layer of element.layers ?? []) {
      targets.set(layer.id, { definition: layer.definition, directory: "presets/layers", preset: layer.preset });
    }
  }
  for (const effect of base.effects ?? []) {
    targets.set(effect.id, { definition: effect.definition, directory: "presets/effects", preset: effect.preset });
  }
  for (const rig of base.rigs ?? []) {
    targets.set(rig.id, { definition: rig.definition, directory: "presets/rigs", preset: rig.preset });
  }
  const references = [...targets.values()].filter((target) => target.preset)
    .map((target) => ({ target, id: target.preset! }));
  for (const variation of variations) {
    for (const [path, value] of Object.entries(variation.overrides)) {
      if (!path.endsWith(".preset") || typeof value !== "string") continue;
      const target = targets.get(path.slice(0, -".preset".length));
      if (target) references.push({ target, id: value });
    }
  }
  for (const cue of score.cues) {
    if (cue.action !== "preset") continue;
    const target = targets.get(cue.target);
    if (target) references.push({ target, id: cue.value });
  }
  const presets: PresetFile[] = [];
  for (const { target, id } of references) {
    const definition = registry.require(target.definition);
    if (presets.some((preset) => preset.id === id && preset.target.definition === target.definition)) continue;
    const hasProjectPreset = projectOpen && (await store.listJson(target.directory)).includes(projectId(id));
    if (!hasProjectPreset && definition.presets?.some((preset) => preset.id === id)) continue;
    if (!hasProjectPreset) {
      throw new Error(`Missing preset "${id}" for "${target.definition}"`);
    }
    const preset = await store.readJson<PresetFile>(`${target.directory}/${projectId(id)}.json`);
    if (!preset || preset.format !== "preset" || preset.version !== 2 || preset.id !== id
      || preset.target?.definition !== target.definition || preset.target.apiVersion !== definition.apiVersion
      || !preset.params || typeof preset.params !== "object" || Array.isArray(preset.params)) {
      throw new Error(`Invalid preset "${id}" for "${target.definition}"`);
    }
    presets.push(preset);
  }
  return presets;
}

async function scoreEditorCatalog(base: CompositionFile) {
  const entries = scoreEntries(base);
  for (const entry of entries) {
    const definition = registry.require(entry.definition);
    const element = base.elements.find((candidate) => candidate.id === entry.id);
    const layer = base.elements.flatMap((candidate) => candidate.layers ?? []).find((candidate) => candidate.id === entry.id);
    const effect = base.effects?.find((candidate) => candidate.id === entry.id);
    const directory = element ? `presets/generators/${projectId(entry.definition)}`
      : layer ? "presets/layers" : effect ? "presets/effects" : "presets/rigs";
    const ids = await store.listJson(directory);
    const presets = new Set((definition.presets ?? []).map((preset) => preset.id));
    for (const id of ids) {
      const preset = await store.readJson<PresetFile>(`${directory}/${projectId(id)}.json`);
      if (preset.format !== "preset" || preset.version !== 2 || preset.id !== id
        || preset.target?.definition !== entry.definition || preset.target.apiVersion !== definition.apiVersion) continue;
      presets.add(id);
    }
    entry.presets = [...presets].sort();
  }
  const variations: string[] = [];
  for (const id of await store.listJson("variations")) {
    const variation = await store.readJson<VariationFile>(`variations/${projectId(id)}.json`);
    if (variation.format === "variation" && variation.version === 1 && variation.id === id
      && variation.base?.composition === base.id) variations.push(id);
  }
  return { entries, variations: variations.sort(), targets: scoreTargets(base, registry) };
}

async function readScoreBase(id: string): Promise<CompositionFile> {
  const base = await store.readJson<CompositionFile>(`compositions/${projectId(id)}.json`);
  if (!base || base.format !== "composition" || base.version !== 1 || base.id !== id) {
    throw new Error(`Invalid or mismatched score composition "${id}"`);
  }
  return base;
}

async function validateScoreDraft(score: ScoreFile, base: CompositionFile): Promise<void> {
  assertScoreFile(score);
  const variations = await scoreVariations(score, base);
  const presets = await scorePresets(score, base, variations);
  const evaluator = new ScoreEvaluator({ score, composition: base, variations, presets, registry, context: runtime.ctx });
  try { evaluator.evaluate(0); }
  finally { evaluator.dispose(); }
}

async function openScoreEditor(create: boolean): Promise<void> {
  if (scoreEditor || scorePlayer || scoreBusy || openingScoreProject || recorder || recordingStarting) return;
  scoreEditorFeedback.value = "";
  if (!projectOpen) {
    openingScoreProject = true;
    updateScoreControls();
    try {
      if (!await openProject()) {
        scoreEditorFeedback.value = projectStatus.value;
        return;
      }
    } finally {
      openingScoreProject = false;
      updateScoreControls();
      updateStudioControls();
    }
  }
  scoreBusy = true;
  updateScoreControls();
  scoreEditorFeedback.value = "Opening score editor...";
  try {
    let score: ScoreFile;
    let base: CompositionFile;
    let savedId: string | undefined;
    let savedJson: string | undefined;
    let sampleBase: CompositionFile | undefined;
    if (create) {
      if (!(await store.listJson("compositions")).includes(baseComposition.id)) {
        throw new Error("Save the current composition before creating a score.");
      }
      base = await readScoreBase(baseComposition.id);
      const id = `${base.id}-score`;
      score = {
        format: "score", version: 1, id, title: id, base: { composition: base.id },
        duration: 30, tracks: [], cues: [],
      };
    } else if (scoreSelect.value.startsWith("project:")) {
      savedId = projectId(scoreSelect.value.slice("project:".length));
      score = await store.readScore(savedId);
      savedJson = JSON.stringify(score);
      base = await readScoreBase(score.base.composition);
    } else {
      const sample = sampleScores[scoreSelect.value];
      if (!sample) throw new Error("Choose a sample score");
      const [scoreResponse, compositionResponse] = await Promise.all([
        fetch(sample.score),
        fetch(sample.composition),
      ]);
      if (!scoreResponse.ok || !compositionResponse.ok) throw new Error("Could not load sample score or composition");
      const value: unknown = await scoreResponse.json();
      assertScoreFile(value);
      score = value;
      sampleBase = await compositionResponse.json() as CompositionFile;
      const ids = await store.listJson("compositions");
      base = ids.includes(score.base.composition) ? await readScoreBase(score.base.composition) : sampleBase;
    }
    const catalog = await scoreEditorCatalog(base);
    const baseForDraft = async (draft: ScoreFile, requireSaved: boolean): Promise<CompositionFile> => {
      if ((await store.listJson("compositions")).includes(draft.base.composition)) return readScoreBase(draft.base.composition);
      if (!requireSaved && sampleBase && sampleBase.id === draft.base.composition) return structuredClone(sampleBase);
      throw new Error(`Save composition "${draft.base.composition}" in this project before saving the score`);
    };
    scoreEditor = new ScoreEditor(scoreEditorElement, {
      score, isNew: savedId === undefined, ...catalog,
      async onSave(draft, saveAs) {
        projectId(draft.id);
        const currentBase = await baseForDraft(draft, true);
        await validateScoreDraft(draft, currentBase);
        const exists = (await store.listJson("scores")).includes(draft.id);
        if (exists) {
          const current = await store.readScore(draft.id);
          const changedExternally = draft.id === savedId && JSON.stringify(current) !== savedJson;
          if ((draft.id !== savedId || changedExternally)
            && !await confirmAction(changedExternally
              ? `Score "${draft.id}" changed on disk. Overwrite it?`
              : `Score "${draft.id}" already exists. Overwrite it?`)) return undefined;
        } else if (draft.id === savedId && !await confirmAction(`Score "${draft.id}" was removed from disk. Recreate it?`)) {
          return undefined;
        }
        const now = new Date().toISOString();
        if (!draft.created || saveAs) draft.created = now;
        draft.modified = now;
        await store.saveScore(draft);
        savedId = draft.id;
        const saved = await store.readScore(draft.id);
        savedJson = JSON.stringify(saved);
        await refreshScoreChoices();
        scoreSelect.value = `project:${draft.id}`;
        status(`Saved score ${draft.title ?? draft.id}.`);
        return saved;
      },
      async onPreview(draft) {
        const currentBase = await baseForDraft(draft, false);
        await validateScoreDraft(draft, currentBase);
        await loadScore({ score: draft, base: currentBase });
      },
      async onClose() {
        if (scoreEditor?.dirty && !await confirmAction("Discard unsaved score changes?")) return;
        scoreEditorElement.hidden = true;
        scoreEditorElement.replaceChildren();
        scoreEditor = undefined;
        updateStudioControls();
      },
    });
    scoreEditor.setVisible(true);
    scoreEditorFeedback.value = "";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not open score editor";
    scoreEditorFeedback.value = message;
    status(message);
  } finally {
    scoreBusy = false;
    updateStudioControls();
  }
}

function updateScoreTime(time: number, duration: number): void {
  scorePosition.value = String(time);
  scoreTime.value = `${time.toFixed(2)} / ${duration.toFixed(2)} s`;
  scorePosition.setAttribute("aria-valuetext", scoreTime.value);
}

function showScoreWarnings(player: ScorePlayback): void {
  const warnings = player.warnings.join("; ");
  if (warnings && warnings !== lastScoreWarnings) status(warnings);
  lastScoreWarnings = warnings;
}

function restoreLiveScene(): void {
  runtime.clock.reset();
  runtime.ctx.time.t = 0;
  runtime.ctx.time.dt = 0;
  runtime.load(composition, [...projectPresets, ...shippedPresets]);
  runtime.update();
  stage.scene.background = new Color(composition.stage.background);
}

function exitScore(message = "Score preview closed. Live scene restored; animation restarted."): string {
  scoreSeekAbort?.abort();
  scoreSeekAbort = undefined;
  scorePlaying = false;
  scoreSeeking = false;
  scoreBusy = false;
  const previous = scorePlayer;
  scorePlayer = undefined;
  scoreInputs = undefined;
  scoreInitialTarget = undefined;
  previewingDraft = false;
  scoreEditor?.setVisible(true);
  try {
    previous?.dispose();
    restoreLiveScene();
  } catch (error) {
    message += ` Could not restore the live scene: ${error instanceof Error ? error.message : String(error)}`;
  }
  status(message);
  updateScoreTime(0, 0);
  updateStudioControls();
  return message;
}

async function loadScore(draft?: { score: ScoreFile; base: CompositionFile }): Promise<void> {
  if (scoreBusy || scorePlayer || recorder || recordingStarting) return;
  scoreBusy = true;
  updateScoreControls();
  status("Loading score...");
  let player: ScorePlayback | undefined;
  let changedScene = false;
  try {
    const sample = !draft ? sampleScores[scoreSelect.value] : undefined;
    let score: ScoreFile;
    let base: CompositionFile;
    if (draft) {
      score = structuredClone(draft.score);
      base = structuredClone(draft.base);
    } else if (sample) {
      const [scoreResponse, compositionResponse] = await Promise.all([
        fetch(sample.score),
        fetch(sample.composition),
      ]);
      if (!scoreResponse.ok || !compositionResponse.ok) throw new Error("Could not load sample score or composition");
      const value: unknown = await scoreResponse.json();
      assertScoreFile(value);
      score = value;
      base = await compositionResponse.json() as CompositionFile;
    } else {
      if (!projectOpen || !scoreSelect.value.startsWith("project:")) throw new Error("Choose a project score");
      score = await store.readScore(scoreSelect.value.slice("project:".length));
      const id = projectId(score.base.composition);
      base = id === baseComposition.id ? structuredClone(baseComposition)
        : await store.readJson<CompositionFile>(`compositions/${id}.json`);
    }
    if (base.format !== "composition" || base.version !== 1 || base.id !== score.base.composition) {
      throw new Error("Score references an invalid or mismatched composition");
    }
    const variations = await scoreVariations(score, base);
    const presets = await scorePresets(score, base, variations);
    const evaluator = new ScoreEvaluator({ score, composition: base, variations, presets, registry, context: runtime.ctx });
    scoreInitialTarget = cameraControls.target.clone();
    try {
      player = new ScorePlayback(runtime, evaluator);
    } catch (error) {
      evaluator.dispose();
      throw error;
    }
    changedScene = true;
    await player.seek(0);
    scorePlayer = player;
    previewingDraft = Boolean(draft);
    if (draft) scoreEditor?.setVisible(false);
    scoreInputs = structuredClone({ score, composition: base, variations, presets });
    if (!runtime.rigPaused) syncRigTarget();
    scorePlaying = false;
    scoreWantedTime = 0;
    scorePosition.max = String(score.duration);
    updateScoreTime(0, score.duration);
    stage.scene.background = new Color(base.stage.background);
    lastScoreWarnings = "";
    status(`Score ${score.title ?? score.id}${draft ? " — draft snapshot" : ""} ready. Press Play or scrub the timeline.`);
    showScoreWarnings(player);
  } catch (error) {
    player?.dispose();
    scoreInitialTarget = undefined;
    const message = error instanceof Error ? error.message : "Could not load score";
    if (changedScene) {
      try { restoreLiveScene(); }
      catch (restoreError) {
        const failure = `${message}; could not restore the live scene: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`;
        if (draft) throw new Error(failure);
        status(failure);
        return;
      }
    }
    if (draft) throw new Error(message);
    status(message);
  } finally {
    scoreBusy = false;
    updateStudioControls();
  }
}

async function seekScore(target: number, resumeAt?: number): Promise<void> {
  const player = scorePlayer;
  if (!player) return;
  scoreSeekAbort?.abort();
  const abort = new AbortController();
  scoreSeekAbort = abort;
  scorePlaying = false;
  scoreSeeking = true;
  updateScoreControls();
  try {
    await player.seek(target, {
      signal: abort.signal,
      batchSize: 10,
      onProgress: (time, destination) => {
        if (time < destination) status(`Seeking: ${time.toFixed(2)} / ${destination.toFixed(2)} s`);
      },
    });
    if (abort.signal.aborted || scorePlayer !== player) return;
    scoreWantedTime = resumeAt ?? target;
    updateScoreTime(target, player.duration);
    status(`Score paused at ${target.toFixed(2)} s.`);
    showScoreWarnings(player);
    if (resumeAt !== undefined && !document.hidden) scorePlaying = true;
  } catch (error) {
    if (abort.signal.aborted || scorePlayer !== player) return;
    exitScore(`Score playback failed: ${error instanceof Error ? error.message : String(error)}.`);
  } finally {
    if (scoreSeekAbort === abort) {
      scoreSeekAbort = undefined;
      scoreSeeking = false;
      updateScoreControls();
    }
  }
}

function scorePackageVersions(inputs: OfflineTakeFile["inputs"]): Record<string, string> {
  const ids = new Set<string>();
  for (const element of inputs.composition.elements) {
    ids.add(element.definition);
    for (const layer of element.layers ?? []) ids.add(layer.definition);
  }
  for (const effect of inputs.composition.effects ?? []) ids.add(effect.definition);
  for (const rig of inputs.composition.rigs ?? []) ids.add(rig.definition);
  for (const binding of inputs.composition.bindings ?? []) ids.add(binding.modulator.definition);
  const versions: Record<string, string> = {};
  for (const id of ids) {
    const definition = registry.require(id);
    versions[id] = definition.version;
    if ("members" in definition) {
      for (const member of definition.members) versions[member.id] = member.version;
    }
  }
  return versions;
}

function describeError(error: unknown): string {
  if (error instanceof AggregateError) {
    return `${error.message}: ${error.errors.map(describeError).join("; ")}`;
  }
  return error instanceof Error ? error.message : String(error);
}

async function exportScore(): Promise<void> {
  const player = scorePlayer;
  const inputs = scoreInputs;
  if (!player || !inputs || scoreSeeking || scoreBusy || offlineAbort || recorder || recordingStarting) return;
  if (!projectOpen) {
    status("Open a project folder before exporting an offline take.");
    return;
  }
  if (!Number.isInteger(player.duration) || player.duration < 30 || player.duration > 180 || player.fps < 1) {
    status("Offline export requires a whole-second score of 30–180 seconds.");
    return;
  }
  const [exportWidth, exportHeight] = snapshot.composition.stage.size;
  if (canvas.width !== exportWidth || canvas.height !== exportHeight) {
    status(`Offline export requires a ${exportWidth}×${exportHeight} stage.`);
    return;
  }
  const snapshot = structuredClone(inputs);
  let versions: Record<string, string>;
  try { versions = scorePackageVersions(snapshot); }
  catch (error) { status(`Cannot export score: ${describeError(error)}`); return; }
  const camera = stage.camera;
  const initialCamera = snapshot.composition.rigs?.length && !runtime.rigPaused
    ? player.initialCamera : undefined;
  const cameraSnapshot: OfflineTakeFile["camera"] = {
    rigPaused: runtime.rigPaused,
    position: initialCamera?.position ?? [camera.position.x, camera.position.y, camera.position.z],
    quaternion: initialCamera?.quaternion ?? [camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w],
    up: initialCamera?.up ?? [camera.up.x, camera.up.y, camera.up.z],
    fov: camera.fov, aspect: camera.aspect, near: camera.near, far: camera.far, zoom: camera.zoom,
  };
  const previousTime = player.currentTime;
  const previousTarget = cameraControls.target.clone();
  const previousCameraEnabled = cameraControls.enabled;
  const abort = new AbortController();
  offlineAbort = abort;
  offlineFinalizing = false;
  scorePlaying = false;
  scoreWantedTime = previousTime;
  cameraControls.enabled = false;
  setHelpersVisibleForRender(false);
  updateScoreControls();
  let result = "";
  let committedPath = "";
  try {
    status("Preparing offline export...");
    const writer = await store.createTakeWriter();
    await recordScore({
      canvas, player, target: writer, signal: abort.signal,
      render: () => runtime.render(),
      onProgress(completed, total) {
        if (completed === total) {
          offlineFinalizing = true;
          updateScoreControls();
          status("Finalizing offline take...");
        } else if (completed === 1 || completed % 60 === 0) {
          status(`Exporting offline: ${completed} / ${total} frames`);
        }
      },
    });
    committedPath = writer.path;
    const id = writer.path.slice("takes/".length, -".webm".length);
    const now = new Date().toISOString();
    const take: OfflineTakeFile = {
      format: "take", version: 2, id,
      performance: {
        composition: snapshot.composition.id, score: snapshot.score.id,
        ...(snapshot.score.base.variation ? { variation: snapshot.score.base.variation } : {}),
      },
      seed: snapshot.composition.seed, mode: "offline", deterministic: true,
      output: {
        file: writer.path, size: [exportWidth, exportHeight], fps: player.fps,
        mimeType: "video/webm;codecs=vp9,opus", duration: player.duration,
      },
      environment: { packages: versions, three: `0.${REVISION}.0` },
      inputs: snapshot, camera: cameraSnapshot, created: now, modified: now,
    };
    await writer.saveRecord(take);
    result = `Saved offline take ${id}.`;
  } catch (error) {
    if (committedPath) result = `Video saved at ${committedPath}, but its take record failed: ${describeError(error)}`;
    else if (error instanceof DOMException && error.name === "AbortError") result = "Offline export canceled; partial take removed.";
    else result = `Offline export failed: ${describeError(error)}`;
  } finally {
    offlineFinalizing = true;
    updateScoreControls();
    status("Restoring score preview...");
    try {
      await player.seek(previousTime, {
        batchSize: 10,
        onProgress: (time, target) => {
          if (time < target) status(`Restoring preview: ${time.toFixed(2)} / ${target.toFixed(2)} s`);
        },
      });
      if (runtime.rigPaused) {
        camera.position.set(...cameraSnapshot.position);
        camera.quaternion.set(...cameraSnapshot.quaternion);
        cameraControls.target.copy(previousTarget);
      } else {
        syncRigTarget();
      }
      scoreWantedTime = previousTime;
      updateScoreTime(previousTime, player.duration);
    } catch (error) {
      result += ` Could not restore score preview: ${describeError(error)}.`;
      result = exitScore(result);
    }
    cameraControls.enabled = previousCameraEnabled;
    offlineAbort = undefined;
    offlineFinalizing = false;
    setHelpersVisibleForRender(true);
    updateStudioControls();
    status(result);
  }
}

async function refreshVariationChoices(): Promise<void> {
  variationSelect.replaceChildren();
  const baseOption = document.createElement("option");
  baseOption.value = "";
  baseOption.textContent = "Base composition";
  variationSelect.append(baseOption);
  if (!projectOpen || !baseComposition) return;

  const ids = await store.listJson("variations");
  for (const id of ids) {
    try {
      const variation = await store.readJson<VariationFile>(`variations/${id}.json`);
      if (
        variation.format !== "variation" || variation.version !== 1
        || variation.base.composition !== baseComposition.id
      ) continue;
      const option = document.createElement("option");
      option.value = variation.id;
      option.textContent = variation.title;
      variationSelect.append(option);
    } catch (error) {
      status(`Could not load variation "${id}": ${error instanceof Error ? error.message : "invalid file"}`);
    }
  }
  variationSelect.value = activeVariation?.id ?? "";
}

async function refreshCompositionChoices(selectedId?: string): Promise<void> {
  if (!projectOpen) return;
  const ids = await store.listJson("compositions");
  if (baseComposition && !ids.includes(baseComposition.id)) ids.push(baseComposition.id);
  compositionSelect.replaceChildren();
  for (const id of ids.sort()) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = id;
    compositionSelect.append(option);
  }
  compositionSelect.value = selectedId ?? baseComposition.id;
  await refreshVariationChoices();
}

async function loadDemoScene(sceneId: keyof typeof demoSceneFiles): Promise<void> {
  const response = await fetch(demoSceneFiles[sceneId]);
  if (!response.ok) throw new Error(`Could not load demo scene (${response.status})`);
  const next = await response.json() as CompositionFile;
  if (applyBaseComposition(next, projectOpen ? `compositions/${next.id}.json` : "")) {
    if (projectOpen) await refreshCompositionChoices(next.id);
    if (!next.camera) setDemoCamera(sceneId);
    syncCameraPanel();
  }
}

async function saveEntryPreset(
  directory: string,
  definition: RegisteredDefinition,
  params: Record<string, unknown>,
  suggestedPrefix: string,
): Promise<void> {
  if (!projectOpen) {
    status("Open a project folder before saving a preset.");
    return;
  }
  const id = await promptText("Preset id", `my-${suggestedPrefix}`);
  if (!id) return;
  const safeId = projectId(id.trim());
  const title = await promptText("Preset title", safeId) ?? safeId;
  const preset: PresetFile = {
    format: "preset",
    version: 2,
    id: safeId,
    title,
    target: { definition: definition.id, apiVersion: definition.apiVersion },
    params,
  };
  try {
    await store.savePresetAt(directory, preset);
    await refreshProjectPresets();
    rebuildPanel();
    status(`Saved preset ${safeId}`);
  } catch (error) {
    status(error instanceof Error ? error.message : "Could not save preset");
  }
}

async function readPresetsFromDirectory(directory: string, expectedDefinition?: string): Promise<PresetFile[]> {
  const presets: PresetFile[] = [];
  for (const id of await store.listJson(directory)) {
    const preset = await store.readJson<PresetFile>(`${directory}/${id}.json`);
    if (preset.format !== "preset" || preset.version !== 2 || preset.id !== id) continue;
    const defId = expectedDefinition ?? preset.target?.definition;
    const def = defId ? registry.get(defId) : undefined;
    if (!def || preset.target?.definition !== def.id || preset.target.apiVersion !== def.apiVersion) continue;
    presets.push(preset);
  }
  return presets;
}

async function refreshProjectPresets(): Promise<void> {
  const presets: PresetFile[] = [];
  const generatorDefs = [
    fieldWind, terrain, sun, skyTemperate, skyDesert, skyAtmosphere, scatter,
    grass, wildflowers, rain, fireflies, fogBanks, waterOcean, rockFormations,
    flockingBirds, tree, orbitDots, sproutPatch, sand,
  ];
  for (const def of generatorDefs) {
    presets.push(...await readPresetsFromDirectory(`presets/generators/${def.id}`, def.id));
  }
  presets.push(...await readPresetsFromDirectory("presets/layers"));
  presets.push(...await readPresetsFromDirectory("presets/effects"));
  presets.push(...await readPresetsFromDirectory("presets/rigs"));
  projectPresets = presets;
}

async function openProject(): Promise<boolean> {
  scoreEditorFeedback.value = "";
  try {
    await store.openProject();
    projectOpen = true;
    projectPresets = [];
    await refreshProjectPresets();
    const compositionId = baseComposition.id;
    const path = `compositions/${compositionId}.json`;
    const existing = await store.listJson("compositions");
    let saved = structuredClone(baseComposition);
    if (existing.includes(compositionId)) {
      saved = await store.readJson<CompositionFile>(path);
      if (saved.format !== "composition" || saved.version !== 1) {
        throw new Error(`Unsupported composition file: ${compositionId}`);
      }
    } else {
      saved.created ??= new Date().toISOString();
      saved.modified = new Date().toISOString();
      await store.writeJson(path, saved);
    }
    if (!applyBaseComposition(saved, path)) return false;
    await refreshCompositionChoices(saved.id);
    await refreshScoreChoices();
    updateStudioControls();
    status(`Project folder opened. Composition saving, variations, and recording are ready.${runtime.deterministic ? "" : " This composition contains live-only, non-deterministic effects."}`);
    return true;
  } catch (error) {
    status(error instanceof Error ? error.message : "Could not open project");
    return false;
  }
}

function initializeElementDefinitions(): void {
  const definitions: RegisteredDefinition[] = [
    fieldWind,
    fieldTurbulence,
    fieldDensity,
    terrain,
    sun,
    skyTemperate,
    skyDesert,
    skyAtmosphere,
    scatter,
    grass,
    wildflowers,
    rain,
    fireflies,
    fogBanks,
    waterOcean,
    rockFormations,
    flockingBirds,
    tree,
    orbitDots,
    sproutPatch,
    sand,
  ];
  addDefinitionSelect.replaceChildren();
  for (const definition of definitions) {
    const option = document.createElement("option");
    option.value = definition.id;
    option.textContent = `${definition.id} · ${definition.title}`;
    addDefinitionSelect.append(option);
  }
  for (const definition of [dither, datamosh, colorGrade, bloom]) {
    const option = document.createElement("option");
    option.value = definition.id;
    option.textContent = `${definition.id} · ${definition.title}`;
    addEffectDefinitionSelect.append(option);
  }
  for (const definition of [orbitRig, pathRig, driftRig, threePointRig, ambientHemiRig]) {
    const option = document.createElement("option");
    option.value = definition.id;
    option.textContent = `${definition.id} · ${definition.title}`;
    addRigDefinitionSelect.append(option);
  }
}

function createElementId(definitionId: string): string {
  const baseId = definitionId.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  const existing = new Set(baseComposition.elements.flatMap((element) => [
    element.id,
    ...(element.layers ?? []).map((layer) => layer.id),
  ]));
  for (const effect of baseComposition.effects ?? []) existing.add(effect.id);
  for (const rig of baseComposition.rigs ?? []) existing.add(rig.id);
  let suffix = 1;
  while (existing.has(`${baseId}-${suffix}`)) suffix += 1;
  return `${baseId}-${suffix}`;
}

async function saveCompositionAs(): Promise<void> {
  if (!projectOpen) {
    status("Open a project folder first");
    return;
  }
  const suggestedId = `${baseComposition.id}-copy`;
  const rawId = await promptText("Composition id", suggestedId);
  if (!rawId) return;
  const id = rawId.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!id) {
    status("Composition id cannot be empty");
    return;
  }
  const existing = await store.listJson("compositions");
  if (existing.includes(id)) {
    status(`Composition "${id}" already exists`);
    return;
  }
  const title = await promptText("Composition title", baseComposition.title) ?? baseComposition.title;
  const now = new Date().toISOString();
  const copy = structuredClone(baseComposition);
  copy.id = id;
  copy.title = title;
  copy.created = now;
  copy.modified = now;
  const path = `compositions/${id}.json`;
  try {
    await store.writeJson(path, copy);
    if (applyBaseComposition(copy, path)) {
      await refreshCompositionChoices(id);
      status(`Saved composition ${title}`);
    }
  } catch (error) {
    status(error instanceof Error ? error.message : "Could not save composition");
  }
}

async function createVariation(): Promise<void> {
  if (!projectOpen) {
    status("Open a project folder first");
    return;
  }
  const id = await promptText("Variation id", `${baseComposition.id}-variation`);
  if (!id) return;
  const safeId = id.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!safeId) {
    status("Variation id cannot be empty");
    return;
  }
  const existing = await store.listJson("variations");
  if (existing.includes(safeId)) {
    status(`Variation "${safeId}" already exists`);
    return;
  }
  const title = await promptText("Variation title", safeId) ?? safeId;
  const now = new Date().toISOString();
  const variation: VariationFile = {
    format: "variation",
    version: 1,
    id: safeId,
    title,
    base: { composition: baseComposition.id },
    overrides: {},
    created: now,
    modified: now,
  };
  const path = `variations/${safeId}.json`;
  try {
    await store.writeJson(path, variation);
    if (applyActiveVariation(variation, path)) {
      await refreshVariationChoices();
      status(`Created variation ${title}`);
    }
  } catch (error) {
    status(error instanceof Error ? error.message : "Could not create variation");
  }
}

async function selectVariation(id: string): Promise<void> {
  if (!id) {
    if (applyBaseComposition(baseComposition, compositionPath)) {
      await refreshVariationChoices();
    }
    return;
  }
  const path = `variations/${id}.json`;
  try {
    const variation = await store.readJson<VariationFile>(path);
    if (variation.format !== "variation" || variation.version !== 1) {
      throw new Error(`Unsupported variation file: ${id}`);
    }
    applyActiveVariation(variation, path);
  } catch (error) {
    variationSelect.value = activeVariation?.id ?? "";
    status(error instanceof Error ? error.message : `Could not load variation ${id}`);
  }
}

async function selectComposition(id: string): Promise<void> {
  if (!id || id === baseComposition.id) return;
  const path = `compositions/${id}.json`;
  try {
    const next = await store.readJson<CompositionFile>(path);
    if (next.format !== "composition" || next.version !== 1) {
      throw new Error(`Unsupported composition file: ${id}`);
    }
    if (applyBaseComposition(next, path)) {
      await refreshCompositionChoices(id);
    }
  } catch (error) {
    status(error instanceof Error ? error.message : `Could not load composition ${id}`);
  }
}

function setCleanView(enabled: boolean): void {
  document.body.classList.toggle("clean-stage", enabled);
  cleanViewButton.setAttribute("aria-pressed", String(enabled));
  cleanViewButton.textContent = enabled ? "Exit clean view" : "Clean view";
  exitCleanViewButton.hidden = !enabled;
}

function setRecordingUi(recording: boolean): void {
  startRecordingButton.hidden = recording;
  stopRecordingButton.hidden = !recording;
  controls.inert = recording;
  projectActions.inert = recording;
  studioToolbar.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("button, select").forEach((control) => {
    control.disabled = recording && control !== stopRecordingButton;
  });
  if (!recording) {
    setHelpersVisibleForRender(true);
    updateStudioControls();
  }
  updateScoreControls();
}

function packageVersionsForTake(): Record<string, string> {
  const versions: Record<string, string> = {};
  for (const element of baseComposition.elements) {
    const definition = registry.get(element.definition);
    if (definition) versions[element.definition] = definition.version;
    for (const layer of element.layers ?? []) {
      const layerDefinition = registry.get(layer.definition);
      if (layerDefinition) versions[layer.definition] = layerDefinition.version;
    }
  }
  for (const effect of composition.effects ?? []) {
    const definition = registry.get(effect.definition);
    if (effect.enabled !== false && definition) versions[effect.definition] = definition.version;
  }
  for (const rig of composition.rigs ?? []) {
    const definition = registry.get(rig.definition);
    if (definition) versions[rig.definition] = definition.version;
  }
  return versions;
}

async function finishRecording(): Promise<void> {
  if (!recorder) return;
  if (recordingTimer !== undefined) window.clearTimeout(recordingTimer);
  recordingTimer = undefined;
  const currentRecorder = recorder;
  recorder = undefined;
  try {
    const output: RecorderOutput = await currentRecorder.stop();
    const duration = (performance.now() - recordingStartedAt) / 1000;
    await currentRecorder.dispose();
    if (duration < 29.5 || duration > 180.5) {
      setRecordingUi(false);
      status("Take discarded: recordings must be between 30 and 180 seconds");
      return;
    }
    const id = `take-${crypto.randomUUID()}`;
    const videoPath = `takes/${id}.webm`;
    const now = new Date().toISOString();
    const take: TakeFile = {
      format: "take",
      version: 1,
      id,
      performance: {
        composition: baseComposition.id,
        ...(activeVariation ? { variation: activeVariation.id } : {}),
      },
      seed: baseComposition.seed,
      mode: "live",
      deterministic: runtime.deterministic,
      output: {
        file: videoPath,
        size: [...baseComposition.stage.size] as [number, number],
        fps: baseComposition.stage.fps,
        mimeType: output.mimeType,
      },
      environment: {
        packages: packageVersionsForTake(),
        three: `0.${REVISION}.0`,
      },
      created: now,
      modified: now,
    };
    await store.writeBlob(videoPath, output.blob);
    await store.writeJson(`takes/${id}.json`, take);
    setRecordingUi(false);
    status(`Saved take ${id}`);
  } catch (error) {
    setRecordingUi(false);
    status(error instanceof Error ? error.message : "Could not save recording");
    await currentRecorder.dispose().catch((disposeError: unknown) => {
      status(disposeError instanceof Error ? disposeError.message : "Could not clean up the recorder");
    });
  }
}

let recordingStartedAt = 0;

async function startRecording(): Promise<void> {
  if (!projectOpen) {
    status("Open a project folder before recording");
    return;
  }
  if (recorder || recordingStarting) {
    status("A recording is already in progress");
    return;
  }
  const [width, height] = baseComposition.stage.size;
  const fps = baseComposition.stage.fps;
  if (canvas.width !== width || canvas.height !== height) {
    status(`Recording requires a ${width}×${height} stage`);
    return;
  }
  const duration = Number(recordDurationSelect.value);
  if (!Number.isInteger(duration) || duration < 30 || duration > 180) {
    status("Recording duration must be between 30 and 180 seconds");
    return;
  }
  recordingStarting = true;
  const liveRecorder = new LiveCanvasRecorder(canvas, fps);
  recorder = liveRecorder;
  setHelpersVisibleForRender(false);
  setRecordingUi(true);
  stopRecordingButton.disabled = true;
  try {
    baseComposition.modified = new Date().toISOString();
    const persistence: Promise<void>[] = [store.writeJson(compositionPath, baseComposition)];
    lastCompositionJson = JSON.stringify(baseComposition);
    if (activeVariation) {
      activeVariation.modified = new Date().toISOString();
      persistence.push(store.writeJson(variationPath, activeVariation));
    }
    const startPromise = liveRecorder.start();
    const persistencePromise = Promise.all(persistence).then(
      () => undefined,
      (error: unknown) => ({ error }),
    );
    await startPromise;
    recordingStartedAt = performance.now();
    stopRecordingButton.disabled = false;
    recordingTimer = window.setTimeout(() => void finishRecording(), duration * 1000);
    status(`Recording ${LIVE_RECORDING_MIME} for up to ${duration} seconds`);
    const persistenceFailure = await persistencePromise;
    if (persistenceFailure) throw persistenceFailure.error;
  } catch (error) {
    if (recordingTimer !== undefined) window.clearTimeout(recordingTimer);
    recordingTimer = undefined;
    recorder = undefined;
    setRecordingUi(false);
    await liveRecorder.dispose().catch((disposeError: unknown) => {
      status(disposeError instanceof Error ? disposeError.message : "Could not clean up the recorder");
    });
    status(error instanceof Error ? error.message : "Could not start recording");
  } finally {
    recordingStarting = false;
    updateScoreControls();
  }
}

async function main(): Promise<void> {
  const response = await fetch("/composition.json");
  const initialComposition = await response.json() as CompositionFile;
  composition = structuredClone(initialComposition);
  baseComposition = structuredClone(initialComposition);
  initializeElementDefinitions();
  if (applyBaseComposition(initialComposition)) {
    status("Demo only — open a project folder to save, create variations, or record.");
  }
  await refreshScoreChoices();
  const stageClock = new PerformanceClock();
  stage.start(stageClock, (clock) => {
    if (offlineAbort) return;
    if (scorePlayer) {
      if (scorePlaying && !scoreSeeking) {
        try {
          scoreWantedTime = Math.min(scorePlayer.duration, scoreWantedTime + clock.dt);
          scorePlayer.advanceTo(scoreWantedTime);
          updateScoreTime(scorePlayer.currentTime, scorePlayer.duration);
          showScoreWarnings(scorePlayer);
          if (scorePlayer.currentTime >= scorePlayer.duration) {
            scorePlaying = false;
            status("Score finished.");
            updateScoreControls();
          }
        } catch (error) {
          exitScore(`Score playback failed: ${error instanceof Error ? error.message : String(error)}.`);
        }
      }
    } else if (!scoreBusy) {
      if (cameraLookAtMode === "element") applyLookAtElementTarget();
      runtime.clock.advance(clock.dt);
      runtime.update();
    }
    if (rigConfigured() && !runtime.rigPaused) syncRigTarget();
    else if (scorePlayer && runtime.scoreCameraTarget) {
      cameraControls.target.set(...runtime.scoreCameraTarget);
    } else if (cameraLookAtMode !== "none") cameraControls.update();
    fieldVisualizer.update(runtime, runtime.clock.t);
    syncCameraPanel();
  }, () => { if (!offlineAbort) runtime.render(); });

  openProjectButton.addEventListener("click", () => void openProject());
  saveCompositionButton.addEventListener("click", () => void writeActiveComposition());
  saveCompositionAsButton.addEventListener("click", () => void saveCompositionAs());
  undoEditButton.addEventListener("click", undoEdit);
  redoEditButton.addEventListener("click", redoEdit);
  panelFilterInput.addEventListener("input", applyPanelFilter);
  addElementButton.addEventListener("click", () => {
    const definition = registry.get(addDefinitionSelect.value);
    if (!definition || (!("members" in definition) && definition.role !== "generator" && definition.role !== "field" && definition.role !== "simulation")) {
      status("Choose a generator, field, simulation, or bundle to add");
      return;
    }
    editBaseComposition((draft) => {
      draft.elements.push({
        id: createElementId(definition.id),
        definition: definition.id,
        params: {},
      });
    });
  });
  addEffectButton.addEventListener("click", () => {
    const definition = registry.get(addEffectDefinitionSelect.value);
    if (!definition || "members" in definition || definition.role !== "effect") {
      status("Choose an effect to add");
      return;
    }
    editBaseComposition((draft) => {
      draft.effects ??= [];
      draft.effects.push({ id: createElementId(definition.id), definition: definition.id });
    });
  });
  addRigDefinitionSelect.addEventListener("change", updateStudioControls);
  addRigButton.addEventListener("click", () => {
    const definition = registry.get(addRigDefinitionSelect.value);
    if (!definition || "members" in definition || definition.role !== "rig") {
      status("Choose a camera rig to add");
      return;
    }
    editBaseComposition((draft) => {
      draft.rigs ??= [];
      draft.rigs.push({ id: createElementId(definition.id), definition: definition.id });
    });
  });
  createVariationButton.addEventListener("click", () => void createVariation());
  saveVariationButton.addEventListener("click", () => void writeActiveVariation());
  variationSelect.addEventListener("change", () => void selectVariation(variationSelect.value));
  loadScoreButton.addEventListener("click", () => void loadScore());
  newScoreButton.addEventListener("click", () => void openScoreEditor(true));
  editScoreButton.addEventListener("click", () => void openScoreEditor(false));
  refreshScoresButton.addEventListener("click", () => {
    void refreshScoreChoices().catch((error: unknown) => {
      status(error instanceof Error ? error.message : "Could not list scores");
    });
  });
  exitScoreButton.addEventListener("click", () => exitScore());
  restartScoreButton.addEventListener("click", () => void seekScore(0));
  exportScoreButton.addEventListener("click", () => void exportScore());
  cancelExportButton.addEventListener("click", () => {
    offlineAbort?.abort();
    cancelExportButton.disabled = true;
    status("Canceling offline export...");
  });
  scorePosition.addEventListener("input", () => void seekScore(Number(scorePosition.value)));
  playScoreButton.addEventListener("click", () => {
    const player = scorePlayer;
    if (!player) return;
    if (scorePlaying) {
      scorePlaying = false;
      scoreWantedTime = player.currentTime;
      status(`Score paused at ${player.currentTime.toFixed(2)} s.`);
      updateScoreControls();
    } else if (player.currentTime >= player.duration) {
      void seekScore(0, 0);
    } else if (player.isPartial) {
      void seekScore(player.frameTime, player.currentTime);
    } else {
      scoreWantedTime = player.currentTime;
      scorePlaying = true;
      updateScoreControls();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && scorePlaying && scorePlayer) {
      scorePlaying = false;
      scoreWantedTime = scorePlayer.currentTime;
      status("Score paused while the page is hidden.");
      updateScoreControls();
    }
  });
  compositionSelect.addEventListener("change", () => void selectComposition(compositionSelect.value));
  demoSceneSelect.addEventListener("change", () => {
    const sceneId = demoSceneSelect.value as keyof typeof demoSceneFiles;
    if (!(sceneId in demoSceneFiles)) {
      status(`Unknown demo scene: ${demoSceneSelect.value}`);
      return;
    }
    void loadDemoScene(sceneId).catch((error: unknown) => {
      status(error instanceof Error ? error.message : "Could not load demo scene");
    });
  });
  cleanViewButton.addEventListener("click", () => {
    setCleanView(!document.body.classList.contains("clean-stage"));
  });
  exitCleanViewButton.addEventListener("click", () => setCleanView(false));
  document.addEventListener("keydown", (event) => {
    const active = document.activeElement;
    const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement;
    if (event.key === "Escape") {
      if (document.body.classList.contains("clean-stage")) setCleanView(false);
      else if (selectedElementId) selectElement(undefined);
      return;
    }
    if (typing) return;
    if (event.metaKey || event.ctrlKey) {
      const modKey = event.key.toLowerCase();
      if (modKey === "z") {
        event.preventDefault();
        if (event.shiftKey) redoEdit();
        else undoEdit();
      } else if (modKey === "y") {
        event.preventDefault();
        redoEdit();
      }
      return;
    }
    if (event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "w") setGizmoMode("translate");
    else if (key === "e") setGizmoMode("rotate");
    else if (key === "r") setGizmoMode("scale");
    else if (key === "g") toggleGrid();
    else if (key === "f") {
      const container = selectedElementId ? runtime.getElementContainer(selectedElementId) : undefined;
      pauseCameraRig();
      cameraLookAtMode = "point";
      if (container) frameObject(container);
      else frameObjects(frameableSceneObjects());
      syncCameraPanel();
    }
  });
  startRecordingButton.addEventListener("click", () => void startRecording());
  stopRecordingButton.addEventListener("click", () => void finishRecording());
  updateStudioControls();

  reloadTimer = window.setInterval(() => {
    if (!projectOpen || activeVariation || !compositionPath || scoreBusy || scorePlayer || scoreEditor) return;
    void store.readJson<CompositionFile>(compositionPath).then((next) => {
      if (scoreBusy || scorePlayer || scoreEditor) return;
      const json = JSON.stringify(next);
      if (json === lastCompositionJson) return;
      if (applyBaseComposition(next, compositionPath)) {
        lastCompositionJson = json;
      }
    }).catch((error: unknown) => {
      status(error instanceof Error ? error.message : "Could not reload composition");
    });
  }, 1500);
}

window.addEventListener("beforeunload", (event) => {
  if (scoreEditor?.dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});

window.addEventListener("pagehide", () => {
  offlineAbort?.abort();
  scoreSeekAbort?.abort();
  scorePlayer?.dispose();
  if (reloadTimer !== undefined) window.clearInterval(reloadTimer);
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  if (variationSaveTimer !== undefined) window.clearTimeout(variationSaveTimer);
  if (recordingTimer !== undefined) window.clearTimeout(recordingTimer);
  if (recorder) {
    void recorder.dispose().catch((error: unknown) => {
      console.error("Could not stop the recorder during page unload", error);
    });
  }
  cameraControls.dispose();
});

void main();
