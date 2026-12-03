export type CameraLookAtMode = "point" | "element" | "none";

export interface CameraSettings {
  fov: number;
  near: number;
  far: number;
  zoom: number;
}

export interface CameraConstraints {
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
  limitAzimuth: boolean;
  minAzimuthAngle: number;
  maxAzimuthAngle: number;
  enableDamping: boolean;
  dampingFactor: number;
  enablePan: boolean;
  enableZoom: boolean;
  enableRotate: boolean;
}

export interface CameraState {
  position: [number, number, number];
  rotation: [number, number, number];
  lookAtMode: CameraLookAtMode;
  lookAtPoint: [number, number, number];
  lookAtElementId: string;
  settings: CameraSettings;
  constraints: CameraConstraints;
}

export interface CameraElementOption {
  id: string;
  label: string;
}

export interface CameraControlsOptions {
  initial: CameraState;
  elements?: CameraElementOption[];
  onPositionChange: (position: [number, number, number]) => void;
  onRotationChange: (rotation: [number, number, number]) => void;
  onLookAtModeChange: (mode: CameraLookAtMode) => void;
  onLookAtPointChange: (point: [number, number, number]) => void;
  onLookAtElementChange: (elementId: string) => void;
  onSettingsChange: (changed: Partial<CameraSettings>) => void;
  onConstraintsChange: (changed: Partial<CameraConstraints>) => void;
}

export interface CameraControlsController {
  sync(state: CameraState): void;
  setElements(elements: CameraElementOption[]): void;
  setRigStatus(active: boolean, paused: boolean): void;
}

function formatNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Number(value.toFixed(decimals));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function isFocused(element: HTMLElement): boolean {
  return typeof document !== "undefined" && document.activeElement === element;
}

function setInputValue(input: HTMLInputElement, value: number, decimals = 2): void {
  if (isFocused(input)) return;
  const formatted = formatNumber(value, decimals);
  if (input.value !== formatted) input.value = formatted;
}

function setCheckboxValue(input: HTMLInputElement, checked: boolean): void {
  if (isFocused(input)) return;
  if (input.checked !== checked) input.checked = checked;
}

function createVec3Row(
  groupName: string,
  initial: [number, number, number],
  step: number,
  onChange: (next: [number, number, number]) => void,
): { row: HTMLDivElement; inputs: [HTMLInputElement, HTMLInputElement, HTMLInputElement] } {
  const row = document.createElement("div");
  row.className = "generic-axis-row";
  row.dataset.cameraAxis = groupName;
  const current: [number, number, number] = [...initial];
  const inputs: HTMLInputElement[] = [];

  for (let index = 0; index < 3; index += 1) {
    const axisName = ["X", "Y", "Z"][index] ?? "";
    const label = document.createElement("label");
    label.className = "generic-axis";
    label.textContent = axisName;
    const input = document.createElement("input");
    input.type = "number";
    input.step = String(step);
    input.value = formatNumber(current[index]);
    input.setAttribute("aria-label", `${groupName} ${axisName}`);
    input.addEventListener("input", () => {
      const parsed = Number(input.value);
      if (!Number.isFinite(parsed)) return;
      current[index] = parsed;
      onChange([...current] as [number, number, number]);
    });
    label.append(input);
    row.append(label);
    inputs.push(input);
  }

  return {
    row,
    inputs: inputs as [HTMLInputElement, HTMLInputElement, HTMLInputElement],
  };
}

function createNumberField(
  container: HTMLElement,
  labelText: string,
  initial: number,
  options: { min?: number; max?: number; step?: number; decimals?: number; ariaLabel?: string },
  onChange: (value: number) => void,
): HTMLInputElement {
  const label = document.createElement("label");
  label.textContent = labelText;
  const input = document.createElement("input");
  input.type = "number";
  if (options.min !== undefined) input.min = String(options.min);
  if (options.max !== undefined) input.max = String(options.max);
  input.step = String(options.step ?? 0.1);
  input.value = formatNumber(initial, options.decimals ?? 2);
  if (options.ariaLabel) input.setAttribute("aria-label", options.ariaLabel);
  input.addEventListener("input", () => {
    const parsed = Number(input.value);
    if (Number.isFinite(parsed)) onChange(parsed);
  });
  label.append(input);
  container.append(label);
  return input;
}

