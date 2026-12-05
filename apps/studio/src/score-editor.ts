import type { CompositionFile, ParamDescriptor, Schema, ScoreCue, ScoreFile, ScoreInterpolation, ScoreKey } from "@gen-stage/contract";
import { STAGE_CAMERA_TARGETS, type DefinitionRegistry } from "@gen-stage/runtime";
import { addCue, scoreStatusText, sortKeys, timePercent } from "./score-workspace";

type NumericDescriptor = Extract<ParamDescriptor, { type: "number" | "integer" | "seed" }>;
export interface ScoreEntry {
  id: string;
  definition: string;
  presets: string[];
}
export interface ScoreTarget {
  path: string;
  descriptor: NumericDescriptor;
}

export function scoreEntries(composition: CompositionFile): ScoreEntry[] {
  return [
    ...composition.elements.flatMap((element) => [element, ...(element.layers ?? [])]),
    ...(composition.effects ?? []),
    ...(composition.rigs ?? []),
  ].map(({ id, definition }) => ({ id, definition, presets: [] }));
}

export function scoreTargets(composition: CompositionFile, registry: DefinitionRegistry): ScoreTarget[] {
  const bindings = new Set((composition.bindings ?? []).map((binding) => binding.target));
  const elementTargets = scoreEntries(composition).flatMap(({ id, definition }) => {
    const schema = registry.require(definition).schema as Schema;
    return Object.entries(schema).flatMap(([key, descriptor]) => {
      const path = `${id}.${key}`;
      if ((descriptor.type !== "number" && descriptor.type !== "integer" && descriptor.type !== "seed")
        || descriptor.automatable === false || bindings.has(path) || key === "enabled" || key === "preset") return [];
      return [{ path, descriptor }];
    });
  });
  const cameraTargets = Object.entries(STAGE_CAMERA_TARGETS)
    .filter(([path]) => !bindings.has(path))
    .map(([path, descriptor]) => ({ path, descriptor }));
  return [...elementTargets, ...cameraTargets];
}

interface EditorOptions {
  score: ScoreFile;
  isNew: boolean;
  entries: ScoreEntry[];
  targets: ScoreTarget[];
  variations: string[];
  onSave(score: ScoreFile, saveAs: boolean, silent?: boolean): Promise<ScoreFile | undefined>;
  onClose(): void;
  onChange(): void;
}

function button(text: string, action: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = text;
  element.addEventListener("click", action);
  return element;
}

function label(text: string, control: HTMLElement): HTMLLabelElement {
  const element = document.createElement("label");
  element.append(document.createTextNode(text), control);
  return element;
}

function input(value: string | number, type: "text" | "number", onChange: (value: string) => void): HTMLInputElement {
  const element = document.createElement("input");
  element.type = type;
  if (type === "number") element.step = "any";
  element.value = String(value);
  element.addEventListener("input", () => onChange(element.value));
  return element;
}

function select(value: string, choices: Array<{ value: string; title: string }>, onChange: (value: string) => void): HTMLSelectElement {
  const element = document.createElement("select");
  if (!choices.some((choice) => choice.value === value)) choices = [{ value, title: `${value || "(none)"} (unavailable)` }, ...choices];
  for (const choice of choices) element.add(new Option(choice.title, choice.value));
  element.value = value;
  element.addEventListener("change", () => onChange(element.value));
  return element;
}

function numberValue(value: string): number {
  return value.trim() === "" ? Number.NaN : Number(value);
}

type KeySelection = { trackIndex: number; key: ScoreKey };

export class ScoreEditor {
  draft: ScoreFile;
  private saved: string;
  private isNew: boolean;
  private copyId: string;
  private busy = false;
  private readonly options: EditorOptions;
  private readonly root: HTMLElement;
  private selectedKey: KeySelection | undefined;
  private selectedCue: ScoreCue | undefined;
  private playhead = 0;
  private readonly keyDots = new Map<ScoreKey, HTMLElement>();
  private readonly cueButtons = new Map<ScoreCue, HTMLElement>();

  constructor(root: HTMLElement, options: EditorOptions) {
    this.root = root;
    this.options = options;
    this.draft = structuredClone(options.score);
    this.saved = JSON.stringify(this.draft);
    this.isNew = options.isNew;
    this.copyId = `${this.draft.id}-copy`;
    this.render();
  }

