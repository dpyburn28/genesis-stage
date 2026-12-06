import * as THREE from "three";
import {
  createSeededRandom,
  resolveElementTransform,
  resolveParams,
  type BundleDefinition,
  type CompositionElement,
  type CompositionFile,
  type CompositionLayer,
  type ElementTransformInput,
  type Preset,
  type RegisteredDefinition,
  type Schema,
  type ShadingLayerDefinition,
  type ShadingLayerInstance,
} from "@gen-stage/contract";
import { attachShadingLayers, type AttachedShadingLayer } from "./shading";
import { findPreset } from "./presets";
import type { CompositionRuntimeState, LoadedElement, LoadedLayer } from "./internals";

export interface RequirementInfo { capability: string; optional?: boolean; source: string }

export function setElementParams(state: CompositionRuntimeState, id: string, changed: Record<string, unknown>): void {
    state.scoreState = undefined;
    const element = state.loaded.get(id);
    if (!element) throw new Error(`No loaded element: ${id}`);
    Object.assign(element.params, changed);
    const uniformOnly = Object.entries(changed).every(([key]) => {
      const descriptor = (element.definition.schema as Record<string, unknown>)[key];
      return descriptor && typeof descriptor === "object"
        && "effect" in descriptor
        && descriptor.effect === "uniform";
    });
    if (uniformOnly) {
      for (const member of element.members) {
        member.instance.setParams(changed);
      }
      return;
    }
    state.rebuildElement(element);

}

export function setElementTransform(state: CompositionRuntimeState, id: string, changed: ElementTransformInput): void {
    state.scoreState = undefined;
    const element = state.loaded.get(id);
    if (!element) throw new Error(`No loaded element: ${id}`);
    element.transform = resolveElementTransform({ ...element.transform, ...changed });
    state.applyElementTransform(element);

}

export function setLayerParams(state: CompositionRuntimeState, id: string, changed: Record<string, unknown>): void {
    state.scoreState = undefined;
    for (const element of state.loaded.values()) {
      const layer = element.layers.find((candidate) => candidate.id === id);
      if (!layer) continue;
      Object.assign(layer.params, changed);
      const uniformOnly = Object.entries(changed).every(([key]) => {
        const descriptor = (layer.definition.schema as Record<string, unknown>)[key];
        return descriptor && typeof descriptor === "object"
          && "effect" in descriptor
          && descriptor.effect === "uniform";
      });
      if (uniformOnly) {
        layer.instance.setParams(changed);
        layer.config.params = { ...layer.config.params, ...changed };
      } else {
        layer.config.params = { ...layer.config.params, ...changed };
        state.rebuildElement(element);
      }
      return;
    }
    throw new Error(`No loaded layer: ${id}`);

}

export function resolveElementOrder(state: CompositionRuntimeState, composition: CompositionFile): CompositionElement[] {
    const result: CompositionElement[] = [];
    const remaining = [...composition.elements];
    const pending = new Set(remaining.map((element) => element.id));
    const providers = new Set<string>();

    for (const element of remaining) {
      const definition = state.registry.get(element.definition);
      if (definition) {
        for (const capability of definition.provides ?? []) providers.add(capability);
      }
    }

    while (remaining.length) {
      let progress = false;
      for (let index = 0; index < remaining.length; index += 1) {
        const element = remaining[index];
        if (!state.registry.get(element.definition)) {
          throw new Error(`Missing generator definition: ${element.definition}`);
        }
        const requirements = requirementsFor(state, element);
        const missingHard = requirements.filter(
          (requirement) => !requirement.optional && !providers.has(requirement.capability),
        );
        if (missingHard.length) {
          throw new Error(
            `${missingHard[0].source} requires ${missingHard.map((item) => item.capability).join(", ")}`,
          );
        }
        const unmetProviders = requirements
          .filter((requirement) => {
            const providerElements = composition.elements.filter((candidate) => {
              const candidateDefinition = state.registry.get(candidate.definition);
              return candidateDefinition?.provides?.includes(requirement.capability);
            });
            return providerElements.some((candidate) => pending.has(candidate.id));
          });
        if (unmetProviders.length) continue;
        result.push(element);
        remaining.splice(index, 1);
        pending.delete(element.id);
        progress = true;
        break;
      }
      if (!progress) {
        throw new Error("Unable to resolve element provider dependencies");
      }
    }
    return result;

}

