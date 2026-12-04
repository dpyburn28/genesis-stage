import { resolveParams, type ModulatorBinding, type Schema } from "@gen-stage/contract";

export interface BindingTargetOption {
  path: string;
  label: string;
  min?: number;
  max?: number;
  defaultValue?: number;
}

export interface ModulatorOption {
  id: string;
  title: string;
  schema: Schema;
}

export interface BindingsControlsOptions {
  bindings: ModulatorBinding[];
  targets: BindingTargetOption[];
  modulators?: ModulatorOption[];
  disabled?: boolean;
  onChange: (next: ModulatorBinding[]) => void;
}

const DEFAULT_LFO_OPTION: ModulatorOption = {
  id: "mod.lfo",
  title: "LFO",
  schema: {
    rate: { type: "number", default: 1, min: 0, effect: "uniform" },
    phase: { type: "number", default: 0, effect: "uniform" },
  },
};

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
  const modulators = options.modulators?.length ? options.modulators : [DEFAULT_LFO_OPTION];

  if (bindings.length === 0) {
    const empty = document.createElement("p");
    empty.className = "studio-help";
    empty.textContent = "No active modulator bindings.";
    container.append(empty);
  }

  for (let index = 0; index < bindings.length; index += 1) {
    const binding = bindings[index];
    const modOption = modulators.find((m) => m.id === binding.modulator.definition);
    const card = document.createElement("div");
    card.className = "binding-card";

    const header = document.createElement("div");
    header.className = "binding-header";
    const title = document.createElement("span");
    title.textContent = `${binding.target} · ${modOption?.title ?? binding.modulator.definition}`;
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

    if (modOption) {
      const resolvedParams = resolveParams({
        schema: modOption.schema,
        element: binding.modulator.params,
      });
      for (const [key, descriptor] of Object.entries(modOption.schema)) {
        if (descriptor.type === "number" || descriptor.type === "integer" || descriptor.type === "seed") {
          const currentVal = typeof resolvedParams[key] === "number" ? resolvedParams[key] : descriptor.default;
          const step = descriptor.type === "number" ? (descriptor.step ?? 0.05) : 1;
          const min = "min" in descriptor ? descriptor.min : undefined;
          addNum(descriptor.label ?? key, currentVal, step, min, (n) => {
            const next = structuredClone(bindings);
            const coerced = descriptor.type === "number" ? n : Math.trunc(n);
            next[index].modulator.params = { ...next[index].modulator.params, [key]: coerced };
            options.onChange(next);
          });
        } else if (descriptor.type === "boolean") {
          const lbl = document.createElement("label");
          lbl.textContent = descriptor.label ?? key;
          const input = document.createElement("input");
          input.type = "checkbox";
          input.checked = Boolean(resolvedParams[key]);
          input.disabled = disabled;
          input.addEventListener("change", () => {
            const next = structuredClone(bindings);
            next[index].modulator.params = { ...next[index].modulator.params, [key]: input.checked };
            options.onChange(next);
          });
          lbl.append(input);
          card.append(lbl);
        } else if (descriptor.type === "enum") {
          const lbl = document.createElement("label");
          lbl.textContent = descriptor.label ?? key;
          const select = document.createElement("select");
          for (const opt of descriptor.options) select.append(new Option(opt, opt));
          select.value = String(resolvedParams[key] ?? descriptor.default);
          select.disabled = disabled;
          select.addEventListener("change", () => {
            const next = structuredClone(bindings);
            next[index].modulator.params = { ...next[index].modulator.params, [key]: select.value };
            options.onChange(next);
          });
          lbl.append(select);
          card.append(lbl);
        }
      }
    }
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

  const modSelect = document.createElement("select");
  modSelect.setAttribute("aria-label", "Modulator definition");
  modSelect.disabled = disabled;
  for (const mod of modulators) {
    modSelect.append(new Option(mod.title, mod.id));
  }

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
  addBtn.textContent = "Add";
  addBtn.disabled = disabled || availableTargets.length === 0;
  addBtn.addEventListener("click", () => {
    const selected = availableTargets.find((t) => t.path === targetSelect.value);
    const mod = modulators.find((m) => m.id === modSelect.value) ?? modulators[0];
    if (!selected || !mod) return;
    const min = selected.min ?? 0;
    const max = selected.max ?? (selected.defaultValue !== undefined ? selected.defaultValue * 2 || 1 : 1);
    const defaultModParams = resolveParams({ schema: mod.schema });
    const next: ModulatorBinding[] = [
      ...bindings,
      {
        modulator: { definition: mod.id, params: defaultModParams },
        target: selected.path,
        range: [min, max],
      },
    ];
    options.onChange(next);
  });

  addRow.append(modSelect, targetSelect, addBtn);
  container.append(addRow);
}
