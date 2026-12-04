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
export type { BindingTargetOption, BindingsControlsOptions, ModulatorOption } from "./bindings";

export interface PanelEntry {
  id: string;
  title: string;
  schema: Schema;
  params: Record<string, unknown>;
  presets?: Array<{ id: string; title: string; params: Record<string, unknown> }>;
  generic?: GenericControls;
  collapsed?: boolean;
  onToggleCollapse?: (collapsed: boolean) => void;
  visible?: boolean;
  onToggleVisible?: (visible: boolean) => void;
  onSelect?: () => void;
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
    const initialValue = Number(params[key] ?? descriptor.default);
    if (descriptor.type !== "seed") {
      input.type = "range";
      input.min = String(descriptor.min ?? 0);
      input.max = String(descriptor.max ?? 100);
      input.step = String(
        descriptor.type === "integer"
          ? 1
          : descriptor.step ?? 0.1,
      );
      input.value = String(initialValue);

      const rangeRow = document.createElement("div");
      rangeRow.className = "panel-range-row";
      const readout = document.createElement("output");
      readout.className = "panel-range-value";
      const formatReadout = (val: number) => {
        const text = descriptor.type === "integer"
          ? String(Math.trunc(val))
          : String(Number(val.toFixed(3)));
        return descriptor.unit ? `${text} ${descriptor.unit}` : text;
      };
      readout.value = formatReadout(initialValue);
      input.addEventListener("input", () => {
        const nextVal = descriptor.type === "integer"
          ? Math.trunc(Number(input.value))
          : Number(input.value);
        readout.value = formatReadout(nextVal);
        onChange({ [key]: nextVal });
      });
      rangeRow.append(input, readout);
      label.append(rangeRow);
    } else {
      input.type = "number";
      input.step = "1";
      input.value = String(initialValue);
      input.addEventListener("input", () => onChange({
        [key]: Math.trunc(Number(input.value)),
      }));
      label.append(input);
    }
  }
}

export function renderPanel(container: HTMLElement, entry: PanelEntry): void {
  container.replaceChildren();

  const header = document.createElement("div");
  header.className = "panel-header";

  let collapsed = entry.collapsed === true;
  const body = document.createElement("div");
  body.className = "panel-body";
  body.hidden = collapsed;

  if (entry.onToggleCollapse) {
    const collapseBtn = document.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "panel-collapse-btn";
    collapseBtn.textContent = collapsed ? "▸" : "▾";
    collapseBtn.title = collapsed ? "Expand panel" : "Collapse panel";
    collapseBtn.setAttribute("aria-expanded", String(!collapsed));
    collapseBtn.addEventListener("click", () => {
      collapsed = !collapsed;
      body.hidden = collapsed;
      collapseBtn.textContent = collapsed ? "▸" : "▾";
      collapseBtn.title = collapsed ? "Expand panel" : "Collapse panel";
      collapseBtn.setAttribute("aria-expanded", String(!collapsed));
      entry.onToggleCollapse?.(collapsed);
    });
    header.append(collapseBtn);
  }

  const heading = document.createElement("h3");
  heading.textContent = entry.title;
  if (entry.onSelect) {
    heading.style.cursor = "pointer";
    heading.title = "Click to select in viewport";
    heading.addEventListener("click", () => entry.onSelect?.());
  }
  header.append(heading);

  if (entry.onToggleVisible) {
    let visible = entry.visible !== false;
    const visBtn = document.createElement("button");
    visBtn.type = "button";
    visBtn.className = "panel-visibility-btn";
    visBtn.textContent = visible ? "Hide" : "Show";
    visBtn.setAttribute("aria-pressed", String(!visible));
    visBtn.title = visible ? "Hide element in viewport" : "Show element in viewport";
    visBtn.addEventListener("click", () => {
      visible = !visible;
      visBtn.textContent = visible ? "Hide" : "Show";
      visBtn.setAttribute("aria-pressed", String(!visible));
      visBtn.title = visible ? "Hide element in viewport" : "Show element in viewport";
      entry.onToggleVisible?.(visible);
    });
    header.append(visBtn);
  }

  container.append(header, body);

  if (entry.generic) renderGenericControls(body, entry.generic);

  if (entry.presets?.length || entry.onSavePreset) {
    const presetLabel = addLabel(body, "Preset");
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

  renderSchemaControls(body, entry.schema, entry.params, entry.onChange);
}
