import * as THREE from "three";
import {
  resolveParams,
  resolveSeed,
  type CompositionFile,
  type Preset,
  type Schema,
} from "@gen-stage/contract";
import { findPreset } from "./presets";
import { createLiveBinding } from "./bindings";
import type { CompositionRuntimeState } from "./internals";

export function loadComposition(state: CompositionRuntimeState, composition: CompositionFile, presets: Preset[] = [], mode: "live" | "offline" | "scored" = "live"): void {
    if (composition.format !== "composition") {
      throw new Error(`Expected a composition file, received ${composition.format}`);
    }
    if (composition.version !== 1) {
      throw new Error(`Unsupported composition version: ${composition.version}`);
    }
    const targetIds = new Set<string>();
    for (const element of composition.elements) {
      if (targetIds.has(element.id)) {
        throw new Error(`Duplicate composition target id: ${element.id}`);
      }
      targetIds.add(element.id);
      for (const layer of element.layers ?? []) {
        if (targetIds.has(layer.id)) {
          throw new Error(`Duplicate composition target id: ${layer.id}`);
        }
        targetIds.add(layer.id);
        const layerDefinition = state.registry.get(layer.definition);
        if (!layerDefinition) {
          throw new Error(`Missing definition: ${layer.definition}`);
        }
        if ("members" in layerDefinition || layerDefinition.role !== "shadingLayer") {
          throw new Error(`Definition "${layer.definition}" is not a shading layer`);
        }
      }
    }
    const effectConfigs = (composition.effects ?? []).filter((effect) => effect.enabled !== false);
    for (const effect of composition.effects ?? []) {
      if (targetIds.has(effect.id)) throw new Error(`Duplicate composition target id: ${effect.id}`);
      targetIds.add(effect.id);
      if (effect.mix !== undefined && (!Number.isFinite(effect.mix) || effect.mix < 0 || effect.mix > 1)) {
        throw new Error(`Effect "${effect.id}" mix must be between 0 and 1`);
      }
      const definition = state.registry.require(effect.definition);
      if ("members" in definition || definition.role !== "effect") {
        throw new Error(`Definition "${effect.definition}" is not an effect`);
      }
      if (effect.enabled !== false && mode !== "live" && definition.deterministic === false) {
        throw new Error(`Effect "${effect.id}" is non-deterministic and cannot be used for ${mode} rendering`);
      }
    }
    let cameraRigCount = 0;
    for (const rig of composition.rigs ?? []) {
      if (targetIds.has(rig.id)) throw new Error(`Duplicate composition target id: ${rig.id}`);
      targetIds.add(rig.id);
      const definition = state.registry.require(rig.definition);
      if ("members" in definition || definition.role !== "rig") {
        throw new Error(`Definition "${rig.definition}" is not a rig`);
      }
      if ((definition.rigKind ?? "camera") === "camera") {
        cameraRigCount += 1;
        if (cameraRigCount > 1) {
          throw new Error("Only one rig may control the camera at a time");
        }
      }
    }

    state.dispose();

    try {
      state.ctx.mode = mode;
      const ordered = state.resolveElementOrder(composition);
      for (const element of ordered) {
        const definition = state.registry.require(element.definition);
        const preset = findPreset(definition, element.preset, presets);
        const params = resolveParams({
          schema: definition.schema as Schema,
          preset: preset?.params,
          element: element.params as Record<string, unknown>,
        });
        const seedParam = typeof params.seed === "number" ? params.seed : 1;
        const resolvedSeed = resolveSeed(composition.seed, seedParam);
        state.createElement(
          element.id,
          definition,
          params,
          resolvedSeed,
          element.layers ?? [],
          presets,
          element.transform,
        );
      }
      for (const effect of effectConfigs) state.createEffect(effect, presets);
      for (const rig of composition.rigs ?? []) {
        const definition = state.registry.require(rig.definition);
        if ("members" in definition || definition.role !== "rig") throw new Error(`Definition "${rig.definition}" is not a rig`);
        for (const requirement of definition.requires ?? []) {
          if (!requirement.optional && !state.fields.get(requirement.capability)) {
            throw new Error(`Rig "${rig.id}" requires ${requirement.capability}`);
          }
        }
        const params = resolveParams({
          schema: definition.schema as Schema,
          preset: findPreset(definition, rig.preset, presets)?.params,
          element: rig.params,
        });
        const instance = definition.create(state.ctx, params);
        if (instance.root instanceof THREE.Object3D) {
          state.scene.add(instance.root);
        }
        state.rigs.push({ id: rig.id, definition, params, instance });
      }
      if (mode === "live") {
        for (const binding of composition.bindings ?? []) {
          createLiveBinding(state, binding);
        }
      }
    } catch (error) {
      state.dispose();
      throw error;
    }

}

export function updateRuntime(state: CompositionRuntimeState): void {
    state.ctx.time.t = state.clock.t;
    state.ctx.time.dt = state.clock.dt;
    if (!state.scoreState && state.bindings.length > 0) {
      state.applyLiveBindings();
    }
    for (const element of state.loaded.values()) {
      for (const member of element.members) {
        member.instance.update?.(state.clock.dt, state.ctx);
      }
      for (const layer of element.layers) {
        layer.instance.update?.(state.clock.dt, state.ctx);
      }
    }
    state.updateRig();

}

export function disposeRuntime(state: CompositionRuntimeState): void {
    state.scoreState = undefined;
    for (const binding of state.bindings.reverse()) binding.instance.dispose();
    state.bindings.length = 0;
    for (const rig of state.rigs.reverse()) {
      if (rig.instance.root instanceof THREE.Object3D) rig.instance.root.removeFromParent();
      rig.instance.dispose();
    }
    state.rigs.length = 0;
    state.effectStack?.dispose();
    state.effectStack = undefined;
    for (const effect of state.effects.reverse()) effect.instance.dispose();
    state.effects.length = 0;
    for (const element of state.loaded.values()) {
      for (const layer of [...element.layers].reverse()) layer.instance.dispose();
      for (const member of [...element.members].reverse()) member.instance.dispose();
      for (const root of element.roots) root.removeFromParent();
      if (element.container) state.scene.remove(element.container);
    }
    state.loaded.clear();
    state.fields.clear();
    state.resources.dispose();

}
