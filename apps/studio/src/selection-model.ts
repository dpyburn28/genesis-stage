import type { CompositionFile, RegisteredDefinition } from "@gen-stage/contract";
import type { DefinitionRegistry } from "@gen-stage/runtime";
import type { StudioSelection } from "./studio-context";

export type RoleKey =
  | "generator"
  | "simulation"
  | "field"
  | "bundle"
  | "effect"
  | "rig"
  | "layer"
  | "unknown";

export function roleKey(definition: RegisteredDefinition | undefined): RoleKey {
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

export function matchesSelection(current: StudioSelection | undefined, selection: StudioSelection): boolean {
  if (!current || current.kind !== selection.kind) return false;
  if (selection.kind === "layer" && current.kind === "layer") {
    return current.elementId === selection.elementId && current.layerId === selection.layerId;
  }
  if (selection.kind === "element" && current.kind === "element") return current.id === selection.id;
  if (selection.kind === "effect" && current.kind === "effect") return current.id === selection.id;
  if (selection.kind === "rig" && current.kind === "rig") return current.id === selection.id;
  return false;
}

export function selectionTitle(
  selection: StudioSelection,
  composition: CompositionFile,
  registry: DefinitionRegistry,
): string {
  if (selection.kind === "element") {
    const element = composition.elements.find((candidate) => candidate.id === selection.id);
    return registry.get(element?.definition ?? "")?.title ?? selection.id;
  }
  if (selection.kind === "layer") {
    const layer = composition.elements
      .find((candidate) => candidate.id === selection.elementId)
      ?.layers?.find((candidate) => candidate.id === selection.layerId);
    return registry.get(layer?.definition ?? "")?.title ?? selection.layerId;
  }
  if (selection.kind === "effect") {
    const effect = composition.effects?.find((candidate) => candidate.id === selection.id);
    return registry.get(effect?.definition ?? "")?.title ?? selection.id;
  }
  const rig = composition.rigs?.find((candidate) => candidate.id === selection.id);
  return registry.get(rig?.definition ?? "")?.title ?? selection.id;
}
