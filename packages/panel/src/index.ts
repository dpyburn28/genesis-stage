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
export { renderFieldVisualizerControls } from "./field-visualizer";
export type {
  FieldVisualizerControlsController,
  FieldVisualizerControlsOptions,
  FieldVisualizerState,
} from "./field-visualizer";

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

    if (descriptor.type === "curve") {
      const rawPoints = Array.isArray(params[key]) ? params[key] : descriptor.default;
      let points: Array<[number, number]> = (Array.isArray(rawPoints) ? rawPoints : [])
        .filter((p): p is [number, number] =>
          Array.isArray(p) && p.length >= 2 && typeof p[0] === "number" && typeof p[1] === "number"
          && Number.isFinite(p[0]) && Number.isFinite(p[1]))
        .map(([x, y]) => [x, y]);
      if (points.length === 0) points = [[0, 0], [1, 1]];

      const wrapper = document.createElement("div");
      wrapper.className = "panel-curve";
      const headerRow = document.createElement("div");
      headerRow.className = "panel-curve-header";
      const title = document.createElement("span");
      title.textContent = descriptorLabel(key, descriptor);
      const addPointBtn = document.createElement("button");
      addPointBtn.type = "button";
      addPointBtn.textContent = "+ Point";
      headerRow.append(title, addPointBtn);
      wrapper.append(headerRow);

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("viewBox", "0 0 120 48");
      svg.setAttribute("class", "panel-curve-svg");
      const polyline = document.createElementNS(svgNS, "polyline");
      polyline.setAttribute("fill", "none");
      polyline.setAttribute("stroke", "#60a5fa");
      polyline.setAttribute("stroke-width", "1.5");
      svg.append(polyline);
      const pointsGroup = document.createElementNS(svgNS, "g");
      svg.append(pointsGroup);
      wrapper.append(svg);

      const rowsContainer = document.createElement("div");
      rowsContainer.className = "panel-curve-rows";
      wrapper.append(rowsContainer);

      const syncSvg = () => {
        const sorted = [...points].sort((a, b) => a[0] - b[0]);
        const ys = sorted.map((p) => p[1]);
        const minY = Math.min(0, ...ys);
        const maxY = Math.max(1, ...ys);
        const spanY = maxY - minY || 1;
        const mapX = (x: number) => Math.max(0, Math.min(1, x)) * 112 + 4;
        const mapY = (y: number) => 44 - ((y - minY) / spanY) * 40;
        polyline.setAttribute("points", sorted.map(([x, y]) => `${mapX(x).toFixed(1)},${mapY(y).toFixed(1)}`).join(" "));
        pointsGroup.replaceChildren();
        for (const [x, y] of sorted) {
          const dot = document.createElementNS(svgNS, "circle");
          dot.setAttribute("cx", mapX(x).toFixed(1));
          dot.setAttribute("cy", mapY(y).toFixed(1));
          dot.setAttribute("r", "2.5");
          dot.setAttribute("fill", "#93c5fd");
          pointsGroup.append(dot);
        }
      };

      const renderRows = () => {
        rowsContainer.replaceChildren();
        points.forEach((pt, idx) => {
          const row = document.createElement("div");
          row.className = "panel-curve-row";
          const xIn = document.createElement("input");
          xIn.type = "number";
          xIn.step = "0.05";
          xIn.min = "0";
          xIn.max = "1";
          xIn.value = String(pt[0]);
          xIn.setAttribute("aria-label", `${descriptorLabel(key, descriptor)} point ${idx + 1} x`);
          const yIn = document.createElement("input");
          yIn.type = "number";
          yIn.step = "0.05";
          yIn.value = String(pt[1]);
          yIn.setAttribute("aria-label", `${descriptorLabel(key, descriptor)} point ${idx + 1} y`);
          const emit = () => {
            const nx = Number(xIn.value);
            const ny = Number(yIn.value);
            if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
            points[idx] = [Math.max(0, Math.min(1, nx)), ny];
            const sorted = [...points].sort((a, b) => a[0] - b[0]);
            syncSvg();
            onChange({ [key]: sorted });
          };
          xIn.addEventListener("change", emit);
          yIn.addEventListener("change", emit);

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.textContent = "−";
          delBtn.disabled = points.length <= 2;
          delBtn.addEventListener("click", () => {
            if (points.length <= 2) return;
            points = points.filter((_, i) => i !== idx);
            renderRows();
            syncSvg();
            onChange({ [key]: [...points].sort((a, b) => a[0] - b[0]) });
          });
          row.append(xIn, yIn, delBtn);
          rowsContainer.append(row);
        });
      };

      addPointBtn.addEventListener("click", () => {
        points = [...points, [0.5, 0.5] as [number, number]].sort((a, b) => a[0] - b[0]);
        renderRows();
        syncSvg();
        onChange({ [key]: points });
      });

      syncSvg();
      renderRows();
      container.append(wrapper);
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
        return descriptor.type === "number" && descriptor.unit ? `${text} ${descriptor.unit}` : text;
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
