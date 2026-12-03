import type { ElementTransform } from "@gen-stage/contract";

export interface TransformControl {
  value: ElementTransform;
  onChange: (value: ElementTransform) => void;
  disabled?: boolean;
  scaleLocked?: boolean;
  onScaleLockChange?: (locked: boolean) => void;
  onReady?: (sync: (value: ElementTransform) => void) => void;
}

export interface GenericControls {
  transform?: TransformControl;
}

type TransformKey = keyof ElementTransform;

interface AxisSpec {
  key: TransformKey;
  label: string;
  step: number;
  unit?: string;
}

const axes: AxisSpec[] = [
  { key: "position", label: "Position", step: 0.01 },
  { key: "rotation", label: "Rotation", step: 1, unit: "°" },
  { key: "scale", label: "Scale", step: 0.01 },
];

interface AxisRow {
  row: HTMLElement;
  inputs: HTMLInputElement[];
}

function axisRow(
  key: TransformKey,
  values: ElementTransform,
  disabled: boolean,
  onAxisChange: (key: TransformKey, index: number, value: number) => void,
): AxisRow {
  const row = document.createElement("div");
  row.className = "generic-axis-row";
  row.dataset.genericAxis = key;
  const inputs: HTMLInputElement[] = [];

  for (let index = 0; index < 3; index += 1) {
    const label = document.createElement("label");
    label.className = "generic-axis";
    label.textContent = ["X", "Y", "Z"][index] ?? "";
    const input = document.createElement("input");
    input.type = "number";
    input.step = String(axes.find((axis) => axis.key === key)?.step ?? 0.01);
    input.value = String(values[key][index] ?? 0);
    input.disabled = disabled;
    input.setAttribute("aria-label", `${key} ${["X", "Y", "Z"][index] ?? ""}`);
    input.addEventListener("input", () => {
      onAxisChange(key, index, Number(input.value));
    });
    label.append(input);
    row.append(label);
    inputs.push(input);
  }
  return { row, inputs };
}

function sameScale(value: ElementTransform): boolean {
  return value.scale[0] === value.scale[1] && value.scale[1] === value.scale[2];
}

export function renderTransformControls(
  container: HTMLElement,
  control: TransformControl,
): void {
  const group = document.createElement("fieldset");
  group.className = "generic-controls";
  group.dataset.genericControl = "transform";
  const legend = document.createElement("legend");
  legend.textContent = "Transform";
  group.append(legend);

  const values: ElementTransform = {
    position: [...control.value.position] as ElementTransform["position"],
    rotation: [...control.value.rotation] as ElementTransform["rotation"],
    scale: [...control.value.scale] as ElementTransform["scale"],
  };
  let scaleLocked = control.scaleLocked ?? sameScale(values);

  if (control.onScaleLockChange) {
    const lockLabel = document.createElement("label");
    lockLabel.className = "generic-scale-lock";
    lockLabel.textContent = "Uniform scale";
    const lock = document.createElement("input");
    lock.type = "checkbox";
    lock.checked = scaleLocked;
    lock.disabled = control.disabled === true;
    lock.addEventListener("change", () => {
      scaleLocked = lock.checked;
      control.onScaleLockChange?.(scaleLocked);
    });
    lockLabel.append(lock);
    group.append(lockLabel);
  }

  const emit = () => control.onChange({
    position: [...values.position] as ElementTransform["position"],
    rotation: [...values.rotation] as ElementTransform["rotation"],
    scale: [...values.scale] as ElementTransform["scale"],
  });

  const rows = new Map<TransformKey, AxisRow>();
  for (const axis of axes) {
    const heading = document.createElement("span");
    heading.className = "generic-axis-heading";
    heading.textContent = axis.unit ? `${axis.label} (${axis.unit})` : axis.label;
    group.append(heading);
    const axisControl = axisRow(axis.key, values, control.disabled === true, (key, index, value) => {
      if (key === "scale" && scaleLocked) {
        values.scale = [value, value, value];
        const scaleInputs = rows.get("scale")?.inputs;
        if (scaleInputs) {
          for (let axisIndex = 0; axisIndex < scaleInputs.length; axisIndex += 1) {
            scaleInputs[axisIndex].value = String(value);
          }
        }
      } else {
        values[key][index] = value;
      }
      emit();
    });
    rows.set(axis.key, axisControl);
    group.append(axisControl.row);
  }

  control.onReady?.((next) => {
    for (const axis of axes) {
      values[axis.key] = [...next[axis.key]] as ElementTransform[TransformKey];
      const axisInputs = rows.get(axis.key)?.inputs;
      if (!axisInputs) continue;
      for (let i = 0; i < axisInputs.length; i += 1) {
        const input = axisInputs[i];
        if (typeof document !== "undefined" && document.activeElement === input) continue;
        const rounded = Number((next[axis.key][i] ?? 0).toFixed(2));
        const formatted = String(Object.is(rounded, -0) ? 0 : rounded);
        if (input.value !== formatted) input.value = formatted;
      }
    }
  });

  container.append(group);
}

export function renderGenericControls(
  container: HTMLElement,
  controls: GenericControls,
): void {
  if (controls.transform) renderTransformControls(container, controls.transform);
}
