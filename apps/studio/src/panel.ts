import {
  compactElementTransform,
  resolveElementTransform,
  resolveParams,
} from "@gen-stage/contract";
import type {
  CompositionEffect,
  CompositionElement,
  CompositionLayer,
  RegisteredDefinition,
  Schema,
} from "@gen-stage/contract";
import {
  renderBindingsControls,
  renderPanel,
  renderStageControls,
} from "@gen-stage/panel";
import type { BindingTargetOption, ModulatorOption } from "@gen-stage/panel";
import { Color } from "three";
import { scoreEntries, scoreTargets } from "./score-editor";
import { projectId, type StudioContext, type StudioSelection } from "./studio-context";

type CompositionRig = { id: string; definition: string; preset?: string; params?: Record<string, unknown> };

export interface PanelController {
  rebuild(): void;
  applyFilter(): void;
  syncStagePanel(): void;
  renderSelection(): void;
}

export function createPanelController(ctx: StudioContext): PanelController {
  const { elements, stage, runtime, registry, state } = ctx;

  function status(message: string): void {
    elements.projectStatus.textContent = message;
  }

  function applyFilter(): void {
    const query = elements.panelFilterInput.value.trim().toLowerCase();
    for (const panel of elements.sceneControls.querySelectorAll<HTMLElement>(".control-panel")) {
      if (panel.classList.contains("control-panel-layer")) continue;
      if (!query) {
        panel.hidden = false;
        continue;
      }
      const id = panel.dataset.elementId ?? panel.dataset.effectId ?? panel.dataset.rigId ?? "";
      const heading = panel.querySelector("h3")?.textContent ?? "";
      panel.hidden = !id.toLowerCase().includes(query) && !heading.toLowerCase().includes(query);
    }
  }

  const stagePanelController = renderStageControls(elements.stagePanel, {
    initial: {
      background: "#111827",
      size: [1920, 1080],
      fps: 60,
      seed: 1,
    },
    onRandomizeSeed() {
      if (!state.baseComposition || state.activeVariation || state.scorePlayer || state.scoreBusy) return;
      const array = new Uint32Array(1);
      crypto.getRandomValues(array);
      const seed = Math.max(1, array[0] % 100000);
      const draft = structuredClone(state.baseComposition);
      draft.seed = seed;
      if (ctx.project.applyBaseComposition(draft, state.compositionPath, false)) {
        ctx.history.commit("randomize seed");
        if (state.projectOpen) ctx.project.scheduleCompositionSave();
        else status(`Updated composition seed to ${seed}`);
      }
    },
    onChange(changed) {
      if (!state.baseComposition || state.activeVariation || state.scorePlayer || state.scoreBusy) return;
      if (changed.background !== undefined) {
        state.baseComposition.stage.background = changed.background;
        state.composition.stage.background = changed.background;
        stage.scene.background = new Color(changed.background);
        ctx.history.commit("stage background", "stage-bg");
        ctx.project.scheduleCompositionSave();
      }
      if (changed.size !== undefined) {
        state.baseComposition.stage.size = [...changed.size];
        state.composition.stage.size = [...changed.size];
        stage.setSize(changed.size[0], changed.size[1]);
        ctx.viewport.updateSafeFrameOverlay();
        ctx.history.commit("stage resolution", "stage-size");
        ctx.project.scheduleCompositionSave();
      }
      if (changed.fps !== undefined) {
        state.baseComposition.stage.fps = changed.fps;
        state.composition.stage.fps = changed.fps;
        ctx.history.commit("stage FPS", "stage-fps");
        ctx.project.scheduleCompositionSave();
      }
      if (changed.seed !== undefined) {
        const draft = structuredClone(state.baseComposition);
        draft.seed = changed.seed;
        if (ctx.project.applyBaseComposition(draft, state.compositionPath, false)) {
          ctx.history.commit("composition seed", "stage-seed");
          if (state.projectOpen) ctx.project.scheduleCompositionSave();
        }
      }
    },
  });

  function syncStagePanel(): void {
    if (!state.baseComposition) return;
    stagePanelController.sync(
      {
        background: state.baseComposition.stage.background,
        size: [...state.baseComposition.stage.size] as [number, number],
        fps: state.baseComposition.stage.fps,
        seed: state.baseComposition.seed,
      },
      Boolean(state.activeVariation || state.scorePlayer || state.scoreBusy),
    );
  }

  function resolveDefinitionParams(
    definition: RegisteredDefinition,
    presetId: string | undefined,
    elementParams: Record<string, unknown> | undefined,
  ): Record<string, unknown> {
    const preset = state.projectPresets.find((candidate) =>
      candidate.target.definition === definition.id && candidate.id === presetId,
    ) ?? definition.presets?.find((candidate) => candidate.id === presetId);
    return resolveParams({
      schema: definition.schema as Schema,
      preset: preset?.params,
      element: elementParams,
    });
  }

  function hasRenderableRoot(definition: RegisteredDefinition): boolean {
    if ("members" in definition) {
      return definition.members.some((member) => member.role === "generator" || member.role === "simulation");
    }
    return definition.role === "generator" || definition.role === "simulation";
  }

  function makeButton(label: string, action: () => void, title?: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (title) button.title = title;
    button.addEventListener("click", action);
    return button;
  }

  function renderEnabledToggle(section: HTMLElement, targetId: string, enabled: boolean): void {
    if (!state.activeVariation) return;
    const label = document.createElement("label");
    label.className = "variation-enabled";
    label.textContent = "Enabled";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = enabled;
    input.addEventListener("change", () => {
      if (!state.activeVariation) return;
      const next = structuredClone(state.activeVariation);
      const key = `${targetId}.enabled`;
      if (input.checked) {
        const baseEffect = state.baseComposition.effects?.find((effect) => effect.id === targetId);
        if (baseEffect?.enabled === false) next.overrides[key] = true;
        else delete next.overrides[key];
      } else {
        next.overrides[key] = false;
      }
      if (ctx.project.applyActiveVariation(next, state.variationPath)) ctx.project.scheduleVariationSave();
    });
    label.append(input);
    section.append(label);
  }

  function updateVariationOverrides(targetId: string, values: Record<string, unknown>): void {
    if (!state.activeVariation) return;
    for (const [key, value] of Object.entries(values)) {
      state.activeVariation.overrides[`${targetId}.${key}`] = value;
    }
    ctx.project.scheduleVariationSave();
  }

  function renderEffectActions(panel: HTMLElement, effectId: string, enabled: boolean): void {
    if (state.activeVariation) {
      renderEnabledToggle(panel, effectId, enabled);
      return;
    }
    const index = (state.baseComposition.effects ?? []).findIndex((effect) => effect.id === effectId);
    const effect = state.baseComposition.effects?.[index];
    if (!effect) return;
    const label = document.createElement("label");
    label.className = "variation-enabled";
    label.textContent = "Enabled";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = enabled;
    input.addEventListener("change", () => ctx.project.editBaseComposition((draft) => {
      const target = draft.effects?.find((candidate) => candidate.id === effectId);
      if (target) target.enabled = input.checked;
    }));
    label.append(input);
    const mixLabel = document.createElement("label");
    mixLabel.textContent = "Mix";
    const mix = document.createElement("input");
    mix.type = "range";
    mix.min = "0";
    mix.max = "1";
    mix.step = "0.01";
    mix.value = String(effect.mix ?? 1);
    mix.setAttribute("aria-label", `${effectId} mix`);
    mix.addEventListener("change", () => ctx.project.editBaseComposition((draft) => {
      const target = draft.effects?.find((candidate) => candidate.id === effectId);
      if (target) target.mix = Number(mix.value);
    }));
    mixLabel.append(mix);
    const actions = document.createElement("div");
    actions.className = "element-actions";
    const up = makeButton("↑", () => ctx.project.editBaseComposition((draft) => {
      const effects = draft.effects ?? [];
      const currentIndex = effects.findIndex((candidate) => candidate.id === effectId);
      if (currentIndex <= 0) return;
      const [current] = effects.splice(currentIndex, 1);
      effects.splice(currentIndex - 1, 0, current);
    }), "Move effect up");
    const down = makeButton("↓", () => ctx.project.editBaseComposition((draft) => {
      const effects = draft.effects ?? [];
      const currentIndex = effects.findIndex((candidate) => candidate.id === effectId);
      if (currentIndex < 0 || currentIndex >= effects.length - 1) return;
      const [current] = effects.splice(currentIndex, 1);
      effects.splice(currentIndex + 1, 0, current);
    }), "Move effect down");
    up.disabled = index <= 0;
    down.disabled = index >= (state.baseComposition.effects?.length ?? 0) - 1;
    actions.append(up, down, makeButton("Remove", () => ctx.project.editBaseComposition((draft) => {
      draft.effects = (draft.effects ?? []).filter((candidate) => candidate.id !== effectId);
    })));
    panel.append(label, mixLabel, actions);
  }

  const inspectorTabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-inspector-tab]"));
  const inspectorViews = Array.from(document.querySelectorAll<HTMLElement>("[data-inspector-view]"));

  function selectInspectorTab(name: string): void {
    for (const tab of inspectorTabs) tab.setAttribute("aria-selected", String(tab.dataset.inspectorTab === name));
    for (const view of inspectorViews) view.hidden = view.dataset.inspectorView !== name;
  }

  for (const tab of inspectorTabs) {
    tab.addEventListener("click", () => {
      const name = tab.dataset.inspectorTab;
      if (name) selectInspectorTab(name);
    });
  }

  function renderElementPanel(baseElement: CompositionElement, target: HTMLElement): void {
    const element = state.composition.elements.find((candidate) => candidate.id === baseElement.id);
    const enabled = Boolean(element);
    const definition = registry.get(baseElement.definition);
    const elementPanel = document.createElement("section");
    elementPanel.className = "control-panel";
    elementPanel.dataset.elementId = baseElement.id;
    target.append(elementPanel);

    if (!enabled) {
      const heading = document.createElement("h3");
      heading.textContent = `${baseElement.id} · disabled`;
      elementPanel.append(heading);
      renderEnabledToggle(elementPanel, baseElement.id, false);
      return;
    }
    if (!definition || !element) {
      const missing = document.createElement("h3");
      missing.textContent = `${baseElement.id}: missing definition ${baseElement.definition}`;
      elementPanel.append(missing);
      renderEnabledToggle(elementPanel, baseElement.id, true);
      return;
    }

    const params = resolveDefinitionParams(definition, element.preset, element.params);
    const resolvedTransform = resolveElementTransform(element.transform);
    const scaleLocked = state.elementScaleLocks.get(element.id)
      ?? (resolvedTransform.scale[0] === resolvedTransform.scale[1]
        && resolvedTransform.scale[1] === resolvedTransform.scale[2]);
    const isRenderable = hasRenderableRoot(definition);
    const isVisible = state.elementVisibility.get(element.id) ?? true;
    const container = isRenderable ? runtime.getElementContainer(element.id) : undefined;
    if (container) container.visible = isVisible;

    renderPanel(elementPanel, {
      id: element.id,
      title: `${element.id} · ${definition.title}`,
      schema: definition.schema as Schema,
      params,
      collapsed: state.panelCollapsed.get(element.id) ?? false,
      onToggleCollapse: (collapsed) => { state.panelCollapsed.set(element.id, collapsed); },
      visible: isRenderable ? isVisible : undefined,
      onToggleVisible: isRenderable ? (visible) => {
        state.elementVisibility.set(element.id, visible);
        const target = runtime.getElementContainer(element.id);
        if (target) target.visible = visible;
      } : undefined,
      onSelect: isRenderable ? () => ctx.selection.select(element.id) : undefined,
      generic: isRenderable ? {
        transform: {
          value: resolvedTransform,
          disabled: Boolean(state.activeVariation),
          scaleLocked,
          onScaleLockChange: (locked) => {
            state.elementScaleLocks.set(element.id, locked);
          },
          onReady: (sync) => {
            state.elementTransformSyncs.set(element.id, sync);
          },
          onChange: (transform) => {
            if (state.activeVariation) {
              status("Switch to the base composition to edit element transforms");
              return;
            }
            runtime.setElementTransform(element.id, transform);
            if (state.selectedElementId === element.id) {
              ctx.selection.refreshBox();
            }
            const compact = compactElementTransform(transform);
            if (compact) element.transform = compact;
            else delete element.transform;
            const baseTarget = state.baseComposition.elements.find((candidate) => candidate.id === element.id);
            if (baseTarget) {
              if (compact) baseTarget.transform = structuredClone(compact);
              else delete baseTarget.transform;
            }
            ctx.history.commit(`transform ${element.id}`, `transform:${element.id}`);
            ctx.project.scheduleCompositionSave();
          },
        },
      } : undefined,
      presets: [
        ...(definition.presets ?? []).filter((preset) =>
          !state.projectPresets.some((saved) => saved.target.definition === definition.id && saved.id === preset.id)),
        ...state.projectPresets.filter((preset) => preset.target.definition === definition.id),
      ].map((preset) => ({
        id: preset.id,
        title: preset.title,
        params: preset.params as Record<string, unknown>,
      })),
      onSavePreset: state.projectOpen ? () => void ctx.project.saveEntryPreset(`presets/generators/${projectId(definition.id)}`, definition, params, element.id) : undefined,
      onChange: (changed) => {
        element.params = { ...element.params, ...changed };
        runtime.setElementParams(element.id, changed);
        if (state.activeVariation) {
          updateVariationOverrides(element.id, changed);
        } else {
          const baseTarget = state.baseComposition.elements.find((candidate) => candidate.id === element.id);
          if (baseTarget) baseTarget.params = { ...baseTarget.params, ...changed };
          ctx.history.commit(`edit ${element.id}`, `param:${element.id}`);
          ctx.project.scheduleCompositionSave();
        }
      },
      onPreset: (preset) => {
        if (state.activeVariation) {
          const next = structuredClone(state.activeVariation);
          next.overrides[`${element.id}.preset`] = preset.id;
          for (const [key, value] of Object.entries(preset.params)) {
            next.overrides[`${element.id}.${key}`] = value;
          }
          if (ctx.project.applyActiveVariation(next, state.variationPath)) ctx.project.scheduleVariationSave();
        } else {
          element.preset = preset.id;
          element.params = { ...element.params, ...preset.params };
          const baseTarget = state.baseComposition.elements.find((candidate) => candidate.id === element.id);
          if (baseTarget) {
            baseTarget.preset = preset.id;
            baseTarget.params = { ...baseTarget.params, ...preset.params };
          }
          runtime.setElementParams(element.id, preset.params);
          ctx.history.commit(`preset ${element.id}`);
          ctx.project.scheduleCompositionSave();
          rebuild();
        }
      },
    });

    const elementActions = document.createElement("div");
    elementActions.className = "element-actions";
    renderEnabledToggle(elementActions, element.id, true);
    if (!state.activeVariation) {
      const index = state.baseComposition.elements.findIndex((candidate) => candidate.id === element.id);
      elementActions.append(
        makeButton("↑", () => ctx.project.editBaseComposition((draft) => {
          const currentIndex = draft.elements.findIndex((candidate) => candidate.id === element.id);
          if (currentIndex <= 0) return;
          const [current] = draft.elements.splice(currentIndex, 1);
          draft.elements.splice(currentIndex - 1, 0, current);
        }), "Move element up"),
        makeButton("↓", () => ctx.project.editBaseComposition((draft) => {
          const currentIndex = draft.elements.findIndex((candidate) => candidate.id === element.id);
          if (currentIndex < 0 || currentIndex >= draft.elements.length - 1) return;
          const [current] = draft.elements.splice(currentIndex, 1);
          draft.elements.splice(currentIndex + 1, 0, current);
        }), "Move element down"),
        makeButton("Remove", () => ctx.project.editBaseComposition((draft) => {
          draft.elements = draft.elements.filter((candidate) => candidate.id !== element.id);
        })),
      );
      const actionButtons = elementActions.querySelectorAll<HTMLButtonElement>("button");
      if (actionButtons[0]) actionButtons[0].disabled = index <= 0;
      if (actionButtons[1]) actionButtons[1].disabled = index >= state.baseComposition.elements.length - 1;
    }
    elementPanel.append(elementActions);
    if (hasRenderableRoot(definition)) {
      const heading = elementPanel.querySelector("h3");
      if (heading) {
        heading.style.cursor = "pointer";
        heading.title = "Click to select in viewport";
        heading.addEventListener("click", () => ctx.selection.select(element.id));
      }
    }

    for (const baseLayer of baseElement.layers ?? []) {
      renderLayerPanel(baseElement, baseLayer, elementPanel);
    }
    if (!state.activeVariation && isRenderable) {
      const layerAddRow = document.createElement("div");
      layerAddRow.className = "layer-add-row";
      const layerSelect = document.createElement("select");
      layerSelect.setAttribute("aria-label", `Add shading layer to ${element.id}`);
      const layerDefs = registry.list().filter(
        (def): def is Exclude<RegisteredDefinition, { members: unknown }> & { role: "shadingLayer" } =>
          !("members" in def) && def.role === "shadingLayer",
      );
      for (const layerDef of layerDefs) {
        layerSelect.append(new Option(`${layerDef.id} · ${layerDef.title}`, layerDef.id));
      }
      const addLayerBtn = makeButton("Add layer", () => {
        const defId = layerSelect.value;
        if (!defId) return;
        ctx.project.editBaseComposition((draft) => {
          const target = draft.elements.find((candidate) => candidate.id === element.id);
          if (!target) return;
          target.layers ??= [];
          target.layers.push({ id: ctx.project.createElementId(defId), definition: defId });
        });
      });
      layerAddRow.append(layerSelect, addLayerBtn);
      elementPanel.append(layerAddRow);
    }
  }

  function renderLayerPanel(baseElement: CompositionElement, baseLayer: CompositionLayer, target: HTMLElement): void {
    const element = state.composition.elements.find((candidate) => candidate.id === baseElement.id);
    const layer = element?.layers?.find((candidate) => candidate.id === baseLayer.id);
    if (!element || !layer) {
      const disabledLayer = document.createElement("section");
      disabledLayer.className = "control-panel control-panel-layer";
      disabledLayer.dataset.layerId = baseLayer.id;
      const heading = document.createElement("h3");
      heading.textContent = `${baseLayer.id} · disabled`;
      disabledLayer.append(heading);
      renderEnabledToggle(disabledLayer, baseLayer.id, false);
      target.append(disabledLayer);
      return;
    }

    const layerDefinition = registry.get(layer.definition);
    if (!layerDefinition || "members" in layerDefinition || layerDefinition.role !== "shadingLayer") return;
    const layerPanel = document.createElement("section");
    layerPanel.className = "control-panel control-panel-layer";
    layerPanel.dataset.layerId = layer.id;
    target.append(layerPanel);

    const layerPreset = layerDefinition.presets?.find((candidate) => candidate.id === layer.preset);
    const layerParams = resolveParams({
      schema: layerDefinition.schema as Schema,
      preset: layerPreset?.params,
      element: layer.params,
    });
    renderPanel(layerPanel, {
      id: layer.id,
      title: `${layer.id} · ${layerDefinition.title}`,
      schema: layerDefinition.schema as Schema,
      params: layerParams,
      presets: [
        ...(layerDefinition.presets ?? []).filter((preset) =>
          !state.projectPresets.some((saved) => saved.target.definition === layerDefinition.id && saved.id === preset.id)),
        ...state.projectPresets.filter((preset) => preset.target.definition === layerDefinition.id),
      ].map((preset) => ({
        id: preset.id,
        title: preset.title,
        params: preset.params as Record<string, unknown>,
      })),
      onSavePreset: state.projectOpen ? () => void ctx.project.saveEntryPreset("presets/layers", layerDefinition, layerParams, layer.id) : undefined,
      onChange: (changed) => {
        layer.params = { ...layer.params, ...changed };
        runtime.setLayerParams(layer.id, changed);
        if (state.activeVariation) {
          updateVariationOverrides(layer.id, changed);
          const baseLayerTarget = state.baseComposition.elements
            .flatMap((candidate) => candidate.layers ?? [])
            .find((candidate) => candidate.id === layer.id);
          if (baseLayerTarget) baseLayerTarget.params = { ...baseLayerTarget.params, ...changed };
          ctx.history.commit(`edit ${layer.id}`, `param:${layer.id}`);
          ctx.project.scheduleCompositionSave();
        }
      },
      onPreset: (preset) => {
        if (state.activeVariation) {
          const next = structuredClone(state.activeVariation);
          next.overrides[`${layer.id}.preset`] = preset.id;
          for (const [key, value] of Object.entries(preset.params)) {
            next.overrides[`${layer.id}.${key}`] = value;
          }
          if (ctx.project.applyActiveVariation(next, state.variationPath)) ctx.project.scheduleVariationSave();
        } else {
          layer.preset = preset.id;
          layer.params = { ...layer.params, ...preset.params };
          const baseLayerTarget = state.baseComposition.elements
            .flatMap((candidate) => candidate.layers ?? [])
            .find((candidate) => candidate.id === layer.id);
          if (baseLayerTarget) {
            baseLayerTarget.preset = preset.id;
            baseLayerTarget.params = { ...baseLayerTarget.params, ...preset.params };
          }
          runtime.setLayerParams(layer.id, preset.params);
          ctx.history.commit(`preset ${layer.id}`);
          ctx.project.scheduleCompositionSave();
          rebuild();
        }
      },
    });
    renderEnabledToggle(layerPanel, layer.id, true);
    if (!state.activeVariation) {
      const layerIndex = (baseElement.layers ?? []).findIndex((candidate) => candidate.id === layer.id);
      const layerActions = document.createElement("div");
      layerActions.className = "element-actions";
      const upBtn = makeButton("↑", () => ctx.project.editBaseComposition((draft) => {
        const layerTarget = draft.elements.find((candidate) => candidate.id === element.id);
        const layers = layerTarget?.layers ?? [];
        const idx = layers.findIndex((candidate) => candidate.id === layer.id);
        if (idx <= 0) return;
        const [moved] = layers.splice(idx, 1);
        layers.splice(idx - 1, 0, moved);
      }), "Move layer up");
      const downBtn = makeButton("↓", () => ctx.project.editBaseComposition((draft) => {
        const layerTarget = draft.elements.find((candidate) => candidate.id === element.id);
        const layers = layerTarget?.layers ?? [];
        const idx = layers.findIndex((candidate) => candidate.id === layer.id);
        if (idx < 0 || idx >= layers.length - 1) return;
        const [moved] = layers.splice(idx, 1);
        layers.splice(idx + 1, 0, moved);
      }), "Move layer down");
      upBtn.disabled = layerIndex <= 0;
      downBtn.disabled = layerIndex >= (baseElement.layers?.length ?? 0) - 1;
      layerActions.append(upBtn, downBtn, makeButton("Remove", () => ctx.project.editBaseComposition((draft) => {
        const layerTarget = draft.elements.find((candidate) => candidate.id === element.id);
        if (!layerTarget?.layers) return;
        layerTarget.layers = layerTarget.layers.filter((candidate) => candidate.id !== layer.id);
        if (layerTarget.layers.length === 0) delete layerTarget.layers;
      })));
      layerPanel.append(layerActions);
    }
  }

  function renderEffectPanel(baseEffect: CompositionEffect, target: HTMLElement): void {
    const effect = state.composition.effects?.find((candidate) => candidate.id === baseEffect.id);
    const enabled = Boolean(effect && effect.enabled !== false);
    const definition = registry.get(baseEffect.definition);
    const panel = document.createElement("section");
    panel.className = "control-panel";
    panel.dataset.effectId = baseEffect.id;
    target.append(panel);
    if (!enabled || !effect || !definition || "members" in definition || definition.role !== "effect") {
      const heading = document.createElement("h3");
      heading.textContent = `${baseEffect.id} · disabled`;
      panel.append(heading);
      renderEffectActions(panel, baseEffect.id, false);
      return;
    }
    const effectParams = resolveDefinitionParams(definition, effect.preset, effect.params);
    renderPanel(panel, {
      id: effect.id,
      title: `${effect.id} · ${definition.title}`,
      schema: definition.schema as Schema,
      params: effectParams,
      collapsed: state.panelCollapsed.get(effect.id) ?? false,
      onToggleCollapse: (collapsed) => { state.panelCollapsed.set(effect.id, collapsed); },
      presets: [
        ...(definition.presets ?? []).filter((preset) =>
          !state.projectPresets.some((saved) => saved.target.definition === definition.id && saved.id === preset.id)),
        ...state.projectPresets.filter((preset) => preset.target.definition === definition.id),
      ].map((preset) => ({
        id: preset.id,
        title: preset.title,
        params: preset.params as Record<string, unknown>,
      })),
      onSavePreset: state.projectOpen ? () => void ctx.project.saveEntryPreset("presets/effects", definition, effectParams, effect.id) : undefined,
      onPreset: (preset) => {
        if (state.activeVariation) {
          const next = structuredClone(state.activeVariation);
          next.overrides[`${effect.id}.preset`] = preset.id;
          for (const [key, value] of Object.entries(preset.params)) {
            next.overrides[`${effect.id}.${key}`] = value;
          }
          if (ctx.project.applyActiveVariation(next, state.variationPath)) ctx.project.scheduleVariationSave();
        } else {
          effect.preset = preset.id;
          effect.params = { ...effect.params, ...preset.params };
          baseEffect.preset = preset.id;
          baseEffect.params = { ...baseEffect.params, ...preset.params };
          try { runtime.setEffectParams(effect.id, preset.params); } catch { ctx.project.applyBaseComposition(state.baseComposition, state.compositionPath); }
          ctx.project.scheduleCompositionSave();
          rebuild();
        }
      },
      onChange: (changed) => {
        try {
          runtime.setEffectParams(effect.id, changed);
          effect.params = { ...effect.params, ...changed };
          if (state.activeVariation) updateVariationOverrides(effect.id, changed);
          else {
            baseEffect.params = { ...baseEffect.params, ...changed };
            ctx.project.scheduleCompositionSave();
          }
        } catch (error) {
          status(error instanceof Error ? error.message : "Could not update effect");
        }
      },
    });
    renderEffectActions(panel, effect.id, true);
  }

  function renderRigPanel(baseRig: CompositionRig, target: HTMLElement): void {
    const rig = state.composition.rigs?.find((candidate) => candidate.id === baseRig.id);
    const definition = registry.get(baseRig.definition);
    const panel = document.createElement("section");
    panel.className = "control-panel";
    panel.dataset.rigId = baseRig.id;
    target.append(panel);
    if (!rig || !definition || "members" in definition || definition.role !== "rig") {
      const heading = document.createElement("h3");
      heading.textContent = `${baseRig.id} · disabled`;
      panel.append(heading);
      renderEnabledToggle(panel, baseRig.id, false);
      return;
    }
    const rigParams = resolveDefinitionParams(definition, rig.preset, rig.params);
    renderPanel(panel, {
      id: rig.id,
      title: `${rig.id} · ${definition.title}`,
      schema: definition.schema as Schema,
      params: rigParams,
      collapsed: state.panelCollapsed.get(rig.id) ?? false,
      onToggleCollapse: (collapsed) => { state.panelCollapsed.set(rig.id, collapsed); },
      presets: [
        ...(definition.presets ?? []).filter((preset) =>
          !state.projectPresets.some((saved) => saved.target.definition === definition.id && saved.id === preset.id)),
        ...state.projectPresets.filter((preset) => preset.target.definition === definition.id),
      ].map((preset) => ({
        id: preset.id,
        title: preset.title,
        params: preset.params as Record<string, unknown>,
      })),
      onSavePreset: state.projectOpen ? () => void ctx.project.saveEntryPreset("presets/rigs", definition, rigParams, rig.id) : undefined,
      onPreset: (preset) => {
        if (state.activeVariation) {
          const next = structuredClone(state.activeVariation);
          next.overrides[`${rig.id}.preset`] = preset.id;
          for (const [key, value] of Object.entries(preset.params)) {
            next.overrides[`${rig.id}.${key}`] = value;
          }
          if (ctx.project.applyActiveVariation(next, state.variationPath)) ctx.project.scheduleVariationSave();
        } else {
          rig.preset = preset.id;
          rig.params = { ...rig.params, ...preset.params };
          baseRig.preset = preset.id;
          baseRig.params = { ...baseRig.params, ...preset.params };
          runtime.setRigParams(rig.id, preset.params);
          ctx.project.scheduleCompositionSave();
          rebuild();
        }
      },
      onChange: (changed) => {
        try {
          runtime.setRigParams(rig.id, changed);
          rig.params = { ...rig.params, ...changed };
          if (state.activeVariation) updateVariationOverrides(rig.id, changed);
          else {
            baseRig.params = { ...baseRig.params, ...changed };
            ctx.project.scheduleCompositionSave();
          }
        } catch (error) {
          status(error instanceof Error ? error.message : "Could not update rig");
        }
      },
    });
    renderEnabledToggle(panel, rig.id, true);
    if (!state.activeVariation) {
      panel.append(makeButton("Remove", () => ctx.project.editBaseComposition((draft) => {
        draft.rigs = (draft.rigs ?? []).filter((candidate) => candidate.id !== rig.id);
      })));
    }
  }

  function renderNothingSelected(): void {
    const hint = document.createElement("div");
    hint.className = "rp-empty-selection";
    const paragraph = document.createElement("p");
    paragraph.textContent = "Select an element, layer, effect, or rig in the scene hierarchy to edit its controls here.";
    hint.append(paragraph);
    elements.selectionControls.append(hint);
  }

  function renderLayerContext(baseElement: CompositionElement): void {
    const context = document.createElement("div");
    context.className = "rp-layer-context";
    const parent = document.createElement("span");
    const parentLabel = document.createElement("small");
    parentLabel.textContent = "PARENT ELEMENT";
    const parentName = document.createElement("strong");
    parentName.textContent = registry.get(baseElement.definition)?.title ?? baseElement.id;
    parent.append(parentLabel, parentName);
    const identity = document.createElement("span");
    const identityLabel = document.createElement("small");
    identityLabel.textContent = "ELEMENT";
    const identityName = document.createElement("strong");
    identityName.textContent = baseElement.id;
    identity.append(identityLabel, identityName);
    context.append(parent, identity);
    elements.selectionControls.append(context);
  }

  function selectionTitle(selection: StudioSelection): string {
    if (selection.kind === "element") {
      const element = state.baseComposition.elements.find((candidate) => candidate.id === selection.id);
      return registry.get(element?.definition ?? "")?.title ?? selection.id;
    }
    if (selection.kind === "layer") {
      const layer = state.baseComposition.elements
        .find((candidate) => candidate.id === selection.elementId)
        ?.layers?.find((candidate) => candidate.id === selection.layerId);
      return registry.get(layer?.definition ?? "")?.title ?? selection.layerId;
    }
    if (selection.kind === "effect") {
      const effect = state.baseComposition.effects?.find((candidate) => candidate.id === selection.id);
      return registry.get(effect?.definition ?? "")?.title ?? selection.id;
    }
    const rig = state.baseComposition.rigs?.find((candidate) => candidate.id === selection.id);
    return registry.get(rig?.definition ?? "")?.title ?? selection.id;
  }

  function renderSelection(): void {
    elements.selectionControls.replaceChildren();
    if (state.legacyPanels) {
      elements.inspectorTitle.textContent = "All panels";
      return;
    }
    state.elementTransformSyncs.clear();
    const selection = state.selection;
    if (!selection) {
      elements.inspectorTitle.textContent = "Selection";
      renderNothingSelected();
      return;
    }
    elements.inspectorTitle.textContent = selectionTitle(selection);
    if (selection.kind === "element") {
      const baseElement = state.baseComposition.elements.find((candidate) => candidate.id === selection.id);
      if (baseElement) renderElementPanel(baseElement, elements.selectionControls);
      else renderNothingSelected();
      return;
    }
    if (selection.kind === "layer") {
      const baseElement = state.baseComposition.elements.find((candidate) => candidate.id === selection.elementId);
      const baseLayer = baseElement?.layers?.find((candidate) => candidate.id === selection.layerId);
      if (!baseElement || !baseLayer) {
        renderNothingSelected();
        return;
      }
      renderLayerContext(baseElement);
      renderLayerPanel(baseElement, baseLayer, elements.selectionControls);
      return;
    }
    if (selection.kind === "effect") {
      const baseEffect = state.baseComposition.effects?.find((candidate) => candidate.id === selection.id);
      if (baseEffect) renderEffectPanel(baseEffect, elements.selectionControls);
      else renderNothingSelected();
      return;
    }
    const baseRig = state.baseComposition.rigs?.find((candidate) => candidate.id === selection.id);
    if (baseRig) renderRigPanel(baseRig, elements.selectionControls);
    else renderNothingSelected();
  }

  function rebuild(): void {
    state.elementTransformSyncs.clear();
    elements.sceneControls.replaceChildren();
    elements.panelFilterInput.hidden = !state.legacyPanels;

    if (state.legacyPanels) {
      for (const baseElement of state.baseComposition.elements) {
        renderElementPanel(baseElement, elements.sceneControls);
      }
      for (const baseEffect of state.baseComposition.effects ?? []) {
        renderEffectPanel(baseEffect, elements.sceneControls);
      }
      for (const baseRig of state.baseComposition.rigs ?? []) {
        renderRigPanel(baseRig, elements.sceneControls);
      }
    }

    const bindingTargets: BindingTargetOption[] = [
      ...scoreTargets({ ...state.baseComposition, bindings: undefined }, registry).map(({ path, descriptor }) => ({
        path,
        label: path,
        min: "min" in descriptor ? descriptor.min : undefined,
        max: "max" in descriptor ? descriptor.max : undefined,
        defaultValue: typeof descriptor.default === "number" ? descriptor.default : undefined,
      })),
      ...scoreEntries(state.baseComposition).flatMap(({ id, definition }) => {
        const schema = registry.require(definition).schema as Schema;
        return Object.entries(schema).flatMap(([key, descriptor]) => {
          if (descriptor.type !== "vector" || descriptor.automatable === false) return [];
          const path = `${id}.${key}`;
          return [{ path, label: `${path} (vec${descriptor.size})`, min: -100, max: 100 }];
        });
      }),
    ];
    const modulatorOptions: ModulatorOption[] = registry.list()
      .filter((def): def is Exclude<RegisteredDefinition, { members: unknown }> & { role: "modulator" } =>
        !("members" in def) && def.role === "modulator")
      .map((def) => ({ id: def.id, title: def.title, schema: def.schema as Schema }));
    renderBindingsControls(elements.bindingsPanel, {
      bindings: state.baseComposition.bindings ?? [],
      targets: bindingTargets,
      modulators: modulatorOptions,
      disabled: Boolean(state.activeVariation || state.scorePlayer || state.scoreBusy),
      onChange(next) {
        ctx.project.editBaseComposition((draft) => {
          if (next.length) draft.bindings = next;
          else delete draft.bindings;
        });
      },
    });

    renderSelection();

    ctx.camera.refreshElements();
    ctx.viewport.refreshFieldChoices();
    ctx.camera.syncPanel();
    ctx.selection.refresh();
    applyFilter();
  }

  ctx.selection.addSelectionListener(renderSelection);

  return { rebuild, applyFilter, syncStagePanel, renderSelection };
}