export function requirementsFor(state: CompositionRuntimeState, element: CompositionElement): RequirementInfo[] {
  const definition = state.registry.get(element.definition);
  if (!definition) {
    throw new Error(`Missing generator definition: ${element.definition}`);
  }
  const requirements = (definition.requires ?? []).map((requirement) => ({
    ...requirement,
    source: `Element "${element.id}"`,
  }));
  for (const layer of element.layers ?? []) {
    const layerDefinition = state.registry.get(layer.definition);
    if (!layerDefinition) {
      throw new Error(`Missing definition: ${layer.definition}`);
    }
    if ("members" in layerDefinition || layerDefinition.role !== "shadingLayer") {
      throw new Error(`Definition "${layer.definition}" is not a shading layer`);
    }
    for (const requirement of layerDefinition.requires ?? []) {
      requirements.push({
        ...requirement,
        source: `Layer "${layer.id}" on element "${element.id}"`,
      });
    }
  }
  return requirements;
}

export function createElement(state: CompositionRuntimeState, id: string, definition: RegisteredDefinition, params: Record<string, unknown>, resolvedSeed: number, layerConfigs: CompositionLayer[], presets: Preset[], transformInput?: ElementTransformInput): void {
    const loaded: LoadedElement = {
      id,
      definition,
      params,
      resolvedSeed,
      layerConfigs,
      layers: [],
      members: [],
      roots: [],
      transform: resolveElementTransform(transformInput),
      presets,
    };

    if ("members" in definition) {
      state.createBundleMembers(loaded, definition as BundleDefinition, params);
    } else if (definition.role === "field") {
      const field = definition.create(state.ctx, params);
      loaded.members.push({ kind: "field", definition, instance: field });
      state.fields.set(definition.provides?.[0] ?? definition.id, field);
    } else if (definition.role === "generator") {
      const data = definition.generate(params, resolvedSeed, {
        random: createSeededRandom,
        fields: state.fields,
      });
      const instance = definition.create(data, state.ctx, params, state.assets.scope(definition.id));
      loaded.members.push({ kind: "generator", definition, instance });
      state.addElementRoot(loaded, instance.root as THREE.Object3D);
    } else if (definition.role === "simulation") {
      const instance = definition.create(state.ctx, params, resolvedSeed);
      loaded.members.push({ kind: "simulation", definition, instance });
      state.addElementRoot(loaded, instance.root as THREE.Object3D);
    }
    state.createLayers(loaded);
    state.loaded.set(id, loaded);

}

export function createBundleMembers(state: CompositionRuntimeState, loaded: LoadedElement, bundle: BundleDefinition, params: Record<string, unknown>): void {
    for (const member of bundle.members) {
      if (member.role === "field") {
        const field = member.create(state.ctx, params);
        loaded.members.push({ kind: "field", definition: member, instance: field });
        for (const capability of member.provides ?? []) state.fields.set(capability, field);
      }
    }
    for (const member of bundle.members) {
      if (member.role === "generator") {
        const data = member.generate(params, loaded.resolvedSeed, {
          random: createSeededRandom,
          fields: state.fields,
        });
        const instance = member.create(data, state.ctx, params, state.assets.scope(member.id));
        loaded.members.push({ kind: "generator", definition: member, instance });
        state.addElementRoot(loaded, instance.root as THREE.Object3D);
      }
    }
    for (const member of bundle.members) {
      if (member.role === "simulation") {
        const instance = member.create(state.ctx, params, loaded.resolvedSeed);
        loaded.members.push({ kind: "simulation", definition: member, instance });
        state.addElementRoot(loaded, instance.root as THREE.Object3D);
      }
    }

}

