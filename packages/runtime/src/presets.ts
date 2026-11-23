import type { Preset, RegisteredDefinition } from "@gen-stage/contract";

export function findPreset(definition: RegisteredDefinition, id: string | undefined, presets: Preset[]): Preset | undefined {
  if (!id) return undefined;
  const preset = presets.find((candidate) =>
    candidate.id === id && "target" in candidate
    && typeof candidate.target === "object" && candidate.target !== null
    && "definition" in candidate.target && candidate.target.definition === definition.id,
  ) ?? definition.presets?.find((candidate) => candidate.id === id)
    ?? presets.find((candidate) => candidate.id === id && !("target" in candidate));
  if (preset && "target" in preset && (
    typeof preset.target !== "object" || preset.target === null
    || !("apiVersion" in preset.target) || preset.target.apiVersion !== definition.apiVersion
  )) throw new Error(`Preset "${preset.id}" has an unsupported target apiVersion`);
  return preset;
}
