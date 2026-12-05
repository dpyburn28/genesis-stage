import type { SimulationInstance } from "@gen-stage/contract";
import type { ScoreEvaluator } from "./score";
import type { CompositionRuntimeState, RuntimeCheckpoint } from "./internals";

export function captureCheckpoint(state: CompositionRuntimeState, maxBytes: number): RuntimeCheckpoint | undefined {
    if (!state.scoreState) return undefined;
    if (state.rigs.some((rig) => rig.definition.checkpointStateless === false)) return undefined;
    if (state.effects.some((effect) => effect.definition.deterministic === false)) return undefined;
    const simulations: RuntimeCheckpoint["simulations"] = [];
    let bytes = 0;
    for (const element of state.loaded.values()) {
      if (element.layers.some((layer) => layer.definition.checkpointStateless === false)) return undefined;
      for (const [member, entry] of element.members.entries()) {
        if (entry.kind === "simulation") {
          const instance = entry.instance as SimulationInstance<Record<string, unknown>>;
          const state = instance.checkpoint();
          if (!(state instanceof Uint8Array)) throw new Error(`Simulation "${element.id}" returned an invalid checkpoint`);
          bytes += state.byteLength;
          if (bytes > maxBytes) return undefined;
          simulations.push({ id: element.id, member, state: state.slice() });
        } else if (entry.definition.checkpointStateless !== true) return undefined;
      }
    }
    if (!simulations.length) return undefined;
    return { time: state.clock.t, dt: state.clock.dt, simulations, bytes };

}

export function restoreCheckpoint(state: CompositionRuntimeState, evaluator: ScoreEvaluator, checkpoint: RuntimeCheckpoint): string[] {
    state.dispose();
    state.resetRigTarget();
    state.clock.set(checkpoint.time, checkpoint.dt);
    state.ctx.time.t = checkpoint.time;
    state.ctx.time.dt = checkpoint.dt;
    const warnings = state.applyScore(evaluator, checkpoint.time);
    const snapshots = new Map(checkpoint.simulations.map((item) => [`${item.id}:${item.member}`, item.state]));
    let restored = 0;
    for (const element of state.loaded.values()) {
      if (element.layers.some((layer) => layer.definition.checkpointStateless === false)) {
        throw new Error("Checkpoint no longer matches the composition");
      }
      for (const [index, entry] of element.members.entries()) {
        if (entry.kind === "simulation") {
          const state = snapshots.get(`${element.id}:${index}`);
          if (!state) throw new Error(`Missing checkpoint for simulation "${element.id}"`);
          (entry.instance as SimulationInstance<Record<string, unknown>>).restore(state.slice());
          restored += 1;
        } else {
          if (entry.definition.checkpointStateless !== true) throw new Error("Checkpoint no longer matches the composition");
          entry.instance.update?.(checkpoint.dt, state.ctx);
        }
      }
    }
    if (
      restored !== checkpoint.simulations.length
      || state.rigs.some((rig) => rig.definition.checkpointStateless === false)
      || state.effects.some((effect) => effect.definition.deterministic === false)
    ) {
      throw new Error("Checkpoint no longer matches the composition");
    }
    state.updateRig();
    return warnings;

}
