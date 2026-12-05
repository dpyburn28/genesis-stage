import * as THREE from "three";
import {
  resolveParams,
  type ModulatorBinding,
  type ParamDescriptor,
  type Schema,
} from "@gen-stage/contract";
import { STAGE_CAMERA_TARGETS } from "./score";
import type { AutomatableDescriptor, CompositionRuntimeState, LoadedBinding } from "./internals";

export function createLiveBinding(state: CompositionRuntimeState, binding: ModulatorBinding): void {
    const modDef = state.registry.require(binding.modulator.definition);
    if ("members" in modDef || modDef.role !== "modulator") {
      throw new Error(`Definition "${binding.modulator.definition}" is not a modulator`);
    }
    const modParams = resolveParams({
      schema: modDef.schema as Schema,
      element: binding.modulator.params,
    });

    let entryId = "";
    let parameter = "";
    let kind: LoadedBinding["kind"] | undefined;
    let descriptor: AutomatableDescriptor | undefined;
    const isModTarget = (desc: ParamDescriptor | undefined): desc is AutomatableDescriptor =>
      Boolean(desc && (desc.type === "number" || desc.type === "integer" || desc.type === "seed" || desc.type === "vector"));

    if (binding.target.startsWith("stageCamera.")) {
      const desc = STAGE_CAMERA_TARGETS[binding.target];
      if (!desc) throw new Error(`Unknown modulation target: ${binding.target}`);
      entryId = "__stageCamera__";
      parameter = binding.target.slice("stageCamera.".length);
      kind = "stageCamera";
      descriptor = desc;
    } else {
      const sep = binding.target.lastIndexOf(".");
      if (sep <= 0) throw new Error(`Unknown modulation target: ${binding.target}`);
      entryId = binding.target.slice(0, sep);
      parameter = binding.target.slice(sep + 1);
      const element = state.loaded.get(entryId);
      if (element) {
        const desc = (element.definition.schema as Schema)[parameter];
        if (isModTarget(desc)) {
          kind = "element";
          descriptor = desc;
        }
      }
      if (!kind) {
        for (const el of state.loaded.values()) {
          const layer = el.layers.find((l) => l.id === entryId);
          if (layer) {
            const desc = (layer.definition.schema as Schema)[parameter];
            if (isModTarget(desc)) {
              kind = "layer";
              descriptor = desc;
            }
            break;
          }
        }
      }
      if (!kind) {
        const effect = state.effects.find((e) => e.id === entryId);
        if (effect) {
          const desc = (effect.definition.schema as Schema)[parameter];
          if (isModTarget(desc)) {
            kind = "effect";
            descriptor = desc;
          }
        }
      }
      if (!kind) {
        const rig = state.rigs.find((r) => r.id === entryId);
        if (rig) {
          const desc = (rig.definition.schema as Schema)[parameter];
          if (isModTarget(desc)) {
            kind = "rig";
            descriptor = desc;
          }
        }
      }
    }

    if (!kind || !descriptor) {
      throw new Error(`Unknown or non-numeric modulation target: ${binding.target}`);
    }
    const instance = modDef.create(state.ctx, modParams);
    state.bindings.push({
      target: binding.target,
      entryId,
      parameter,
      kind,
      descriptor,
      instance,
      range: binding.range ? [...binding.range] as [number, number] : undefined,
    });

}

export function applyLiveBindings(state: CompositionRuntimeState): void {
    for (const binding of state.bindings) {
      const raw = binding.instance.value(state.clock.t);
      let value: number | number[];
      if (binding.descriptor.type === "vector") {
        const size = binding.descriptor.size;
        const parts = typeof raw === "number" ? Array.from({ length: size }, () => raw) : raw;
        if (!Array.isArray(parts) || parts.length !== size || !parts.every((v) => typeof v === "number" && Number.isFinite(v))) {
          continue;
        }
        value = binding.range
          ? parts.map((v) => binding.range![0] + (binding.range![1] - binding.range![0]) * v)
          : parts;
      } else {
        if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
        let scalar = binding.range
          ? binding.range[0] + (binding.range[1] - binding.range[0]) * raw
          : raw;
        if ("min" in binding.descriptor && binding.descriptor.min !== undefined) {
          scalar = Math.max(binding.descriptor.min, scalar);
        }
        if ("max" in binding.descriptor && binding.descriptor.max !== undefined) {
          scalar = Math.min(binding.descriptor.max, scalar);
        }
        if (binding.descriptor.type === "integer" || binding.descriptor.type === "seed") {
          scalar = Math.round(scalar);
        }
        value = scalar;
      }

      if (binding.kind === "element") {
        const element = state.loaded.get(binding.entryId);
        if (!element) continue;
        element.params[binding.parameter] = value;
        if (binding.descriptor.effect === "uniform") {
          for (const member of element.members) member.instance.setParams({ [binding.parameter]: value });
        }
      } else if (binding.kind === "layer") {
        for (const element of state.loaded.values()) {
          const layer = element.layers.find((l) => l.id === binding.entryId);
          if (!layer) continue;
          layer.params[binding.parameter] = value;
          if (binding.descriptor.effect === "uniform") {
            layer.instance.setParams({ [binding.parameter]: value });
          }
          break;
        }
      } else if (binding.kind === "effect") {
        const effect = state.effects.find((e) => e.id === binding.entryId);
        if (!effect) continue;
        effect.params[binding.parameter] = value;
        if (binding.descriptor.effect === "uniform") {
          effect.instance.setParams({ [binding.parameter]: value });
        }
      } else if (binding.kind === "rig") {
        const rig = state.rigs.find((r) => r.id === binding.entryId);
        if (!rig || state.rigPaused) continue;
        rig.params[binding.parameter] = value;
        rig.instance.setParams?.({ [binding.parameter]: value });
      } else if (binding.kind === "stageCamera" && typeof value === "number") {
        if (state.camera instanceof THREE.PerspectiveCamera) {
          if (binding.parameter === "fov" && value > 0 && value < 180) {
            state.camera.fov = value;
            state.camera.updateProjectionMatrix();
          } else if (binding.parameter === "near" && value > 0 && value < state.camera.far) {
            state.camera.near = value;
            state.camera.updateProjectionMatrix();
          } else if (binding.parameter === "far" && value > state.camera.near) {
            state.camera.far = value;
            state.camera.updateProjectionMatrix();
          } else if (binding.parameter === "zoom" && value > 0) {
            state.camera.zoom = value;
            state.camera.updateProjectionMatrix();
          }
        }
        if (!state.rigPaused && !state.rigs.length) {
          if (binding.parameter === "position.x") state.camera.position.x = value;
          else if (binding.parameter === "position.y") state.camera.position.y = value;
          else if (binding.parameter === "position.z") state.camera.position.z = value;
        }
      }
    }

}
