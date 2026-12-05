import type { CompositionElement, RegisteredDefinition } from "@gen-stage/contract";
import type { StudioContext, StudioSelection } from "./studio-context";

export interface HierarchyController {
  rebuild(): void;
  syncSelection(): void;
}

type RoleKey =
  | "generator"
  | "simulation"
  | "field"
  | "bundle"
  | "effect"
  | "rig"
  | "layer"
  | "unknown";

function roleKey(definition: RegisteredDefinition | undefined): RoleKey {
  if (!definition) return "unknown";
  if ("members" in definition) return "bundle";
  switch (definition.role) {
    case "generator":
      return "generator";
    case "simulation":
      return "simulation";
    case "field":
      return "field";
    case "shadingLayer":
      return "layer";
    case "effect":
      return "effect";
    case "rig":
      return "rig";
    default:
      return "unknown";
  }
}

export function createHierarchyController(ctx: StudioContext): HierarchyController {
  const { elements, registry, state } = ctx;

  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-hierarchy-tab]"));
  const views = Array.from(document.querySelectorAll<HTMLElement>("[data-hierarchy-view]"));

  function selectTab(name: string): void {
    for (const tab of tabs) tab.setAttribute("aria-selected", String(tab.dataset.hierarchyTab === name));
    for (const view of views) view.hidden = view.dataset.hierarchyView !== name;
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      const name = tab.dataset.hierarchyTab;
      if (name) selectTab(name);
    });
  }

  function matches(selection: StudioSelection): boolean {
    const current = state.selection;
    if (!current || current.kind !== selection.kind) return false;
    if (selection.kind === "layer" && current.kind === "layer") {
      return current.elementId === selection.elementId && current.layerId === selection.layerId;
    }
    if (selection.kind === "element" && current.kind === "element") return current.id === selection.id;
    if (selection.kind === "effect" && current.kind === "effect") return current.id === selection.id;
    if (selection.kind === "rig" && current.kind === "rig") return current.id === selection.id;
    return false;
  }

  function nodeSelection(node: HTMLElement): StudioSelection | undefined {
    const kind = node.dataset.selectionKind;
    const id = node.dataset.selectionId;
    if (!kind || !id) return undefined;
    if (kind === "layer") {
      const elementId = node.dataset.selectionElement;
      return elementId ? { kind: "layer", elementId, layerId: id } : undefined;
    }
    if (kind === "element") return { kind: "element", id };
    if (kind === "effect") return { kind: "effect", id };
    if (kind === "rig") return { kind: "rig", id };
    return undefined;
  }

  function selectionAttributes(selection: StudioSelection): Record<string, string> {
    if (selection.kind === "layer") {
      return {
        "data-selection-kind": "layer",
        "data-selection-id": selection.layerId,
        "data-selection-element": selection.elementId,
      };
    }
    return { "data-selection-kind": selection.kind, "data-selection-id": selection.id };
  }

  function makeNode(
    selection: StudioSelection,
    role: RoleKey,
    title: string,
    subtitle: string,
    badge: string,
    child = false,
  ): HTMLButtonElement {
    const node = document.createElement("button");
    node.type = "button";
    node.className = child ? "rp-tree-child" : "rp-tree-item";
    for (const [key, value] of Object.entries(selectionAttributes(selection))) node.setAttribute(key, value);

    const dot = document.createElement("i");
    dot.className = `role-dot ${role}`;
    dot.setAttribute("aria-hidden", "true");

    const label = document.createElement("span");
    const strong = document.createElement("strong");
    strong.textContent = title;
    const small = document.createElement("small");
    small.textContent = subtitle;
    label.append(strong, small);

    const tag = document.createElement("b");
    tag.textContent = badge;

    node.append(dot, label, tag);
    node.classList.toggle("is-selected", matches(selection));
    node.addEventListener("click", () => ctx.selection.selectSelection(selection, true));
    return node;
  }

  function makeGroup(label: string, count: number): HTMLElement {
    const group = document.createElement("div");
    group.className = "rp-tree-group";
    const heading = document.createElement("div");
    heading.className = "rp-tree-heading";
    const text = document.createElement("span");
    text.textContent = label;
    const small = document.createElement("small");
    small.textContent = String(count);
    heading.append(text, small);
    group.append(heading);
    return group;
  }

  function elementBadge(role: RoleKey, enabled: boolean): string {
    if (!enabled) return "Off";
    if (role === "field") return "Field";
    if (role === "simulation") return "Sim";
    return "Visible";
  }

  function isLiveElement(id: string): boolean {
    const live = state.composition?.elements;
    return live ? live.some((candidate) => candidate.id === id) : true;
  }

  function rebuild(): void {
    elements.sceneTree.replaceChildren();
    const base = state.baseComposition;
    if (!base) return;

    const environment: CompositionElement[] = [];
    const sceneElements: CompositionElement[] = [];
    for (const element of base.elements) {
      const role = roleKey(registry.get(element.definition));
      if (role === "field" || role === "bundle") environment.push(element);
      else sceneElements.push(element);
    }

    const environmentGroup = makeGroup("Environment", environment.length);
    for (const element of environment) {
      const definition = registry.get(element.definition);
      const role = roleKey(definition);
      environmentGroup.append(makeNode(
        { kind: "element", id: element.id },
        role,
        definition?.title ?? element.id,
        `${element.id} · ${element.definition}`,
        elementBadge(role, isLiveElement(element.id)),
      ));
    }
    elements.sceneTree.append(environmentGroup);

    const elementGroup = makeGroup("Elements", sceneElements.length);
    for (const element of sceneElements) {
      const definition = registry.get(element.definition);
      const role = roleKey(definition);
      elementGroup.append(makeNode(
        { kind: "element", id: element.id },
        role,
        definition?.title ?? element.id,
        `${element.id} · ${element.definition}`,
        elementBadge(role, isLiveElement(element.id)),
      ));

      const liveLayers = state.composition?.elements.find((candidate) => candidate.id === element.id)?.layers ?? [];
      for (const layer of element.layers ?? []) {
        const layerDefinition = registry.get(layer.definition);
        const layerEnabled = liveLayers.some((candidate) => candidate.id === layer.id);
        elementGroup.append(makeNode(
          { kind: "layer", elementId: element.id, layerId: layer.id },
          "layer",
          layerDefinition?.title ?? layer.id,
          `${layer.id} · ${layer.definition}`,
          layerEnabled ? "Layer" : "Off",
          true,
        ));
      }
    }
    elements.sceneTree.append(elementGroup);

    const rigs = base.rigs ?? [];
    const liveRigs = state.composition?.rigs ?? rigs;
    const rigGroup = makeGroup("Camera rigs", rigs.length);
    for (const rig of rigs) {
      const definition = registry.get(rig.definition);
      const enabled = liveRigs.some((candidate) => candidate.id === rig.id);
      rigGroup.append(makeNode(
        { kind: "rig", id: rig.id },
        "rig",
        definition?.title ?? rig.id,
        `${rig.id} · ${rig.definition}`,
        enabled ? "Active" : "Off",
      ));
    }
    elements.sceneTree.append(rigGroup);

    const effects = base.effects ?? [];
    const liveEffects = state.composition?.effects ?? effects;
    const effectGroup = makeGroup("Effects · ordered", effects.length);
    for (const effect of effects) {
      const definition = registry.get(effect.definition);
      const liveEffect = liveEffects.find((candidate) => candidate.id === effect.id);
      const enabled = Boolean(liveEffect && liveEffect.enabled !== false);
      const mix = liveEffect?.mix ?? effect.mix ?? 1;
      effectGroup.append(makeNode(
        { kind: "effect", id: effect.id },
        "effect",
        definition?.title ?? effect.id,
        `${effect.id} · ${effect.definition} · mix ${Math.round(mix * 100)}%`,
        enabled ? "On" : "Off",
      ));
    }
    elements.sceneTree.append(effectGroup);

    syncSelection();
  }

  function syncSelection(): void {
    for (const node of elements.sceneTree.querySelectorAll<HTMLElement>("[data-selection-kind]")) {
      const selection = nodeSelection(node);
      node.classList.toggle("is-selected", Boolean(selection && matches(selection)));
    }
  }

  ctx.selection.addSelectionListener(syncSelection);

  return { rebuild, syncSelection };
}
