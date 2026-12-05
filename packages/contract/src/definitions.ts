import {
  CONTRACT_API_VERSION,
  type BundleDefinition,
  type Capability,
  type DefinitionBase,
  type EffectDefinition,
  type FieldDefinition,
  type GeneratorDefinition,
  type ModulatorDefinition,
  type Requirement,
  type RigDefinition,
  type ShadingLayerDefinition,
  type SimulationDefinition,
} from "./types";

export function defineGenerator<P, D = unknown>(
  definition: GeneratorDefinition<P, D>,
): GeneratorDefinition<P, D> {
  validateDefinition(definition);
  return definition;
}

export function defineField<P, S = unknown>(
  definition: FieldDefinition<P, S>,
): FieldDefinition<P, S> {
  validateDefinition(definition);
  return definition;
}

export function defineSimulation<P>(definition: SimulationDefinition<P>): SimulationDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineModulator<P>(
  definition: ModulatorDefinition<P>,
): ModulatorDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineEffect<P>(definition: EffectDefinition<P>): EffectDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineShadingLayer<P>(
  definition: ShadingLayerDefinition<P>,
): ShadingLayerDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineRig<P>(definition: RigDefinition<P>): RigDefinition<P> {
  validateDefinition(definition);
  return definition;
}

export function defineBundle<P>(
  definition: BundleDefinition<P>,
): BundleDefinition<P> {
  if (!definition.id || !definition.members.length) {
    throw new Error("A bundle needs an id and at least one member");
  }
  if (definition.members.length < 2) {
    throw new Error(`Bundle "${definition.id}" must contain at least two role members`);
  }
  return {
    ...definition,
    provides: definition.provides ?? aggregateProvides(definition.members),
    requires: definition.requires ?? aggregateRequirements(definition.members),
  };
}

function aggregateProvides(
  members: Array<{ provides?: Capability[] }>,
): Capability[] {
  return [...new Set(members.flatMap((member) => member.provides ?? []))];
}

function aggregateRequirements(
  members: Array<{ requires?: Requirement[] }>,
): Requirement[] {
  return [...new Map(
    members
      .flatMap((member) => member.requires ?? [])
      .map((requirement) => [requirement.capability, requirement]),
  ).values()];
}

function validateDefinition(definition: DefinitionBase): void {
  if (!definition.id) throw new Error("A definition needs an id");
  if (!Number.isInteger(definition.apiVersion)) throw new Error(`"${definition.id}" needs an apiVersion`);
  if (!definition.title) throw new Error(`"${definition.id}" needs a title`);
  if (!definition.version) throw new Error(`"${definition.id}" needs a version`);
  if (!definition.schema) throw new Error(`"${definition.id}" needs a parameter schema`);
}
