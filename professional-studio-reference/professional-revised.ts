import "./prototypes.css";
import "./professional-revised.css";
import "./professional-final.css";
import { setupSelectionInspector } from "./professional-selection-inspector";

function switchView(
  triggerSelector: string,
  viewSelector: string,
  triggerAttribute: string,
  viewAttribute: string,
  id: string,
): void {
  document.querySelectorAll<HTMLButtonElement>(triggerSelector).forEach((trigger) => {
    trigger.setAttribute("aria-selected", String(trigger.getAttribute(triggerAttribute) === id));
  });
  document.querySelectorAll<HTMLElement>(viewSelector).forEach((view) => {
    view.hidden = view.getAttribute(viewAttribute) !== id;
  });
}

document.querySelectorAll<HTMLButtonElement>("[data-rp-left-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    switchView("[data-rp-left-tab]", "[data-rp-left-view]", "data-rp-left-tab", "data-rp-left-view", button.dataset.rpLeftTab ?? "scene");
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-rp-inspector-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    switchView("[data-rp-inspector-tab]", "[data-rp-inspector-view]", "data-rp-inspector-tab", "data-rp-inspector-view", button.dataset.rpInspectorTab ?? "selection");
  });
});

let compositionSaveTimer: number | undefined;
function markCompositionChanged(message: string): void {
  const topState = document.querySelector(".rp-save-state");
  const status = document.querySelector("#rp-project-status");
  if (topState) topState.textContent = "Saving composition…";
  if (status) status.textContent = message;
  if (compositionSaveTimer !== undefined) window.clearTimeout(compositionSaveTimer);
  compositionSaveTimer = window.setTimeout(() => {
    if (topState) {
      const dot = document.createElement("i");
      topState.replaceChildren(dot, document.createTextNode(" All changes saved"));
    }
  }, 650);
}

const renderSelection = setupSelectionInspector(markCompositionChanged);

document.querySelectorAll<HTMLButtonElement>("[data-rp-selection]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-rp-selection]").forEach((item) => item.classList.remove("is-selected"));
    button.classList.add("is-selected");
    const name = document.querySelector("#rp-selection-name");
    if (name) name.textContent = button.dataset.rpSelection ?? "Selection";
    switchView("[data-rp-inspector-tab]", "[data-rp-inspector-view]", "data-rp-inspector-tab", "data-rp-inspector-view", "selection");
    renderSelection(button.dataset.rpSelectionKey ?? "grass");
  });
});

document.querySelectorAll<HTMLButtonElement>(".rp-viewport-tools button[aria-pressed]").forEach((button) => {
  button.addEventListener("click", () => {
    button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
  });
});

const scorePosition = document.querySelector<HTMLInputElement>("#rp-score-position");
const scoreTime = document.querySelector("#rp-score-time");
const playhead = document.querySelector<HTMLElement>("#rp-playhead");
scorePosition?.addEventListener("input", () => {
  const time = Number(scorePosition.value);
  if (scoreTime) scoreTime.textContent = `${time.toFixed(2)} / 30.00 s`;
  if (playhead) {
    playhead.style.left = `${time / 30 * 100}%`;
    const label = playhead.querySelector("span");
    if (label) label.textContent = time.toFixed(1);
  }
  const feedback = document.querySelector("#rp-score-feedback");
  if (feedback) feedback.textContent = `Viewport evaluated at ${time.toFixed(2)}s`;
});

function setScoreState(message: string, saving = false): void {
  const state = document.querySelector(".rp-score-state");
  if (state) {
    const dot = document.createElement("i");
    if (saving) dot.style.background = "#ffca7a";
    state.replaceChildren(dot, document.createTextNode(` ${message}`));
  }
}

const playButton = document.querySelector<HTMLButtonElement>("#rp-play-score");
playButton?.addEventListener("click", () => {
  const playing = playButton.textContent !== "Pause";
  playButton.textContent = playing ? "Pause" : "Play";
  setScoreState(playing ? "Live draft · playing" : "Live draft · saved");
});

let saveTimer: number | undefined;
function markScoreChanged(message = "Draft updated · viewport reevaluated"): void {
  setScoreState("Live draft · saving…", true);
  const topState = document.querySelector(".rp-save-state");
  if (topState) topState.textContent = "Saving score…";
  const feedback = document.querySelector("#rp-score-feedback");
  if (feedback) feedback.textContent = message;
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    setScoreState("Live draft · saved");
    if (topState) {
      const dot = document.createElement("i");
      topState.replaceChildren(dot, document.createTextNode(" All changes saved"));
    }
  }, 650);
}

document.querySelector("#rp-score-settings-toggle")?.addEventListener("click", (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  const settings = document.querySelector<HTMLElement>(".rp-score-settings");
  if (!settings) return;
  settings.hidden = !settings.hidden;
  button.setAttribute("aria-pressed", String(!settings.hidden));
});
document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-rp-score-edit]").forEach((control) => {
  control.addEventListener("input", () => markScoreChanged("Score settings updated"));
});

