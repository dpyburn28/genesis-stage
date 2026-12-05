import * as THREE from "three";
import {
  resolveParams,
  resolveSeed,
  type CompositionFile,
  type Schema,
  type SimulationInstance,
} from "@gen-stage/contract";
import type { ScoreEvaluator } from "./score";
import { findPreset } from "./presets";
import type { CompositionRuntimeState } from "./internals";

export function applyScore(state: CompositionRuntimeState, evaluator: ScoreEvaluator, t: number): string[] {
    evaluator.assertCompatible(state.registry, state.ctx);
    const { composition, warnings } = evaluator.evaluate(t);
    const presets = evaluator.presets;
    const previous = state.scoreState;
    const structural = (value: CompositionFile) => {
      const copy = structuredClone(value);
      delete copy.camera;
      for (const element of copy.elements) {
        delete element.params;
        for (const layer of element.layers ?? []) delete layer.params;
      }
      for (const effect of copy.effects ?? []) delete effect.params;
      for (const rig of copy.rigs ?? []) delete rig.params;
      return JSON.stringify(copy);
    };
    const configs = (value: CompositionFile) => [
      ...value.elements.flatMap((element) => [element, ...(element.layers ?? [])]),
      ...(value.effects ?? []),
      ...(value.rigs ?? []),
    ];
    const presetKey = JSON.stringify(presets);
    let reload = !previous || previous.evaluator !== evaluator || previous.presets !== presetKey
      || structural(previous.composition) !== structural(composition);
    const changes = new Map<string, Record<string, unknown>>();
    if (!reload && previous) {
      const oldEntries = new Map(configs(previous.composition).map((entry) => [entry.id, entry]));
      for (const entry of configs(composition)) {
        const old = oldEntries.get(entry.id);
        if (!old) { reload = true; break; }
        const before = old.params ?? {};
        const after = entry.params ?? {};
        if (Object.keys(before).some((key) => !(key in after))) { reload = true; break; }
        const changed: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(after)) {
          if (JSON.stringify(value) !== JSON.stringify(before[key])) changed[key] = value;
        }
        if (Object.keys(changed).length) changes.set(entry.id, changed);
      }
      for (const effect of composition.effects ?? []) {
        const changed = changes.get(effect.id);
        if (!changed || effect.enabled === false) continue;
        const definition = state.registry.require(effect.definition);
        if (Object.keys(changed).some((key) => {
          const descriptor = (definition.schema as Schema)[key];
          return !descriptor || !("effect" in descriptor) || descriptor.effect !== "uniform";
        })) reload = true;
      }
    }
    state.scoreState = undefined;
    if (reload) {
      const preserved: Array<{ id: string; member: number; definition: string; state: Uint8Array }> = [];
      if (previous?.evaluator === evaluator) {
        for (const config of composition.elements) {
          const element = state.loaded.get(config.id);
          if (!element || element.definition.id !== config.definition) continue;
          const params = resolveParams({
            schema: element.definition.schema as Schema,
            preset: findPreset(element.definition, config.preset, presets)?.params,
            element: config.params,
          });
          const seed = resolveSeed(composition.seed, typeof params.seed === "number" ? params.seed : 1);
          const compatible = seed === element.resolvedSeed
            && Object.entries(element.definition.schema as Schema).every(([key, descriptor]) =>
              descriptor.type !== "group" && descriptor.effect === "uniform"
              || JSON.stringify(params[key]) === JSON.stringify(element.params[key]));
          if (!compatible) continue;
          for (const [member, entry] of element.members.entries()) {
            if (entry.kind === "simulation") {
              const instance = entry.instance as SimulationInstance<Record<string, unknown>>;
              preserved.push({ id: element.id, member, definition: entry.definition.id, state: instance.checkpoint().slice() });
            }
          }
        }
      }
      state.load(composition, presets, "scored");
      for (const saved of preserved) {
        const entry = state.loaded.get(saved.id)?.members[saved.member];
        if (!entry || entry.kind !== "simulation" || entry.definition.id !== saved.definition) {
          throw new Error(`Could not restore simulation "${saved.id}" after score change`);
        }
        (entry.instance as SimulationInstance<Record<string, unknown>>).restore(saved.state);
      }
    } else {
      for (const elementConfig of composition.elements) {
        const element = state.loaded.get(elementConfig.id);
        if (!element) throw new Error(`No loaded element: ${elementConfig.id}`);
        const elementChanges = changes.get(element.id);
        let rebuild = false;
        if (elementChanges) {
          Object.assign(element.params, elementChanges);
          rebuild = Object.keys(elementChanges).some((key) => {
            const descriptor = (element.definition.schema as Schema)[key];
            return !descriptor || !("effect" in descriptor) || descriptor.effect !== "uniform";
          });
          if ("seed" in elementChanges) {
            const seed = element.params.seed;
            element.resolvedSeed = resolveSeed(composition.seed, typeof seed === "number" ? seed : 1);
          }
        }
        for (const layer of element.layers) {
          const changed = changes.get(layer.id);
          if (!changed) continue;
          Object.assign(layer.params, changed);
          layer.config.params = { ...layer.config.params, ...changed };
          if (Object.keys(changed).some((key) => {
            const descriptor = layer.definition.schema[key];
            return !descriptor || !("effect" in descriptor) || descriptor.effect !== "uniform";
          })) rebuild = true;
        }
        if (rebuild) {
          state.rebuildElement(element);
        } else {
          if (elementChanges) for (const member of element.members) member.instance.setParams(elementChanges);
          for (const layer of element.layers) {
            const changed = changes.get(layer.id);
            if (changed) layer.instance.setParams(changed);
          }
        }
      }
      for (const effect of state.effects) {
        const changed = changes.get(effect.id);
        if (changed) {
          effect.instance.setParams(changed);
          Object.assign(effect.params, changed);
        }
      }
      for (const rig of state.rigs) {
        const changed = changes.get(rig.id);
        if (changed) state.setRigParams(rig.id, changed);
      }
    }
    applyScoreCamera(state, composition);
    state.scoreState = { evaluator, composition: structuredClone(composition), presets: presetKey };
    return warnings;

}

export function applyScoreCamera(state: CompositionRuntimeState, composition: CompositionFile): void {
    const camConfig = composition.camera;
    state.lastScoreCameraTarget = undefined;
    if (!camConfig) return;
    if (state.camera instanceof THREE.PerspectiveCamera) {
      let projectionChanged = false;
      if (camConfig.fov !== undefined) { state.camera.fov = camConfig.fov; projectionChanged = true; }
      if (camConfig.near !== undefined) { state.camera.near = camConfig.near; projectionChanged = true; }
      if (camConfig.far !== undefined) { state.camera.far = camConfig.far; projectionChanged = true; }
      if (camConfig.zoom !== undefined) { state.camera.zoom = camConfig.zoom; projectionChanged = true; }
      if (projectionChanged) state.camera.updateProjectionMatrix();
    }
    if (!state.rigPaused && !state.rigs.length) {
      if (camConfig.position) {
        state.camera.position.set(camConfig.position[0], camConfig.position[1], camConfig.position[2]);
      }
      if (camConfig.lookAt?.mode !== "none" && camConfig.lookAt?.point) {
        const point = camConfig.lookAt.point;
        state.camera.lookAt(point[0], point[1], point[2]);
        state.lastScoreCameraTarget = [point[0], point[1], point[2]];
      }
    }

}
