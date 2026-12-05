import {
  type CompositionCamera,
  type CompositionCameraConstraints,
  type CompositionCameraLookAt,
  type CompositionFile,
  type ElementTransform,
  type ElementTransformInput,
  type ResolvedCompositionCamera,
  type Schema,
  type Vec3,
  type VariationFile,
  type VariationResolution,
} from "./types";

export function schemaDefaults<P extends Record<string, unknown>>(schema: Schema<P>): P {
  const result: Record<string, unknown> = {};
  for (const [key, descriptor] of Object.entries(schema)) {
    if (descriptor.type === "group") {
      result[key] = schemaDefaults(descriptor.children as Schema);
    } else {
      result[key] = structuredClone(descriptor.default);
    }
  }
  return result as P;
}

export function resolveParams<P extends Record<string, unknown>>(options: {
  schema: Schema<P>;
  preset?: Partial<P>;
  element?: Partial<P>;
  variation?: Partial<P>;
  automation?: Partial<P>;
}): P {
  const resolved = schemaDefaults(options.schema);
  Object.assign(resolved, options.preset);
  Object.assign(resolved, options.element);
  Object.assign(resolved, options.variation);
  Object.assign(resolved, options.automation);
  return resolved;
}

export const IDENTITY_ELEMENT_TRANSFORM: Readonly<ElementTransform> = {
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

export function resolveElementTransform(input?: ElementTransformInput): ElementTransform {
  return {
    position: [...(input?.position ?? IDENTITY_ELEMENT_TRANSFORM.position)] as Vec3,
    rotation: [...(input?.rotation ?? IDENTITY_ELEMENT_TRANSFORM.rotation)] as Vec3,
    scale: [...(input?.scale ?? IDENTITY_ELEMENT_TRANSFORM.scale)] as Vec3,
  };
}

/** Serialize only the components that differ from the identity transform. */
export function compactElementTransform(value: ElementTransform): ElementTransformInput | undefined {
  const result: ElementTransformInput = {};
  if (!sameVector(value.position, IDENTITY_ELEMENT_TRANSFORM.position)) {
    result.position = [...value.position] as Vec3;
  }
  if (!sameVector(value.rotation, IDENTITY_ELEMENT_TRANSFORM.rotation)) {
    result.rotation = [...value.rotation] as Vec3;
  }
  if (!sameVector(value.scale, IDENTITY_ELEMENT_TRANSFORM.scale)) {
    result.scale = [...value.scale] as Vec3;
  }
  return Object.keys(result).length ? result : undefined;
}

function sameVector(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export const DEFAULT_COMPOSITION_CAMERA: Readonly<ResolvedCompositionCamera> = {
  position: [317, 450, 374],
  rotation: [0, 0, 0],
  lookAt: { mode: "point", point: [0, 220, 0], elementId: "" },
  fov: 60,
  near: 0.1,
  far: 10000,
  zoom: 1,
  constraints: {
    minDistance: 2,
    maxDistance: 10000,
    minPolarAngle: 0,
    maxPolarAngle: 180,
    limitAzimuth: false,
    minAzimuthAngle: -180,
    maxAzimuthAngle: 180,
    enableDamping: true,
    dampingFactor: 0.08,
    enablePan: true,
    enableZoom: true,
    enableRotate: true,
  },
};

export function resolveCompositionCamera(input?: CompositionCamera): ResolvedCompositionCamera {
  return {
    position: [...(input?.position ?? DEFAULT_COMPOSITION_CAMERA.position)] as Vec3,
    rotation: [...(input?.rotation ?? DEFAULT_COMPOSITION_CAMERA.rotation)] as Vec3,
    lookAt: {
      mode: input?.lookAt?.mode ?? DEFAULT_COMPOSITION_CAMERA.lookAt.mode,
      point: [...(input?.lookAt?.point ?? DEFAULT_COMPOSITION_CAMERA.lookAt.point)] as Vec3,
      elementId: input?.lookAt?.elementId ?? DEFAULT_COMPOSITION_CAMERA.lookAt.elementId,
    },
    fov: input?.fov ?? DEFAULT_COMPOSITION_CAMERA.fov,
    near: input?.near ?? DEFAULT_COMPOSITION_CAMERA.near,
    far: input?.far ?? DEFAULT_COMPOSITION_CAMERA.far,
    zoom: input?.zoom ?? DEFAULT_COMPOSITION_CAMERA.zoom,
    constraints: {
      ...DEFAULT_COMPOSITION_CAMERA.constraints,
      ...input?.constraints,
    },
  };
}

export function compactCompositionCamera(value: ResolvedCompositionCamera): CompositionCamera | undefined {
  const result: CompositionCamera = {};
  if (!sameVector(value.position, DEFAULT_COMPOSITION_CAMERA.position)) {
    result.position = [...value.position] as Vec3;
  }
  if (!sameVector(value.rotation, DEFAULT_COMPOSITION_CAMERA.rotation)) {
    result.rotation = [...value.rotation] as Vec3;
  }
  const lookAt: Partial<CompositionCameraLookAt> = {};
  if (value.lookAt.mode !== DEFAULT_COMPOSITION_CAMERA.lookAt.mode) {
    lookAt.mode = value.lookAt.mode;
  }
  if (!sameVector(value.lookAt.point, DEFAULT_COMPOSITION_CAMERA.lookAt.point)) {
    lookAt.point = [...value.lookAt.point] as Vec3;
  }
  if (value.lookAt.elementId !== DEFAULT_COMPOSITION_CAMERA.lookAt.elementId) {
    lookAt.elementId = value.lookAt.elementId;
  }
  if (Object.keys(lookAt).length) {
    result.lookAt = { mode: value.lookAt.mode, ...lookAt };
  }
  if (value.fov !== DEFAULT_COMPOSITION_CAMERA.fov) result.fov = value.fov;
  if (value.near !== DEFAULT_COMPOSITION_CAMERA.near) result.near = value.near;
  if (value.far !== DEFAULT_COMPOSITION_CAMERA.far) result.far = value.far;
  if (value.zoom !== DEFAULT_COMPOSITION_CAMERA.zoom) result.zoom = value.zoom;

  const constraints: CompositionCameraConstraints = {};
  for (const key of Object.keys(DEFAULT_COMPOSITION_CAMERA.constraints) as Array<keyof CompositionCameraConstraints>) {
    if (value.constraints[key] !== DEFAULT_COMPOSITION_CAMERA.constraints[key]) {
      (constraints as Record<string, unknown>)[key] = value.constraints[key];
    }
  }
  if (Object.keys(constraints).length) result.constraints = constraints;
  return Object.keys(result).length ? result : undefined;
}

export function resolveVariation(
  base: CompositionFile,
  variation: VariationFile,
  schemaForDefinition?: (definition: string) => Schema | undefined,
): VariationResolution {
  const composition = structuredClone(base);
  const warnings: string[] = [];
  const targets = new Map<string, {
    definition: string;
    entry: { id: string; preset?: string; params?: Record<string, unknown> };
    kind: "element" | "layer" | "effect" | "rig";
  }>();

  for (const element of composition.elements) {
    targets.set(element.id, { definition: element.definition, entry: element, kind: "element" });
    for (const layer of element.layers ?? []) {
      targets.set(layer.id, { definition: layer.definition, entry: layer, kind: "layer" });
    }
  }
  for (const effect of composition.effects ?? []) {
    targets.set(effect.id, { definition: effect.definition, entry: effect, kind: "effect" });
  }
  for (const rig of composition.rigs ?? []) {
    targets.set(rig.id, { definition: rig.definition, entry: rig, kind: "rig" });
  }

  const disabled = new Set<string>();
  for (const [targetPath, value] of Object.entries(variation.overrides)) {
    const separator = targetPath.lastIndexOf(".");
    if (separator <= 0 || separator === targetPath.length - 1) {
      warnings.push(`Unknown variation target "${targetPath}"`);
      continue;
    }

    const targetId = targetPath.slice(0, separator);
    const parameter = targetPath.slice(separator + 1);
    const target = targets.get(targetId);
    if (!target) {
      warnings.push(`Unknown variation target "${targetPath}"`);
      continue;
    }

    if (parameter === "enabled") {
      if (typeof value !== "boolean") {
        warnings.push(`Variation target "${targetPath}" must be boolean`);
      } else if (!value) {
        disabled.add(targetId);
      } else if (target.kind === "effect") {
        const effect = composition.effects?.find((candidate) => candidate.id === targetId);
        if (effect) effect.enabled = true;
      }
      continue;
    }
    if (parameter === "preset") {
      if (typeof value !== "string") {
        warnings.push(`Variation target "${targetPath}" must be a preset id`);
      } else {
        target.entry.preset = value;
      }
      continue;
    }

    const schema = schemaForDefinition?.(target.definition);
    if (schema && !(parameter in schema)) {
      warnings.push(`Unknown parameter in variation target "${targetPath}"`);
    }
    target.entry.params = { ...target.entry.params, [parameter]: value };
  }

  composition.elements = composition.elements
    .filter((element) => !disabled.has(element.id))
    .map((element) => ({
      ...element,
      layers: element.layers?.filter((layer) => !disabled.has(layer.id)),
    }));
  if (composition.effects) {
    composition.effects = composition.effects.filter((effect) => !disabled.has(effect.id));
  }
  if (composition.rigs) {
    composition.rigs = composition.rigs.filter((rig) => !disabled.has(rig.id));
  }

  return { composition, warnings };
}