let selectedKey: HTMLButtonElement | undefined = document.querySelector<HTMLButtonElement>(".rp-key.is-selected") ?? undefined;
let selectedCue: HTMLButtonElement | undefined;

function selectedTrackId(): string {
  return document.querySelector<HTMLButtonElement>(".rp-track-select.is-selected")?.dataset.trackId ?? "grass";
}

function selectTrack(id: string): void {
  document.querySelectorAll(".rp-track-select").forEach((track) => {
    track.classList.toggle("is-selected", (track as HTMLElement).dataset.trackId === id);
  });
}

function selectKey(key: HTMLButtonElement): void {
  document.querySelectorAll(".rp-key, .rp-cue").forEach((marker) => marker.classList.remove("is-selected"));
  key.classList.add("is-selected");
  selectedKey = key;
  selectedCue = undefined;
  const lane = key.closest<HTMLElement>("[data-track-lane]");
  const trackId = lane?.dataset.trackLane ?? "grass";
  selectTrack(trackId);
  const trackName = document.querySelector<HTMLElement>(`[data-track-id="${trackId}"] strong`)?.textContent ?? "Selected key";
  const title = document.querySelector("#rp-key-title");
  if (title) title.textContent = trackName;
  const keyFields = document.querySelector<HTMLElement>("#rp-key-fields");
  const cueFields = document.querySelector<HTMLElement>("#rp-cue-fields");
  if (keyFields) keyFields.hidden = false;
  if (cueFields) cueFields.hidden = true;
  const time = document.querySelector<HTMLInputElement>("#rp-key-time");
  const value = document.querySelector<HTMLInputElement>("#rp-key-value");
  const interpolation = document.querySelector<HTMLSelectElement>("#rp-key-interpolation");
  if (time) time.value = key.dataset.time ?? "0";
  if (value) value.value = key.dataset.value ?? "0";
  if (interpolation) interpolation.value = key.dataset.interpolation ?? "Linear";
  const feedback = document.querySelector("#rp-score-feedback");
  if (feedback) feedback.textContent = `Key selected · ${trackName} at ${Number(key.dataset.time ?? 0).toFixed(2)}s`;
}

function selectCue(cue: HTMLButtonElement): void {
  document.querySelectorAll(".rp-key, .rp-cue").forEach((marker) => marker.classList.remove("is-selected"));
  cue.classList.add("is-selected");
  selectedCue = cue;
  selectedKey = undefined;
  selectTrack("cues");
  const title = document.querySelector("#rp-key-title");
  if (title) title.textContent = `${cue.dataset.action ?? "Cue"} cue`;
  const keyFields = document.querySelector<HTMLElement>("#rp-key-fields");
  const cueFields = document.querySelector<HTMLElement>("#rp-cue-fields");
  if (keyFields) keyFields.hidden = true;
  if (cueFields) cueFields.hidden = false;
  const time = document.querySelector<HTMLInputElement>("#rp-cue-time");
  const action = document.querySelector<HTMLSelectElement>("#rp-cue-action");
  if (time) time.value = cue.dataset.time ?? "0";
  if (action) action.value = cue.dataset.action === "Enabled" ? "Enable / disable" : cue.dataset.action ?? "Preset";
}

document.querySelector(".rp-timeline-wrap")?.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const key = target.closest<HTMLButtonElement>(".rp-key");
  if (key) selectKey(key);
  const cue = target.closest<HTMLButtonElement>(".rp-cue");
  if (cue) selectCue(cue);
});

function addAtPlayhead(): void {
  const trackId = selectedTrackId();
  const time = Number(scorePosition?.value ?? 0);
  const lane = document.querySelector<HTMLElement>(`[data-track-lane="${trackId}"]`);
  if (!lane) return;
  if (trackId === "cues") {
    const cue = document.createElement("button");
    cue.type = "button";
    cue.className = "rp-cue";
    cue.style.left = `${time / 30 * 100}%`;
    cue.dataset.time = String(time);
    cue.dataset.action = "Preset";
    cue.dataset.detail = "grass-main · Meadow";
    cue.textContent = "Preset";
    lane.append(cue);
    selectCue(cue);
    markScoreChanged(`Cue added at ${time.toFixed(2)}s`);
    return;
  }
  const duplicate = [...lane.querySelectorAll<HTMLButtonElement>(".rp-key")]
    .find((key) => Math.abs(Number(key.dataset.time) - time) < 0.01);
  if (duplicate) {
    selectKey(duplicate);
    return;
  }
  const key = document.createElement("button");
  key.type = "button";
  key.className = "rp-key";
  key.style.left = `${time / 30 * 100}%`;
  key.dataset.time = String(time);
  key.dataset.value = document.querySelector<HTMLInputElement>("#rp-key-value")?.value ?? "0";
  key.dataset.interpolation = document.querySelector<HTMLSelectElement>("#rp-key-interpolation")?.value ?? "Linear";
  key.setAttribute("aria-label", `Key at ${time} seconds`);
  lane.append(key);
  selectKey(key);
  markScoreChanged(`Key added at ${time.toFixed(2)}s`);
}