  get dirty(): boolean { return this.isNew || JSON.stringify(this.draft) !== this.saved; }
  get isNewScore(): boolean { return this.isNew; }

  snapshot(): ScoreFile { return structuredClone(this.draft); }

  setVisible(visible: boolean): void { this.root.hidden = !visible; }

  setPlayhead(time: number): void {
    this.playhead = time;
    this.updatePlayhead();
  }

  showError(message: string): void {
    const output = this.root.querySelector<HTMLOutputElement>("#score-editor-error");
    if (output) output.value = message;
  }

  async autosave(): Promise<void> {
    if (this.busy || !this.dirty) return;
    this.busy = true;
    try {
      const saved = await this.options.onSave(this.snapshot(), false, true);
      if (saved) this.applySaved(saved);
    } catch {
      // Autosave failures stay quiet; the explicit Save path surfaces errors.
    } finally {
      this.busy = false;
    }
  }

  private changed(rerender = false): void {
    if (rerender) {
      this.render();
    } else {
      this.showError("");
      this.updateStatus();
      this.updateTimelinePositions();
    }
    this.options.onChange();
  }

  private updateStatus(): void {
    const output = this.root.querySelector<HTMLOutputElement>("#score-draft-status");
    if (output) output.value = scoreStatusText(this.draft, this.dirty);
  }

  private updatePlayhead(): void {
    const playhead = this.root.querySelector<HTMLElement>("#score-playhead");
    if (!playhead) return;
    playhead.style.left = `${timePercent(this.playhead, this.draft.duration)}%`;
    const label = playhead.querySelector("span");
    if (label) label.textContent = this.playhead.toFixed(1);
  }

  private updateTimelinePositions(): void {
    for (const [key, dot] of this.keyDots) dot.style.left = `${timePercent(key[0], this.draft.duration)}%`;
    for (const [cue, element] of this.cueButtons) element.style.left = `${timePercent(cue.at, this.draft.duration)}%`;
    this.updatePlayhead();
  }