export function rebuildElement(state: CompositionRuntimeState, element: LoadedElement): void {
    for (const layer of [...element.layers].reverse()) layer.instance.dispose();
    element.layers.length = 0;
    for (const member of [...element.members].reverse()) member.instance.dispose();
    element.container?.clear();
    element.members.length = 0;
    element.roots.length = 0;
    state.createElementContent(element);
    state.createLayers(element);

}

export function ensureElementContainer(state: CompositionRuntimeState, element: LoadedElement): THREE.Group {
    if (!element.container) {
      const container = new THREE.Group();
      container.name = element.id;
      container.userData.elementId = element.id;
      container.userData.definition = element.definition.id;
      state.scene.add(container);
      element.container = container;
      state.applyElementTransform(element);
    }
    return element.container;

}

export function addElementRoot(state: CompositionRuntimeState, element: LoadedElement, root: THREE.Object3D): void {
    state.ensureElementContainer(element).add(root);
    element.roots.push(root);

}

export function applyElementTransform(state: CompositionRuntimeState, element: LoadedElement): void {
    const container = element.container;
    if (!container) return;
    const { position, rotation, scale } = element.transform;
    container.position.set(position[0], position[1], position[2]);
    container.rotation.set(
      THREE.MathUtils.degToRad(rotation[0]),
      THREE.MathUtils.degToRad(rotation[1]),
      THREE.MathUtils.degToRad(rotation[2]),
    );
    container.scale.set(scale[0], scale[1], scale[2]);
    container.updateMatrix();

}

export function createLayers(state: CompositionRuntimeState, element: LoadedElement): void {
    if (element.layerConfigs.length === 0) return;
    if (element.roots.length === 0) {
      throw new Error(`Element "${element.id}" has shading layers but no material-bearing root`);
    }

    const attachments: AttachedShadingLayer[] = [];
    for (const config of element.layerConfigs) {
      const definition = state.registry.require(config.definition);
      if ("members" in definition || definition.role !== "shadingLayer") {
        throw new Error(`Definition "${config.definition}" is not a shading layer`);
      }
      const preset = findPreset(definition, config.preset, element.presets);
      const params = resolveParams({
        schema: definition.schema as Schema,
        preset: preset?.params,
        element: config.params as Record<string, unknown>,
      });
      const instance = definition.create(state.ctx, params);
      const loadedLayer: LoadedLayer = {
        id: config.id,
        config,
        definition: definition as unknown as ShadingLayerDefinition<Record<string, unknown>>,
        params,
        instance: instance as unknown as ShadingLayerInstance<Record<string, unknown>>,
      };
      element.layers.push(loadedLayer);
      attachments.push({
        definition: loadedLayer.definition,
        instance: loadedLayer.instance,
      });
    }

    for (const root of element.roots) {
      let hasMesh = false;
      root.traverse((object) => {
        if ((object as THREE.Mesh).isMesh) hasMesh = true;
      });
      if (!hasMesh) {
        throw new Error(
          `Element "${element.id}" has shading layers but its root contains no mesh`,
        );
      }
      attachShadingLayers(root, attachments);
    }

}

export function createElementContent(state: CompositionRuntimeState, element: LoadedElement): void {
    if ("members" in element.definition) {
      state.createBundleMembers(
        element,
        element.definition as BundleDefinition,
        element.params,
      );
    } else if (element.definition.role === "field") {
      const field = element.definition.create(state.ctx, element.params);
      element.members.push({ kind: "field", definition: element.definition, instance: field });
      state.fields.set(element.definition.provides?.[0] ?? element.definition.id, field);
    } else if (element.definition.role === "generator") {
      const data = element.definition.generate(element.params, element.resolvedSeed, {
        random: createSeededRandom,
        fields: state.fields,
      });
      const instance = element.definition.create(data, state.ctx, element.params, state.assets.scope(element.definition.id));
      element.members.push({ kind: "generator", definition: element.definition, instance });
      state.addElementRoot(element, instance.root as THREE.Object3D);
    } else if (element.definition.role === "simulation") {
      const instance = element.definition.create(state.ctx, element.params, element.resolvedSeed);
      element.members.push({ kind: "simulation", definition: element.definition, instance });
      state.addElementRoot(element, instance.root as THREE.Object3D);
    }

}
