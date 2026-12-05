import type { CompositionFile, ParamDescriptor, Schema, ScoreCue, ScoreFile, ScoreInterpolation } from "@gen-stage/contract";
import { STAGE_CAMERA_TARGETS, type DefinitionRegistry } from "@gen-stage/runtime";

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
  onSave(score: ScoreFile, saveAs: boolean): Promise<ScoreFile | undefined>;
  onPreview(score: ScoreFile): Promise<void>;
  onClose(): void;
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

export class ScoreEditor {
  private draft: ScoreFile;
  private saved: string;
  private isNew: boolean;
  private copyId: string;
  private busy = false;
  private readonly options: EditorOptions;
  private readonly root: HTMLElement;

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
  snapshot(): ScoreFile { return structuredClone(this.draft); }

  setVisible(visible: boolean): void { this.root.hidden = !visible; }

  private changed(rerender = false): void {
    if (rerender) this.render();
    else {
      const error = this.root.querySelector<HTMLOutputElement>("#score-editor-error");
      if (error) error.value = "";
      this.updateStatus();
    }
  }

  private updateStatus(): void {
    const output = this.root.querySelector<HTMLOutputElement>("#score-draft-status");
    if (output) output.value = `${this.draft.id} — ${this.dirty ? "unsaved draft" : "saved"}`;
  }

