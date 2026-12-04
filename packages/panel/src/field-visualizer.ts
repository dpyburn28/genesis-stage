export interface FieldVisualizerState {
  capability: string;
  resolution: number;
  extent: number;
  heightOffset: number;
  yLayers: number;
  layerSpacing: number;
  scale: number;
  opacity: number;
  followTerrain: boolean;
}

export interface FieldVisualizerControlsOptions {
  initial: FieldVisualizerState;
  capabilities: string[];
  onChange: (changed: Partial<FieldVisualizerState>) => void;
}

export interface FieldVisualizerControlsController {
  sync(state: FieldVisualizerState, capabilities: string[]): void;
}

function isFocused(element: HTMLElement): boolean {
  return typeof document !== "undefined" && document.activeElement === element;
}

export function renderFieldVisualizerControls(
  container: HTMLElement,
  options: FieldVisualizerControlsOptions,
): FieldVisualizerControlsController {
  container.replaceChildren();

  const heading = document.createElement("h3");
  heading.textContent = "Field Visualizer";
  container.append(heading);

  const state: FieldVisualizerState = { ...options.initial };

  const capLabel = document.createElement("label");
  capLabel.textContent = "Field";
  const capSelect = document.createElement("select");
  capSelect.setAttribute("aria-label", "Field visualizer capability");
  capLabel.append(capSelect);
  container.append(capLabel);

  const body = document.createElement("div");
  body.className = "field-viz-params";
  container.append(body);

  const addRange = (
    labelText: string,
    key: "resolution" | "extent" | "heightOffset" | "yLayers" | "layerSpacing" | "scale" | "opacity",
    min: number,
    max: number,
    step: number,
    integer = false,
  ) => {
    const label = document.createElement("label");
    label.textContent = labelText;
    const row = document.createElement("div");
    row.className = "panel-range-row";
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(state[key]);
    input.setAttribute("aria-label", `Field visualizer ${labelText.toLowerCase()}`);
    const readout = document.createElement("output");
    readout.className = "panel-range-value";
    readout.value = String(state[key]);
    input.addEventListener("input", () => {
      const val = integer ? Math.trunc(Number(input.value)) : Number(input.value);
      state[key] = val;
      readout.value = String(val);
      options.onChange({ [key]: val });
    });
    row.append(input, readout);
    label.append(row);
    body.append(label);
    return { input, readout };
  };

  const resCtrl = addRange("Grid density", "resolution", 3, 25, 1, true);
  const extCtrl = addRange("Extent", "extent", 50, 1500, 25, true);
  const heightCtrl = addRange("Height offset", "heightOffset", -200, 500, 5, true);
  const yLayersCtrl = addRange("Y layers", "yLayers", 1, 5, 1, true);
  const spacingCtrl = addRange("Layer spacing", "layerSpacing", 10, 200, 5, true);
  const scaleCtrl = addRange("Arrow scale", "scale", 0.2, 5, 0.1);
  const opacityCtrl = addRange("Opacity", "opacity", 0.1, 1, 0.05);

  const terrainLabel = document.createElement("label");
  terrainLabel.textContent = "Follow terrain";
  const terrainInput = document.createElement("input");
  terrainInput.type = "checkbox";
  terrainInput.checked = state.followTerrain;
  terrainInput.addEventListener("change", () => {
    state.followTerrain = terrainInput.checked;
    options.onChange({ followTerrain: terrainInput.checked });
  });
  terrainLabel.append(terrainInput);
  body.append(terrainLabel);

  capSelect.addEventListener("change", () => {
    state.capability = capSelect.value;
    body.hidden = !state.capability;
    options.onChange({ capability: capSelect.value });
  });

  const populateCapabilities = (capabilities: string[], selected: string) => {
    capSelect.replaceChildren();
    capSelect.append(new Option("Off", ""));
    for (const cap of capabilities) {
      capSelect.append(new Option(cap, cap));
    }
    capSelect.disabled = capabilities.length === 0;
    capSelect.value = capabilities.includes(selected) ? selected : "";
    body.hidden = !capSelect.value;
  };

  populateCapabilities(options.capabilities, state.capability);

  return {
    sync(next: FieldVisualizerState, capabilities: string[]): void {
      Object.assign(state, next);
      if (!isFocused(capSelect)) populateCapabilities(capabilities, next.capability);
      else body.hidden = !next.capability;

      const syncRange = (ctrl: { input: HTMLInputElement; readout: HTMLOutputElement }, val: number) => {
        if (!isFocused(ctrl.input)) {
          ctrl.input.value = String(val);
          ctrl.readout.value = String(val);
        }
      };
      syncRange(resCtrl, next.resolution);
      syncRange(extCtrl, next.extent);
      syncRange(heightCtrl, next.heightOffset);
      syncRange(yLayersCtrl, next.yLayers);
      syncRange(spacingCtrl, next.layerSpacing);
      syncRange(scaleCtrl, next.scale);
      syncRange(opacityCtrl, next.opacity);
      if (!isFocused(terrainInput)) terrainInput.checked = next.followTerrain;
    },
  };
}
