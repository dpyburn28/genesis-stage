import type { ParamDescriptor, Schema } from "@gen-stage/contract";
import { renderGenericControls, type GenericControls } from "./transform";

export { renderGenericControls, renderTransformControls } from "./transform";
export type { GenericControls, TransformControl } from "./transform";
export { renderCameraControls } from "./camera";
export type {
  CameraConstraints,
  CameraControlsController,
  CameraControlsOptions,
  CameraElementOption,
  CameraLookAtMode,
  CameraSettings,
  CameraState,
} from "./camera";
export { renderStageControls } from "./stage";
export type { StageControlsController, StageControlsOptions, StageSettingsState } from "./stage";
export { renderBindingsControls } from "./bindings";
export type { BindingTargetOption, BindingsControlsOptions } from "./bindings";

export interface PanelEntry {
  id: string;
  title: string;
  schema: Schema;
  params: Record<string, unknown>;
  presets?: Array<{ id: string; title: string; params: Record<string, unknown> }>;
  generic?: GenericControls;
  onChange: (changed: Record<string, unknown>) => void;
  onPreset?: (preset: { id: string; title: string; params: Record<string, unknown> }) => void;
  onSavePreset?: () => void;
}

function addLabel(container: HTMLElement, label: string): HTMLLabelElement {
  const element = document.createElement("label");
  element.textContent = label;
  container.append(element);
  return element;
}

function descriptorLabel(key: string, descriptor: ParamDescriptor): string {
  return descriptor.label ?? key;
}

export function renderSchemaControls(
  container: HTMLElement,
  schema: Schema,
  params: Record<string, unknown>,
  onChange: (changed: Record<string, unknown>) => void,
): void {
  for (const [key, descriptor] of Object.entries(schema)) {
    if (descriptor.type === "group") {
      const group = document.createElement("fieldset");
      const legend = document.createElement("legend");
      legend.textContent = descriptor.label ?? key;
      group.append(legend);
      const children = descriptor.children as Schema;
      renderSchemaControls(
        group,
        children,
        (params[key] as Record<string, unknown>) ?? {},
        (changed) => onChange({ [key]: { ...((params[key] as Record<string, unknown>) ?? {}), ...changed } }),
      );
      container.append(group);
      continue;
    }

    if (descriptor.type === "boolean") {
      const label = addLabel(container, descriptorLabel(key, descriptor));
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = params[key] as boolean;
      input.addEventListener("change", () => onChange({ [key]: input.checked }));
      label.append(input);
      continue;
    }

    if (descriptor.type === "enum") {
      const label = addLabel(container, descriptorLabel(key, descriptor));
      const select = document.createElement("select");
      for (const option of descriptor.options) {
        const item = document.createElement("option");
        item.value = option;
        item.textContent = option;
        select.append(item);
      }
      select.value = String(params[key] ?? descriptor.default);
      select.addEventListener("change", () => onChange({ [key]: select.value }));
      label.append(select);
      continue;
    }

    if (descriptor.type === "color") {
      const label = addLabel(container, descriptorLabel(key, descriptor));
      const input = document.createElement("input");
      input.type = "color";
      input.value = String(params[key] ?? descriptor.default);
      input.addEventListener("input", () => onChange({ [key]: input.value }));
      label.append(input);
      continue;
    }

    if (descriptor.type === "vector") {
      const label = document.createElement("span");
      label.textContent = descriptorLabel(key, descriptor);
      container.append(label);
      const values = (params[key] as number[] | undefined) ?? descriptor.default;
      for (let index = 0; index < descriptor.size; index += 1) {
        const input = document.createElement("input");
        input.type = "number";
        input.step = "0.01";
        input.value = String(values[index] ?? 0);
        input.addEventListener("input", () => {
          const next = [...values];
          next[index] = Number(input.value);
          onChange({ [key]: next });
        });
        container.append(input);
      }
      continue;
    }

    const isRange = descriptor.type === "number" || descriptor.type === "integer";
    const isSeed = descriptor.type === "seed";
    if (!isRange && !isSeed) continue;

    const label = addLabel(container, descriptorLabel(key, descriptor));
    const input = document.createElement("input");
    if (descriptor.type !== "seed") {
      input.type = "range";
      input.min = String(descriptor.min ?? 0);
      input.max = String(descriptor.max ?? 100);
      input.step = String(
        descriptor.type === "integer"
          ? 1
          : descriptor.step ?? 0.1,
      );
    } else {
      input.type = "number";
      input.step = "1";
    }
    input.value = String(params[key] ?? descriptor.default);
    input.addEventListener("input", () => onChange({
      [key]: descriptor.type === "integer" || descriptor.type === "seed"
        ? Math.trunc(Number(input.value))
        : Number(input.value),
    }));
    label.append(input);
  }
}

export function renderPanel(container: HTMLElement, entry: PanelEntry): void {
  container.replaceChildren();

  const heading = document.createElement("h3");
  heading.textContent = entry.title;
  container.append(heading);

  if (entry.generic) renderGenericControls(container, entry.generic);

  if (entry.presets?.length || entry.onSavePreset) {
    const presetLabel = addLabel(container, "Preset");
    const presetControls = document.createElement("div");
    presetControls.className = "panel-preset-controls";
    const select = document.createElement("select");
    select.append(new Option("(current)", ""));
    for (const preset of entry.presets ?? []) {
      select.append(new Option(preset.title, preset.id));
    }
    select.addEventListener("change", () => {
      const preset = entry.presets?.find((candidate) => candidate.id === select.value);
      if (preset) entry.onPreset?.(preset);
    });
    presetControls.append(select);
    if (entry.onSavePreset) {
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.textContent = "Save";
      saveBtn.title = "Save current parameters as a project preset";
      saveBtn.addEventListener("click", () => entry.onSavePreset?.());
      presetControls.append(saveBtn);
    }
    presetLabel.append(presetControls);
  }

  renderSchemaControls(container, entry.schema, entry.params, entry.onChange);
}