  private async run(action: "save" | "saveAs" | "preview"): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.root.inert = true;
    try {
      const snapshot = this.snapshot();
      if (action === "preview") await this.options.onPreview(snapshot);
      else {
        if (action === "saveAs") snapshot.id = this.copyId;
        const saved = await this.options.onSave(snapshot, action === "saveAs");
        if (saved) {
          this.draft = structuredClone(saved);
          this.saved = JSON.stringify(this.draft);
          this.isNew = false;
          this.copyId = `${this.draft.id}-copy`;
          this.render();
        }
      }
    } catch (error) {
      const output = this.root.querySelector<HTMLOutputElement>("#score-editor-error");
      if (output) output.value = error instanceof Error ? error.message : String(error);
    } finally {
      this.busy = false;
      this.root.inert = false;
    }
  }

  private render(): void {
    const root = this.root;
    root.replaceChildren();
    const header = document.createElement("div");
    header.className = "score-editor-row";
    const heading = document.createElement("h2");
    heading.textContent = "Score editor";
    const status = document.createElement("output");
    status.id = "score-draft-status";
    status.setAttribute("aria-live", "polite");
    header.append(heading, status, button("Close editor", this.options.onClose));
    root.append(header);
    const info = document.createElement("p");
    info.textContent = `Base composition: ${this.draft.base.composition}. Preview and export use a snapshot of this draft.`;
    root.append(info);
    const metadata = document.createElement("div");
    metadata.className = "score-editor-row";
    const idInput = input(this.draft.id, "text", (value) => {
      const previous = this.draft.id;
      this.draft.id = value;
      if (this.copyId === `${previous}-copy`) {
        this.copyId = `${value}-copy`;
        const copyInput = this.root.querySelector<HTMLInputElement>("#score-copy-id");
        if (copyInput) copyInput.value = this.copyId;
      }
      this.changed();
    });
    idInput.readOnly = !this.isNew;
    metadata.append(
      label("Score ID", idInput),
      label("Title", input(this.draft.title ?? "", "text", (value) => { this.draft.title = value; this.changed(); })),
      label("Duration (seconds)", input(this.draft.duration, "number", (value) => { this.draft.duration = numberValue(value); this.changed(); })),
      label("Base variation", select(this.draft.base.variation ?? "", [
        { value: "", title: "None" }, ...this.options.variations.map((id) => ({ value: id, title: id })),
      ], (value) => {
        if (value) this.draft.base.variation = value;
        else delete this.draft.base.variation;
        this.changed();
      })),
    );
    root.append(metadata);
    const actions = document.createElement("div");
    actions.className = "score-editor-row";
    const copyInput = input(this.copyId, "text", (value) => { this.copyId = value; });
    copyInput.id = "score-copy-id";
    actions.append(
      button("Save score", () => void this.run("save")),
      label("Copy ID", copyInput),
      button("Save score as", () => void this.run("saveAs")),
      button("Preview draft", () => void this.run("preview")),
    );
    root.append(actions);
    const error = document.createElement("output");
    error.id = "score-editor-error";
    error.setAttribute("role", "alert");
    root.append(error);

    const tracks = document.createElement("section");
    const trackHeading = document.createElement("h3");
    trackHeading.textContent = "Tracks";
    tracks.append(trackHeading);
    for (const [index, track] of this.draft.tracks.entries()) {
      const group = document.createElement("fieldset");
      const legend = document.createElement("legend");
      legend.textContent = `Track ${index + 1}`;
      group.append(legend);
      const row = document.createElement("div");
      row.className = "score-editor-row";
      row.append(label("Target", select(track.target, this.options.targets.map(({ path }) => ({ value: path, title: path })), (value) => {
        track.target = value; this.changed();
      })), button("Remove track", () => { this.draft.tracks.splice(index, 1); this.changed(true); }));
      group.append(row);
      for (const [keyIndex, key] of track.keys.entries()) {
        const keyRow = document.createElement("div");
        keyRow.className = "score-editor-row";
        keyRow.append(
          label(`Key ${keyIndex + 1} time`, input(key[0], "number", (value) => { key[0] = numberValue(value); this.changed(); })),
          label("Value", input(key[1], "number", (value) => { key[1] = numberValue(value); this.changed(); })),
          label("Interpolation", select(key[2], [{ value: "linear", title: "Linear" }, { value: "ease", title: "Ease" }], (value) => {
            key[2] = value as ScoreInterpolation; this.changed();
          })),
          button("Remove key", () => { track.keys.splice(keyIndex, 1); this.changed(true); }),
        );
        group.append(keyRow);
      }
      group.append(button("Add key", () => {
        const previous = track.keys.at(-1);
        track.keys.push([previous ? Math.min(this.draft.duration, previous[0] + 1) : 0, previous?.[1] ?? 0, "linear"]);
        this.changed(true);
      }));
      tracks.append(group);
    }
    const addTrack = button("Add track", () => {
      const used = new Set(this.draft.tracks.map((track) => track.target));
      const target = this.options.targets.find((candidate) => !used.has(candidate.path));
      if (!target) return;
      this.draft.tracks.push({ target: target.path, keys: [[0, target.descriptor.default, "linear"]] });
      this.changed(true);
    });
    addTrack.disabled = !this.options.targets.some((target) => !this.draft.tracks.some((track) => track.target === target.path));
    tracks.append(addTrack);
    root.append(tracks);

    const cues = document.createElement("section");
    const cueHeading = document.createElement("h3");
    cueHeading.textContent = "Cues";
    cues.append(cueHeading);
    for (const [index, cue] of this.draft.cues.entries()) {
      const row = document.createElement("fieldset");
      row.className = "score-editor-row";
      const legend = document.createElement("legend");
      legend.textContent = `Cue ${index + 1}`;
      row.append(legend, label("Time", input(cue.at, "number", (value) => { cue.at = numberValue(value); this.changed(); })),
        label("Action", select(cue.action, [
          { value: "enabled", title: "Enable / disable" }, { value: "preset", title: "Preset" }, { value: "variation", title: "Variation" },
        ], (value) => {
          const rest: Record<string, unknown> = { ...cue };
          delete rest.target;
          delete rest.value;
          const id = this.options.entries[0]?.id ?? "";
          const next: ScoreCue = value === "variation" ? { ...rest, at: cue.at, action: "variation", value: this.options.variations[0] ?? "" }
            : value === "preset" ? { ...rest, at: cue.at, action: "preset", target: id, value: this.options.entries[0]?.presets[0] ?? "" }
              : { ...rest, at: cue.at, action: "enabled", target: id, value: true };
          this.draft.cues[index] = next; this.changed(true);
        })));
      if (cue.action === "variation") {
        row.append(label("Variation", select(cue.value, this.options.variations.map((id) => ({ value: id, title: id })), (value) => {
          cue.value = value; this.changed();
        })));
      } else {
        row.append(label("Target", select(cue.target, this.options.entries.map(({ id }) => ({ value: id, title: id })), (value) => {
          cue.target = value;
          if (cue.action === "preset") cue.value = this.options.entries.find((entry) => entry.id === value)?.presets[0] ?? "";
          this.changed(true);
        })));
        if (cue.action === "preset") {
          const entry = this.options.entries.find((candidate) => candidate.id === cue.target);
          row.append(label("Preset", select(cue.value, (entry?.presets ?? []).map((id) => ({ value: id, title: id })), (value) => {
            cue.value = value; this.changed();
          })));
        } else {
          row.append(label("Enabled", select(String(cue.value), [{ value: "true", title: "On" }, { value: "false", title: "Off" }], (value) => {
            cue.value = value === "true"; this.changed();
          })));
        }
      }
      row.append(button("Remove cue", () => { this.draft.cues.splice(index, 1); this.changed(true); }));
      cues.append(row);
    }
    const addCue = button("Add cue", () => {
      this.draft.cues.push(this.options.entries.length
        ? { at: 0, action: "enabled", target: this.options.entries[0].id, value: true }
        : { at: 0, action: "variation", value: this.options.variations[0] });
      this.changed(true);
    });
    addCue.disabled = this.options.entries.length === 0 && this.options.variations.length === 0;
    cues.append(addCue);
    root.append(cues);
    this.updateStatus();
  }
}