function createCheckboxField(
  container: HTMLElement,
  labelText: string,
  initial: boolean,
  onChange: (checked: boolean) => void,
): HTMLInputElement {
  const label = document.createElement("label");
  label.textContent = labelText;
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = initial;
  input.addEventListener("change", () => onChange(input.checked));
  label.append(input);
  container.append(label);
  return input;
}

export function renderCameraControls(
  container: HTMLElement,
  options: CameraControlsOptions,
): CameraControlsController {
  container.replaceChildren();

  const header = document.createElement("div");
  header.className = "camera-panel-header";
  const heading = document.createElement("h3");
  heading.textContent = "Camera";
  const rigBadge = document.createElement("span");
  rigBadge.className = "camera-rig-badge";
  rigBadge.hidden = true;
  header.append(heading, rigBadge);
  container.append(header);

  const state: CameraState = {
    position: [...options.initial.position],
    rotation: [...options.initial.rotation],
    lookAtMode: options.initial.lookAtMode,
    lookAtPoint: [...options.initial.lookAtPoint],
    lookAtElementId: options.initial.lookAtElementId,
    settings: { ...options.initial.settings },
    constraints: { ...options.initial.constraints },
  };

  // Position & Orientation
  const transformGroup = document.createElement("fieldset");
  transformGroup.className = "generic-controls";
  const transformLegend = document.createElement("legend");
  transformLegend.textContent = "Transform";
  transformGroup.append(transformLegend);

  const posHeading = document.createElement("span");
  posHeading.className = "generic-axis-heading";
  posHeading.textContent = "Position";
  transformGroup.append(posHeading);
  const posRow = createVec3Row("Camera position", state.position, 0.5, (next) => {
    state.position = next;
    options.onPositionChange(next);
  });
  transformGroup.append(posRow.row);

  const rotHeading = document.createElement("span");
  rotHeading.className = "generic-axis-heading";
  rotHeading.textContent = "Orientation (°)";
  transformGroup.append(rotHeading);
  const rotRow = createVec3Row("Camera orientation", state.rotation, 1, (next) => {
    state.rotation = next;
    options.onRotationChange(next);
  });
  transformGroup.append(rotRow.row);
  container.append(transformGroup);

  // Look-At
  const lookAtGroup = document.createElement("fieldset");
  lookAtGroup.className = "generic-controls";
  const lookAtLegend = document.createElement("legend");
  lookAtLegend.textContent = "Look-At";
  lookAtGroup.append(lookAtLegend);

  const modeLabel = document.createElement("label");
  modeLabel.textContent = "Target mode";
  const modeSelect = document.createElement("select");
  modeSelect.setAttribute("aria-label", "Look-at mode");
  for (const [value, text] of [
    ["point", "Point"],
    ["element", "Scene element"],
    ["none", "Free orientation"],
  ] as const) {
    modeSelect.append(new Option(text, value));
  }
  modeSelect.value = state.lookAtMode;
  modeLabel.append(modeSelect);
  lookAtGroup.append(modeLabel);

  const lookAtPointWrapper = document.createElement("div");
  const lookAtPointRow = createVec3Row("Look-at point", state.lookAtPoint, 0.5, (next) => {
    state.lookAtPoint = next;
    options.onLookAtPointChange(next);
  });
  lookAtPointWrapper.append(lookAtPointRow.row);
  lookAtGroup.append(lookAtPointWrapper);

  const elementLabel = document.createElement("label");
  elementLabel.textContent = "Element";
  const elementSelect = document.createElement("select");
  elementSelect.setAttribute("aria-label", "Look-at element");
  elementLabel.append(elementSelect);
  lookAtGroup.append(elementLabel);

  function updateLookAtVisibility(mode: CameraLookAtMode): void {
    lookAtPointWrapper.hidden = mode !== "point";
    elementLabel.hidden = mode !== "element";
  }

  modeSelect.addEventListener("change", () => {
    const mode = modeSelect.value as CameraLookAtMode;
    state.lookAtMode = mode;
    updateLookAtVisibility(mode);
    options.onLookAtModeChange(mode);
  });

  elementSelect.addEventListener("change", () => {
    state.lookAtElementId = elementSelect.value;
    options.onLookAtElementChange(elementSelect.value);
  });

  updateLookAtVisibility(state.lookAtMode);
  container.append(lookAtGroup);

  // Lens & Camera Settings
  const settingsDetails = document.createElement("details");
  settingsDetails.className = "camera-subsection";
  settingsDetails.open = true;
  const settingsSummary = document.createElement("summary");
  settingsSummary.textContent = "Lens & Settings";
  settingsDetails.append(settingsSummary);

  const fovInput = createNumberField(
    settingsDetails,
    "FOV (°)",
    state.settings.fov,
    { min: 5, max: 150, step: 1, decimals: 1, ariaLabel: "Camera FOV" },
    (fov) => options.onSettingsChange({ fov }),
  );
  const nearInput = createNumberField(
    settingsDetails,
    "Near",
    state.settings.near,
    { min: 0.01, max: 1000, step: 0.05, decimals: 2, ariaLabel: "Camera near plane" },
    (near) => options.onSettingsChange({ near }),
  );
  const farInput = createNumberField(
    settingsDetails,
    "Far",
    state.settings.far,
    { min: 10, max: 100000, step: 50, decimals: 0, ariaLabel: "Camera far plane" },
    (far) => options.onSettingsChange({ far }),
  );
  const zoomInput = createNumberField(
    settingsDetails,
    "Zoom",
    state.settings.zoom,
    { min: 0.1, max: 20, step: 0.1, decimals: 2, ariaLabel: "Camera zoom" },
    (zoom) => options.onSettingsChange({ zoom }),
  );
  container.append(settingsDetails);

  // Constraints
  const constraintsDetails = document.createElement("details");
  constraintsDetails.className = "camera-subsection";
  const constraintsSummary = document.createElement("summary");
  constraintsSummary.textContent = "Constraints";
  constraintsDetails.append(constraintsSummary);

  const minDistInput = createNumberField(
    constraintsDetails,
    "Min distance",
    state.constraints.minDistance,
    { min: 0.01, max: 10000, step: 1, decimals: 2, ariaLabel: "Min distance" },
    (minDistance) => options.onConstraintsChange({ minDistance }),
  );
  const maxDistInput = createNumberField(
    constraintsDetails,
    "Max distance",
    state.constraints.maxDistance,
    { min: 1, max: 100000, step: 10, decimals: 0, ariaLabel: "Max distance" },
    (maxDistance) => options.onConstraintsChange({ maxDistance }),
  );
  const minPolarInput = createNumberField(
    constraintsDetails,
    "Min polar (°)",
    state.constraints.minPolarAngle,
    { min: 0, max: 180, step: 1, decimals: 1, ariaLabel: "Min polar angle" },
    (minPolarAngle) => options.onConstraintsChange({ minPolarAngle }),
  );
  const maxPolarInput = createNumberField(
    constraintsDetails,
    "Max polar (°)",
    state.constraints.maxPolarAngle,
    { min: 0, max: 180, step: 1, decimals: 1, ariaLabel: "Max polar angle" },
    (maxPolarAngle) => options.onConstraintsChange({ maxPolarAngle }),
  );
  const limitAzimuthInput = createCheckboxField(
    constraintsDetails,
    "Limit azimuth",
    state.constraints.limitAzimuth,
    (limitAzimuth) => {
      minAzimuthInput.disabled = !limitAzimuth;
      maxAzimuthInput.disabled = !limitAzimuth;
      options.onConstraintsChange({ limitAzimuth });
    },
  );
  const minAzimuthInput = createNumberField(
    constraintsDetails,
    "Min azimuth (°)",
    state.constraints.minAzimuthAngle,
    { min: -180, max: 180, step: 1, decimals: 1, ariaLabel: "Min azimuth angle" },
    (minAzimuthAngle) => options.onConstraintsChange({ minAzimuthAngle }),
  );
  const maxAzimuthInput = createNumberField(
    constraintsDetails,
    "Max azimuth (°)",
    state.constraints.maxAzimuthAngle,
    { min: -180, max: 180, step: 1, decimals: 1, ariaLabel: "Max azimuth angle" },
    (maxAzimuthAngle) => options.onConstraintsChange({ maxAzimuthAngle }),
  );
  minAzimuthInput.disabled = !state.constraints.limitAzimuth;
  maxAzimuthInput.disabled = !state.constraints.limitAzimuth;

  const enableDampingInput = createCheckboxField(
    constraintsDetails,
    "Damping",
    state.constraints.enableDamping,
    (enableDamping) => options.onConstraintsChange({ enableDamping }),
  );
  const dampingFactorInput = createNumberField(
    constraintsDetails,
    "Damping factor",
    state.constraints.dampingFactor,
    { min: 0.01, max: 1, step: 0.01, decimals: 2, ariaLabel: "Damping factor" },
    (dampingFactor) => options.onConstraintsChange({ dampingFactor }),
  );
  const enableRotateInput = createCheckboxField(
    constraintsDetails,
    "Allow rotate",
    state.constraints.enableRotate,
    (enableRotate) => options.onConstraintsChange({ enableRotate }),
  );
  const enablePanInput = createCheckboxField(
    constraintsDetails,
    "Allow pan",
    state.constraints.enablePan,
    (enablePan) => options.onConstraintsChange({ enablePan }),
  );
  const enableZoomInput = createCheckboxField(
    constraintsDetails,
    "Allow zoom",
    state.constraints.enableZoom,
    (enableZoom) => options.onConstraintsChange({ enableZoom }),
  );
  container.append(constraintsDetails);

  function setElements(elements: CameraElementOption[]): void {
    const previous = state.lookAtElementId;
    elementSelect.replaceChildren();
    if (elements.length === 0) {
      elementSelect.append(new Option("(no scene elements)", ""));
      elementSelect.disabled = true;
      state.lookAtElementId = "";
      return;
    }
    elementSelect.disabled = false;
    for (const item of elements) {
      elementSelect.append(new Option(item.label, item.id));
    }
    if (elements.some((item) => item.id === previous)) {
      elementSelect.value = previous;
      state.lookAtElementId = previous;
    } else {
      elementSelect.value = elements[0].id;
      state.lookAtElementId = elements[0].id;
    }
  }

  setElements(options.elements ?? []);

  return {
    setElements,
    setRigStatus(active: boolean, paused: boolean): void {
      if (!active) {
        rigBadge.hidden = true;
        rigBadge.textContent = "";
      } else {
        rigBadge.hidden = false;
        rigBadge.textContent = paused ? "Rig paused" : "Rig active";
        rigBadge.dataset.state = paused ? "paused" : "active";
      }
    },
    sync(next: CameraState): void {
      for (let i = 0; i < 3; i += 1) {
        setInputValue(posRow.inputs[i], next.position[i]);
        setInputValue(rotRow.inputs[i], next.rotation[i], 1);
        setInputValue(lookAtPointRow.inputs[i], next.lookAtPoint[i]);
      }
      state.position = [...next.position];
      state.rotation = [...next.rotation];
      state.lookAtPoint = [...next.lookAtPoint];

      if (!isFocused(modeSelect) && modeSelect.value !== next.lookAtMode) {
        modeSelect.value = next.lookAtMode;
      }
      state.lookAtMode = next.lookAtMode;
      updateLookAtVisibility(next.lookAtMode);

      if (!isFocused(elementSelect) && next.lookAtElementId && elementSelect.value !== next.lookAtElementId) {
        if ([...elementSelect.options].some((opt) => opt.value === next.lookAtElementId)) {
          elementSelect.value = next.lookAtElementId;
        }
      }
      state.lookAtElementId = next.lookAtElementId;

      setInputValue(fovInput, next.settings.fov, 1);
      setInputValue(nearInput, next.settings.near, 2);
      setInputValue(farInput, next.settings.far, 0);
      setInputValue(zoomInput, next.settings.zoom, 2);

      setInputValue(minDistInput, next.constraints.minDistance, 2);
      setInputValue(maxDistInput, next.constraints.maxDistance, 0);
      setInputValue(minPolarInput, next.constraints.minPolarAngle, 1);
      setInputValue(maxPolarInput, next.constraints.maxPolarAngle, 1);
      setCheckboxValue(limitAzimuthInput, next.constraints.limitAzimuth);
      minAzimuthInput.disabled = !next.constraints.limitAzimuth;
      maxAzimuthInput.disabled = !next.constraints.limitAzimuth;
      setInputValue(minAzimuthInput, next.constraints.minAzimuthAngle, 1);
      setInputValue(maxAzimuthInput, next.constraints.maxAzimuthAngle, 1);
      setCheckboxValue(enableDampingInput, next.constraints.enableDamping);
      setInputValue(dampingFactorInput, next.constraints.dampingFactor, 2);
      setCheckboxValue(enableRotateInput, next.constraints.enableRotate);
      setCheckboxValue(enablePanInput, next.constraints.enablePan);
      setCheckboxValue(enableZoomInput, next.constraints.enableZoom);
    },
  };
}
