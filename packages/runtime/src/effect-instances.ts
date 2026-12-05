import * as THREE from "three";
import {
  resolveParams,
  type CompositionEffect,
  type Preset,
  type Schema,
} from "@gen-stage/contract";
import { EffectStack } from "./effects";
import { findPreset } from "./presets";
import type { CompositionRuntimeState } from "./internals";

export function renderEffectStack(state: CompositionRuntimeState): void {
    if (!(state.renderer instanceof THREE.WebGLRenderer)) {
      throw new Error("Rendering requires a WebGLRenderer");
    }
    if (state.effects.length === 0) {
      state.renderer.render(state.scene, state.camera);
      return;
    }
    state.effectStack ??= new EffectStack(
      state.renderer,
      state.scene,
      state.camera,
      state.effects.map((effect) => ({ passes: effect.instance.passes, mix: effect.mix })),
    );
    state.effectStack.render(state.clock.t, state.clock.dt);

}

export function setEffectParams(state: CompositionRuntimeState, id: string, changed: Record<string, unknown>): void {
    state.scoreState = undefined;
    const effect = state.effects.find((candidate) => candidate.id === id);
    if (!effect) throw new Error(`No loaded effect: ${id}`);
    const uniformOnly = Object.keys(changed).every((key) => {
      const descriptor = effect.definition.schema[key];
      return descriptor && "effect" in descriptor && descriptor.effect === "uniform";
    });
    if (!uniformOnly) throw new Error(`Effect "${id}" requires a composition reload for non-uniform changes`);
    effect.instance.setParams(changed);
    Object.assign(effect.params, changed);

}

export function createEffect(state: CompositionRuntimeState, config: CompositionEffect, presets: Preset[]): void {
    const definition = state.registry.require(config.definition);
    if ("members" in definition || definition.role !== "effect") {
      throw new Error(`Definition "${config.definition}" is not an effect`);
    }
    const params = resolveParams({
      schema: definition.schema as Schema,
      preset: findPreset(definition, config.preset, presets)?.params,
      element: config.params,
    });
    const instance = definition.create(state.ctx, params);
    if (instance.passes.length === 0) {
      instance.dispose();
      throw new Error(`Effect "${config.id}" must provide at least one pass`);
    }
    if (definition.deterministic !== false && instance.passes.some((pass) => pass.feedback)) {
      instance.dispose();
      throw new Error(`Effect "${config.id}" uses feedback and must declare deterministic: false`);
    }
    state.effects.push({ id: config.id, definition, params, instance, mix: config.mix ?? 1 });

}