document.querySelectorAll<HTMLButtonElement>(".rp-track-select").forEach((track) => {
  track.addEventListener("click", (event) => {
    selectTrack(track.dataset.trackId ?? "grass");
    if (event.target instanceof HTMLElement && event.target.tagName === "B") addAtPlayhead();
  });
});

document.querySelector("#rp-add-track")?.addEventListener("click", () => {
  const feedback = document.querySelector("#rp-score-feedback");
  if (feedback) feedback.textContent = "Choose an unused automatable target to add a track";
});

const keyTime = document.querySelector<HTMLInputElement>("#rp-key-time");
keyTime?.addEventListener("input", () => {
  if (!selectedKey) return;
  const value = Math.min(30, Math.max(0, Number(keyTime.value)));
  selectedKey.dataset.time = String(value);
  selectedKey.style.left = `${value / 30 * 100}%`;
  markScoreChanged(`Key moved to ${value.toFixed(2)}s`);
});
document.querySelector<HTMLInputElement>("#rp-key-value")?.addEventListener("input", (event) => {
  if (!selectedKey) return;
  selectedKey.dataset.value = (event.currentTarget as HTMLInputElement).value;
  markScoreChanged("Key value updated · viewport reevaluated");
});
document.querySelector<HTMLSelectElement>("#rp-key-interpolation")?.addEventListener("change", (event) => {
  if (!selectedKey) return;
  selectedKey.dataset.interpolation = (event.currentTarget as HTMLSelectElement).value;
  markScoreChanged("Key interpolation updated");
});
document.querySelector<HTMLInputElement>("#rp-cue-time")?.addEventListener("input", (event) => {
  if (!selectedCue) return;
  const value = Math.min(30, Math.max(0, Number((event.currentTarget as HTMLInputElement).value)));
  selectedCue.dataset.time = String(value);
  selectedCue.style.left = `${value / 30 * 100}%`;
  markScoreChanged(`Cue moved to ${value.toFixed(2)}s`);
});
document.querySelector<HTMLSelectElement>("#rp-cue-action")?.addEventListener("change", (event) => {
  if (!selectedCue) return;
  const value = (event.currentTarget as HTMLSelectElement).value;
  selectedCue.dataset.action = value === "Enable / disable" ? "Enabled" : value;
  selectedCue.textContent = value;
  markScoreChanged("Cue action updated · viewport reevaluated");
});

document.querySelector("#rp-jump-key")?.addEventListener("click", () => {
  if (!selectedKey || !scorePosition) return;
  scorePosition.value = selectedKey.dataset.time ?? "0";
  scorePosition.dispatchEvent(new Event("input"));
});

function removeSelected(): void {
  if (selectedKey) {
    selectedKey.remove();
    selectedKey = undefined;
    markScoreChanged("Key removed");
  } else if (selectedCue) {
    selectedCue.remove();
    selectedCue = undefined;
    markScoreChanged("Cue removed");
  }
}
document.querySelector("#rp-remove-key")?.addEventListener("click", removeSelected);
document.querySelector("#rp-remove-cue")?.addEventListener("click", removeSelected);

document.addEventListener("keydown", (event) => {
  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return;
  if (event.key.toLowerCase() === "k") addAtPlayhead();
  if (event.key === "Delete" || event.key === "Backspace") removeSelected();
});

document.querySelector("#rp-new-seed")?.addEventListener("click", () => {
  const seed = document.querySelector<HTMLInputElement>("#rp-stage-seed");
  if (seed) seed.value = String(Math.floor(10000 + Math.random() * 89999));
});

const recordButton = document.querySelector<HTMLButtonElement>("#rp-record");
recordButton?.addEventListener("click", () => {
  const recording = recordButton.textContent === "Start recording";
  recordButton.textContent = recording ? "Stop and save take" : "Start recording";
  recordButton.classList.toggle("is-recording", recording);
  const status = document.querySelector("#rp-project-status");
  if (status) status.textContent = recording
    ? "Recording video/webm for up to 30 seconds. Editing controls are unavailable."
    : "Saved take. Composition saving, variations, and recording are ready.";
});

document.querySelector("#rp-clean-view")?.addEventListener("click", () => {
  document.querySelector(".revised-pro-frame")?.classList.toggle("is-clean");
});

document.querySelector(".rp-problems-button")?.addEventListener("click", () => {
  const status = document.querySelector("#rp-project-status");
  if (status) status.textContent = "1 problem: Datamosh is live-only and unavailable for deterministic offline export.";
});

document.querySelectorAll(".is-overridden button, .rp-override-summary button").forEach((button) => {
  button.addEventListener("click", () => markScoreChanged("Variation override reset to Base composition"));
});
