import type { ModulatorBinding } from "@gen-stage/contract";

export interface BindingTargetOption {
  path: string;
  label: string;
  min?: number;
  max?: number;
  defaultValue?: number;
}

export interface BindingsControlsOptions {
  bindings: ModulatorBinding[];
  targets: BindingTargetOption[];
  disabled?: boolean;
  onChange: (next: ModulatorBinding[]) => void;
}

function numParam(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function renderBindingsControls(
  container: HTMLElement,
  options: BindingsControlsOptions,
): void {
  container.replaceChildren();

  const heading = document.createElement("h3");
  heading.textContent = "Modulators";
  container.append(heading);

  const disabled = options.disabled === true;
  const bindings = structuredClone(options.bindings);

  if (bindings.length === 0) {
    const empty = document.createElement("p");
    empty.className = "studio-help";
    empty.textContent = "No active modulator bindings.";
    container.append(empty);
  }

  for (let index = 0; index < bindings.length; index += 1) {
    const binding = bindings[index];
    const card = document.createElement("div");
    card.className = "binding-card";

    const header = document.createElement("div");
    header.className = "binding-header";
    const title = document.createElement("span");
    title.textContent = `${binding.target} · LFO`;
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "Remove";
    removeBtn.disabled = disabled;
    removeBtn.addEventListener("click", () => {
      const next = bindings.filter((_, i) => i !== index);
      options.onChange(next);
    });
    header.append(title, removeBtn);
    card.append(header);

    const params = binding.modulator.params ?? {};
    const rate = numParam(params.rate, 0.5);
    const phase = numParam(params.phase, 0);
    const range = binding.range ?? [0, 1];

    const addNum = (labelText: string, value: number, step: number, min: number | undefined, onVal: (n: number) => void) => {
      const lbl = document.createElement("label");
      lbl.textContent = labelText;
      const input = document.createElement("input");
      input.type = "number";
      input.step = String(step);
      if (min !== undefined) input.min = String(min);
      input.value = String(value);
      input.disabled = disabled;
      input.addEventListener("change", () => {
        const parsed = Number(input.value);
        if (Number.isFinite(parsed)) onVal(parsed);
      });
      lbl.append(input);
      card.append(lbl);
    };

    addNum("Rate (Hz)", rate, 0.05, 0, (n) => {
      const next = structuredClone(bindings);
      next[index].modulator.params = { ...next[index].modulator.params, rate: Math.max(0, n) };
      options.onChange(next);
    });
    addNum("Phase", phase, 0.05, undefined, (n) => {
      const next = structuredClone(bindings);
      next[index].modulator.params = { ...next[index].modulator.params, phase: n };
      options.onChange(next);
    });
    addNum("Range min", range[0], 0.1, undefined, (n) => {
      const next = structuredClone(bindings);
      const current = next[index].range ?? [0, 1];
      next[index].range = [n, current[1]];
      options.onChange(next);
    });
    addNum("Range max", range[1], 0.1, undefined, (n) => {
      const next = structuredClone(bindings);
      const current = next[index].range ?? [0, 1];
      next[index].range = [current[0], n];
      options.onChange(next);
    });

    container.append(card);
  }

  const usedTargets = new Set(bindings.map((b) => b.target));
  const availableTargets = options.targets.filter((t) => !usedTargets.has(t.path));

  const addRow = document.createElement("div");
  addRow.className = "binding-add-row";
  const targetSelect = document.createElement("select");
  targetSelect.setAttribute("aria-label", "Modulator target");
  if (availableTargets.length === 0) {
    targetSelect.append(new Option("(no available targets)", ""));
    targetSelect.disabled = true;
  } else {
    targetSelect.disabled = disabled;
    for (const target of availableTargets) {
      targetSelect.append(new Option(target.label, target.path));
    }
  }

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.textContent = "Add LFO";
  addBtn.disabled = disabled || availableTargets.length === 0;
  addBtn.addEventListener("click", () => {
    const selected = availableTargets.find((t) => t.path === targetSelect.value);
    if (!selected) return;
    const min = selected.min ?? 0;
    const max = selected.max ?? (selected.defaultValue !== undefined ? selected.defaultValue * 2 || 1 : 1);
    const next: ModulatorBinding[] = [
      ...bindings,
      {
        modulator: { definition: "mod.lfo", params: { rate: 0.25, phase: 0 } },
        target: selected.path,
        range: [min, max],
      },
    ];
    options.onChange(next);
  });

  addRow.append(targetSelect, addBtn);
  container.append(addRow);
}
