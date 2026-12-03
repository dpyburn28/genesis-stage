export interface StageSettingsState {
  background: string;
  size: [number, number];
  fps: number;
  seed: number;
}

export interface StageControlsOptions {
  initial: StageSettingsState;
  onChange: (changed: Partial<StageSettingsState>) => void;
  onRandomizeSeed?: () => void;
}

export interface StageControlsController {
  sync(state: StageSettingsState, disabled?: boolean): void;
}

const SIZE_PRESETS: Array<{ label: string; size: [number, number] }> = [
  { label: "1920×1080 (16:9)", size: [1920, 1080] },
  { label: "1280×720 (16:9)", size: [1280, 720] },
  { label: "1080×1920 (9:16)", size: [1080, 1920] },
  { label: "1080×1080 (1:1)", size: [1080, 1080] },
];

function isFocused(element: HTMLElement): boolean {
  return typeof document !== "undefined" && document.activeElement === element;
}

function presetKey(size: [number, number]): string {
  const match = SIZE_PRESETS.find((p) => p.size[0] === size[0] && p.size[1] === size[1]);
  return match ? `${match.size[0]}x${match.size[1]}` : "custom";
}

export function renderStageControls(
  container: HTMLElement,
  options: StageControlsOptions,
): StageControlsController {
  container.replaceChildren();

  const heading = document.createElement("h3");
  heading.textContent = "Stage";
  container.append(heading);

  const state: StageSettingsState = {
    background: options.initial.background,
    size: [...options.initial.size] as [number, number],
    fps: options.initial.fps,
    seed: options.initial.seed,
  };

  // Background color
  const bgLabel = document.createElement("label");
  bgLabel.textContent = "Background";
  const bgInput = document.createElement("input");
  bgInput.type = "color";
  bgInput.value = state.background;
  bgInput.setAttribute("aria-label", "Stage background");
  bgInput.addEventListener("input", () => {
    state.background = bgInput.value;
    options.onChange({ background: bgInput.value });
  });
  bgLabel.append(bgInput);
  container.append(bgLabel);

  // Resolution preset
  const presetLabel = document.createElement("label");
  presetLabel.textContent = "Resolution";
  const presetSelect = document.createElement("select");
  presetSelect.setAttribute("aria-label", "Stage resolution preset");
  for (const preset of SIZE_PRESETS) {
    presetSelect.append(new Option(preset.label, `${preset.size[0]}x${preset.size[1]}`));
  }
  presetSelect.append(new Option("Custom", "custom"));
  presetSelect.value = presetKey(state.size);
  presetLabel.append(presetSelect);
  container.append(presetLabel);

  // Width / Height
  const sizeRow = document.createElement("div");
  sizeRow.className = "generic-axis-row";
  const widthLabel = document.createElement("label");
  widthLabel.className = "generic-axis";
  widthLabel.textContent = "W";
  const widthInput = document.createElement("input");
  widthInput.type = "number";
  widthInput.min = "64";
  widthInput.max = "7680";
  widthInput.step = "1";
  widthInput.value = String(state.size[0]);
  widthInput.setAttribute("aria-label", "Stage width");
  widthLabel.append(widthInput);

  const heightLabel = document.createElement("label");
  heightLabel.className = "generic-axis";
  heightLabel.textContent = "H";
  const heightInput = document.createElement("input");
  heightInput.type = "number";
  heightInput.min = "64";
  heightInput.max = "7680";
  heightInput.step = "1";
  heightInput.value = String(state.size[1]);
  heightInput.setAttribute("aria-label", "Stage height");
  heightLabel.append(heightInput);
  sizeRow.append(widthLabel, heightLabel);
  container.append(sizeRow);

  presetSelect.addEventListener("change", () => {
    const match = SIZE_PRESETS.find((p) => `${p.size[0]}x${p.size[1]}` === presetSelect.value);
    if (!match) return;
    state.size = [...match.size] as [number, number];
    widthInput.value = String(state.size[0]);
    heightInput.value = String(state.size[1]);
    options.onChange({ size: [...state.size] as [number, number] });
  });

  const emitCustomSize = () => {
    const w = Math.trunc(Number(widthInput.value));
    const h = Math.trunc(Number(heightInput.value));
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 64 || h < 64) return;
    state.size = [w, h];
    presetSelect.value = presetKey(state.size);
    options.onChange({ size: [w, h] });
  };
  widthInput.addEventListener("change", emitCustomSize);
  heightInput.addEventListener("change", emitCustomSize);

  // FPS
  const fpsLabel = document.createElement("label");
  fpsLabel.textContent = "FPS";
  const fpsInput = document.createElement("input");
  fpsInput.type = "number";
  fpsInput.min = "1";
  fpsInput.max = "240";
  fpsInput.step = "1";
  fpsInput.value = String(state.fps);
  fpsInput.setAttribute("aria-label", "Stage FPS");
  fpsInput.addEventListener("change", () => {
    const fps = Math.trunc(Number(fpsInput.value));
    if (!Number.isFinite(fps) || fps < 1 || fps > 240) return;
    state.fps = fps;
    options.onChange({ fps });
  });
  fpsLabel.append(fpsInput);
  container.append(fpsLabel);

  // Seed + Randomize
  const seedLabel = document.createElement("label");
  seedLabel.textContent = "Seed";
  const seedGroup = document.createElement("div");
  seedGroup.className = "stage-seed-group";
  const seedInput = document.createElement("input");
  seedInput.type = "number";
  seedInput.step = "1";
  seedInput.value = String(state.seed);
  seedInput.setAttribute("aria-label", "Composition seed");
  seedInput.addEventListener("change", () => {
    const seed = Math.trunc(Number(seedInput.value));
    if (!Number.isFinite(seed)) return;
    state.seed = seed;
    options.onChange({ seed });
  });
  const randomBtn = document.createElement("button");
  randomBtn.type = "button";
  randomBtn.textContent = "New";
  randomBtn.title = "Randomize composition seed";
  randomBtn.addEventListener("click", () => {
    if (options.onRandomizeSeed) options.onRandomizeSeed();
    else options.onChange({ seed: state.seed + 1 });
  });
  seedGroup.append(seedInput, randomBtn);
  seedLabel.append(seedGroup);
  container.append(seedLabel);

  const allControls = [bgInput, presetSelect, widthInput, heightInput, fpsInput, seedInput, randomBtn];

  return {
    sync(next: StageSettingsState, disabled = false): void {
      state.background = next.background;
      state.size = [...next.size] as [number, number];
      state.fps = next.fps;
      state.seed = next.seed;

      if (!isFocused(bgInput) && bgInput.value !== next.background) bgInput.value = next.background;
      if (!isFocused(presetSelect)) presetSelect.value = presetKey(next.size);
      if (!isFocused(widthInput)) widthInput.value = String(next.size[0]);
      if (!isFocused(heightInput)) heightInput.value = String(next.size[1]);
      if (!isFocused(fpsInput)) fpsInput.value = String(next.fps);
      if (!isFocused(seedInput)) seedInput.value = String(next.seed);

      for (const control of allControls) control.disabled = disabled;
    },
  };
}