  private async run(action: "save" | "saveAs"): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.root.inert = true;
    try {
      const snapshot = this.snapshot();
      if (action === "saveAs") snapshot.id = this.copyId;
      const saved = await this.options.onSave(snapshot, action === "saveAs");
      if (saved) this.applySaved(saved);
    } catch (error) {
      this.showError(error instanceof Error ? error.message : String(error));
    } finally {
      this.busy = false;
      this.root.inert = false;
    }
  }

  private applySaved(saved: ScoreFile): void {
    this.draft = structuredClone(saved);
    this.saved = JSON.stringify(this.draft);
    this.isNew = false;
    this.copyId = `${this.draft.id}-copy`;
    this.selectedKey = undefined;
    this.selectedCue = undefined;
    this.render();
  }

  private addTrack(): void {
    const used = new Set(this.draft.tracks.map((track) => track.target));
    const target = this.options.targets.find((candidate) => !used.has(candidate.path));
    if (!target) return;
    const track = { target: target.path, keys: [[0, target.descriptor.default, "linear"] as ScoreKey] };
    this.draft.tracks.push(track);
    this.selectedKey = { trackIndex: this.draft.tracks.length - 1, key: track.keys[0] };
    this.selectedCue = undefined;
    this.changed(true);
  }

  private addCue(): void {
    const cue = addCue(this.draft, this.options.entries[0]?.id, this.options.variations[0]);
    if (!cue) return;
    this.selectedCue = cue;
    this.selectedKey = undefined;
    this.changed(true);
  }

  private addKeyToTrack(trackIndex: number): void {
    const track = this.draft.tracks[trackIndex];
    if (!track) return;
    const existing = new Set(track.keys.map((key) => key[0]));
    let time = this.playhead;
    if (!Number.isFinite(time) || time < 0 || time > this.draft.duration || existing.has(time)) {
      const last = track.keys.at(-1);
      time = last ? Math.min(this.draft.duration, last[0] + 1) : 0;
      while (existing.has(time) && time < this.draft.duration) time = Math.min(this.draft.duration, time + 1);
    }
    if (time > this.draft.duration || existing.has(time)) {
      this.showError("No room to add another key on this track.");
      return;
    }
    const key: ScoreKey = [time, track.keys.at(-1)?.[1] ?? 0, "linear"];
    track.keys.push(key);
    sortKeys(track.keys);
    this.selectedKey = { trackIndex, key };
    this.selectedCue = undefined;
    this.changed(true);
  }

  private selectKey(trackIndex: number, key: ScoreKey): void {
    this.selectedKey = { trackIndex, key };
    this.selectedCue = undefined;
    this.render();
  }

  private selectCue(cue: ScoreCue): void {
    this.selectedCue = cue;
    this.selectedKey = undefined;
    this.render();
  }

  private selectTrack(trackIndex: number): void {
    const track = this.draft.tracks[trackIndex];
    if (!track) return;
    this.selectedKey = track.keys.length ? { trackIndex, key: track.keys[0] } : undefined;
    this.selectedCue = undefined;
    this.render();
  }

  private selectCues(): void {
    this.selectedKey = undefined;
    this.selectedCue = this.draft.cues[0];
    this.render();
  }

  private cueLabel(cue: ScoreCue): string {
    if (cue.action === "variation") return "Variation";
    if (cue.action === "preset") return "Preset";
    return cue.value ? "Enable" : "Disable";
  }

  private renderKeyInspector(trackIndex: number, key: ScoreKey): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "rp-key-fields";
    const header = document.createElement("header");
    const small = document.createElement("small");
    small.textContent = "SELECTED KEY";
    const strong = document.createElement("strong");
    strong.textContent = this.draft.tracks[trackIndex]?.target ?? "Key";
    header.append(small, strong);
    wrapper.append(header);

    const fields = document.createElement("div");
    fields.append(
      label("Time", input(key[0], "number", (value) => {
        key[0] = numberValue(value);
        const track = this.draft.tracks[trackIndex];
        if (track) sortKeys(track.keys);
        this.changed();
      })),
      label("Value", input(key[1], "number", (value) => { key[1] = numberValue(value); this.changed(); })),
      label("Interpolation", select(key[2], [
        { value: "linear", title: "Linear" },
        { value: "ease", title: "Ease" },
      ], (value) => { key[2] = value as ScoreInterpolation; this.changed(); })),
    );

    const actions = document.createElement("div");
    actions.className = "rp-key-actions";
    actions.append(button("Move playhead here", () => {
      this.playhead = key[0];
      this.updatePlayhead();
    }));
    const remove = button("Remove key", () => {
      const track = this.draft.tracks[trackIndex];
      if (!track) return;
      const index = track.keys.indexOf(key);
      if (index >= 0) track.keys.splice(index, 1);
      this.selectedKey = undefined;
      this.changed(true);
    });
    remove.disabled = (this.draft.tracks[trackIndex]?.keys.length ?? 0) <= 1;
    actions.append(remove);
    fields.append(actions);
    wrapper.append(fields);
    return wrapper;
  }

  private renderCueInspector(cue: ScoreCue): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "rp-key-fields";
    const header = document.createElement("header");
    const small = document.createElement("small");
    small.textContent = "SELECTED CUE";
    const strong = document.createElement("strong");
    strong.textContent = this.cueLabel(cue);
    header.append(small, strong);
    wrapper.append(header);

    const fields = document.createElement("div");
    fields.append(label("Time", input(cue.at, "number", (value) => { cue.at = numberValue(value); this.changed(); })));
    fields.append(label("Action", select(cue.action, [
      { value: "enabled", title: "Enable / disable" },
      { value: "preset", title: "Preset" },
      { value: "variation", title: "Variation" },
    ], (value) => {
      const rest: Record<string, unknown> = { ...cue };
      delete rest.target;
      delete rest.value;
      const id = this.options.entries[0]?.id ?? "";
      const next: ScoreCue = value === "variation"
        ? { ...rest, at: cue.at, action: "variation", value: this.options.variations[0] ?? "" }
        : value === "preset"
          ? { ...rest, at: cue.at, action: "preset", target: id, value: this.options.entries[0]?.presets[0] ?? "" }
          : { ...rest, at: cue.at, action: "enabled", target: id, value: true };
      const index = this.draft.cues.indexOf(cue);
      if (index >= 0) this.draft.cues[index] = next;
      this.selectedCue = next;
      this.changed(true);
    })));

    if (cue.action === "variation") {
      fields.append(label("Variation", select(cue.value, this.options.variations.map((id) => ({ value: id, title: id })), (value) => {
        cue.value = value;
        this.changed();
      })));
    } else {
      fields.append(label("Target", select(cue.target, this.options.entries.map(({ id }) => ({ value: id, title: id })), (value) => {
        cue.target = value;
        if (cue.action === "preset") cue.value = this.options.entries.find((entry) => entry.id === value)?.presets[0] ?? "";
        this.changed(true);
      })));
      if (cue.action === "preset") {
        const entry = this.options.entries.find((candidate) => candidate.id === cue.target);
        fields.append(label("Preset", select(cue.value, (entry?.presets ?? []).map((id) => ({ value: id, title: id })), (value) => {
          cue.value = value;
          this.changed();
        })));
      } else {
        fields.append(label("Enabled", select(String(cue.value), [{ value: "true", title: "On" }, { value: "false", title: "Off" }], (value) => {
          cue.value = value === "true";
          this.changed();
        })));
      }
    }

    const actions = document.createElement("div");
    actions.className = "rp-key-actions";
    actions.append(button("Move playhead here", () => {
      this.playhead = cue.at;
      this.updatePlayhead();
    }));
    actions.append(button("Remove cue", () => {
      const index = this.draft.cues.indexOf(cue);
      if (index >= 0) this.draft.cues.splice(index, 1);
      this.selectedCue = undefined;
      this.changed(true);
    }));
    fields.append(actions);
    wrapper.append(fields);
    return wrapper;
  }

  private render(): void {
    const root = this.root;
    root.replaceChildren();
    this.keyDots.clear();
    this.cueButtons.clear();

    const wrapper = document.createElement("div");
    wrapper.className = "score-workspace";

    const header = document.createElement("div");
    header.className = "score-ws-header";
    const status = document.createElement("output");
    status.id = "score-draft-status";
    status.setAttribute("aria-live", "polite");
    header.append(status);
    wrapper.append(header);

    const metadata = document.createElement("div");
    metadata.className = "score-ws-metadata";
    const idInput = input(this.draft.id, "text", (value) => {
      const previous = this.draft.id;
      this.draft.id = value;
      if (this.copyId === `${previous}-copy`) this.copyId = `${value}-copy`;
      this.changed();
    });
    idInput.readOnly = !this.isNew;
    const copyInput = input(this.copyId, "text", (value) => { this.copyId = value; });
    copyInput.id = "score-copy-id";
    metadata.append(
      label("Score ID", idInput),
      label("Title", input(this.draft.title ?? "", "text", (value) => { this.draft.title = value; this.changed(); })),
      label("Duration", input(this.draft.duration, "number", (value) => { this.draft.duration = numberValue(value); this.changed(); })),
      label("Base variation", select(this.draft.base.variation ?? "", [
        { value: "", title: "None" },
        ...this.options.variations.map((id) => ({ value: id, title: id })),
      ], (value) => {
        if (value) this.draft.base.variation = value;
        else delete this.draft.base.variation;
        this.changed();
      })),
      label("Copy ID", copyInput),
    );
    header.append(metadata);

    const actions = document.createElement("div");
    actions.className = "score-ws-actions";
    actions.append(
      button("Save", () => void this.run("save")),
      button("Save as", () => void this.run("saveAs")),
      button("Close editor", () => this.options.onClose()),
    );
    header.append(actions);

    const error = document.createElement("output");
    error.id = "score-editor-error";
    error.setAttribute("role", "alert");
    wrapper.append(error);

    const editor = document.createElement("div");
    editor.className = "rp-integrated-editor";

    const trackList = document.createElement("aside");
    trackList.className = "rp-track-list";
    const trackHeader = document.createElement("header");
    const trackTitle = document.createElement("strong");
    trackTitle.textContent = "Tracks";
    const addTrack = button("Add track", () => this.addTrack());
    addTrack.disabled = !this.options.targets.some((target) => !this.draft.tracks.some((track) => track.target === target.path));
    trackHeader.append(trackTitle, addTrack);
    trackList.append(trackHeader);

    for (const [index, track] of this.draft.tracks.entries()) {
      const row = document.createElement("div");
      row.className = "rp-track-row";
      const selectButton = button("", () => this.selectTrack(index));
      selectButton.className = "rp-track-select";
      selectButton.classList.toggle("is-selected", this.selectedKey?.trackIndex === index);
      const info = document.createElement("span");
      const strong = document.createElement("strong");
      strong.textContent = track.target;
      const small = document.createElement("small");
      small.textContent = `${track.keys.length} key${track.keys.length === 1 ? "" : "s"}`;
      info.append(strong, small);
      selectButton.append(info);
      row.append(selectButton);

      const controls = document.createElement("div");
      controls.className = "rp-track-controls";
      controls.append(
        select(track.target, this.options.targets.map(({ path }) => ({ value: path, title: path })), (value) => {
          track.target = value;
          this.changed();
        }),
        button("Add key", () => this.addKeyToTrack(index)),
        button("Remove", () => {
          this.draft.tracks.splice(index, 1);
          this.selectedKey = undefined;
          this.changed(true);
        }),
      );
      row.append(controls);
      trackList.append(row);
    }

    const cueRow = button("", () => this.selectCues());
    cueRow.className = "rp-track-select rp-cue-track-select";
    cueRow.classList.toggle("is-selected", Boolean(this.selectedCue));
    const cueInfo = document.createElement("span");
    const cueStrong = document.createElement("strong");
    cueStrong.textContent = "Cues";
    const cueSmall = document.createElement("small");
    cueSmall.textContent = `${this.draft.cues.length} event${this.draft.cues.length === 1 ? "" : "s"}`;
    cueInfo.append(cueStrong, cueSmall);
    cueRow.append(cueInfo);
    trackList.append(cueRow);
    const addCueButton = button("Add cue", () => this.addCue());
    addCueButton.disabled = this.options.entries.length === 0 && this.options.variations.length === 0;
    trackList.append(addCueButton);

    const timeline = document.createElement("div");
    timeline.className = "rp-timeline-wrap";
    const ruler = document.createElement("div");
    ruler.className = "rp-time-ruler";
    const divisions = 6;
    for (let index = 0; index <= divisions; index += 1) {
      const span = document.createElement("span");
      span.textContent = `${(this.draft.duration * index / divisions).toFixed(0)}s`;
      ruler.append(span);
    }
    timeline.append(ruler);

    for (const [trackIndex, track] of this.draft.tracks.entries()) {
      const lane = document.createElement("div");
      lane.className = "rp-track-lane";
      lane.dataset.trackLane = String(trackIndex);
      for (const key of track.keys) {
        const dot = button("", () => this.selectKey(trackIndex, key));
        dot.className = "rp-key";
        dot.classList.toggle("is-selected", this.selectedKey?.key === key);
        dot.style.left = `${timePercent(key[0], this.draft.duration)}%`;
        dot.title = `${key[0]}s · ${key[1]}`;
        dot.setAttribute("aria-label", `Key at ${key[0]} seconds`);
        this.keyDots.set(key, dot);
        lane.append(dot);
      }
      timeline.append(lane);
    }

    const cueLane = document.createElement("div");
    cueLane.className = "rp-track-lane rp-cue-lane";
    for (const cue of this.draft.cues) {
      const cueButton = button(this.cueLabel(cue), () => this.selectCue(cue));
      cueButton.className = "rp-cue";
      cueButton.classList.toggle("is-selected", this.selectedCue === cue);
      cueButton.style.left = `${timePercent(cue.at, this.draft.duration)}%`;
      cueButton.title = `${cue.at}s · ${cue.action}`;
      this.cueButtons.set(cue, cueButton);
      cueLane.append(cueButton);
    }
    timeline.append(cueLane);

    const playhead = document.createElement("div");
    playhead.id = "score-playhead";
    playhead.className = "rp-live-playhead";
    const playheadLabel = document.createElement("span");
    playheadLabel.textContent = this.playhead.toFixed(1);
    playhead.append(playheadLabel);
    timeline.append(playhead);

    const inspector = document.createElement("aside");
    inspector.className = "rp-key-inspector";
    if (this.selectedKey) {
      inspector.append(this.renderKeyInspector(this.selectedKey.trackIndex, this.selectedKey.key));
    } else if (this.selectedCue) {
      inspector.append(this.renderCueInspector(this.selectedCue));
    } else {
      const hint = document.createElement("p");
      hint.textContent = "Select a key or cue in the timeline to edit it, or add a key to a track.";
      inspector.append(hint);
    }

    editor.append(trackList, timeline, inspector);
    wrapper.append(editor);
    root.append(wrapper);

    this.updateStatus();
    this.updatePlayhead();
  }
}
