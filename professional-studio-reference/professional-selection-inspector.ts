type Scalar = string | number | boolean;

interface Parameter {
  key: string;
  label: string;
  type: "number" | "integer" | "seed" | "color" | "boolean" | "enum";
  value: Scalar;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: string[];
}

interface Preset {
  name: string;
  values: Record<string, Scalar>;
}

interface SelectionDefinition {
  name: string;
  instance: string;
  definition: string;
  role: "Bundle" | "Field" | "Generator" | "Simulation" | "Rig" | "Effect" | "Shading layer";
  parameters: Parameter[];
  presets?: Preset[];
  transform?: boolean;
  layers?: boolean;
  parent?: string;
  hook?: string;
  blend?: string;
  mix?: number;
}

const number = (
  key: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step = 1,
  unit?: string,
  type: Parameter["type"] = "number",
): Parameter => ({ key, label, type, value, min, max, step, unit });

const definitions: Record<string, SelectionDefinition> = {
  sun: {
    name: "Sun",
    instance: "sun-main",
    definition: "sun",
    role: "Bundle",
    transform: true,
    parameters: [
      number("azimuth", "Azimuth", 45, -180, 180, 1, "°"),
      number("elevation", "Elevation", 35, -30, 89, 1, "°"),
      number("distance", "Distance", 8500, 1000, 20000, 100),
      number("intensity", "Intensity", 1, 0, 3, 0.01),
      number("sunSize", "Sun size", 0.03, 0.005, 0.15, 0.001),
      number("sunBloom", "Sun bloom", 0.4, 0, 2, 0.01),
      number("meshRadius", "Mesh radius", 120, 20, 800, 5),
      { key: "color", label: "Color", type: "color", value: "#fff2bf" },
      { key: "meshVisible", label: "Mesh visible", type: "boolean", value: true },
      { key: "hideMeshBelowHorizon", label: "Hide below horizon", type: "boolean", value: true },
    ],
    presets: [
      { name: "High noon", values: { azimuth: 15, elevation: 65, intensity: 1, color: "#fff4d2" } },
      { name: "Golden hour", values: { azimuth: -60, elevation: 18, intensity: 1, color: "#ffc47a" } },
      { name: "Overcast light", values: { azimuth: 20, elevation: 48, intensity: 0.65, color: "#dfe9ff" } },
    ],
  },
  wind: {
    name: "Wind field",
    instance: "wind-main",
    definition: "field.wind",
    role: "Field",
    transform: true,
    parameters: [
      number("direction", "Direction", 45, 0, 360, 1, "°"),
      number("speed", "Speed", 1.8, 0, 10, 0.01),
      number("strength", "Strength", 12, 0, 40, 0.1),
      number("waveFreq", "Wave frequency", 0.019, 0.001, 0.1, 0.001),
      { key: "waveHarmonics", label: "Wave harmonics", type: "boolean", value: true },
      number("roughnessLength", "Roughness length", 0.05, 0.001, 1, 0.001),
      number("referenceHeight", "Reference height", 200, 10, 500),
      number("gustStrength", "Gust strength", 18, 0, 60, 0.1),
      number("gustSpeed", "Gust speed", 3, 0, 10, 0.01),
      number("gustScale", "Gust scale", 0.003, 0.001, 0.02, 0.0001),
      number("gustSharpness", "Gust sharpness", 2, 0.5, 6, 0.1),
      number("gustTemporality", "Gust temporality", 0.3, 0, 1, 0.01),
      { key: "shear", label: "Wind shear", type: "boolean", value: true },
      number("shearAngle", "Shear angle", 25, -90, 90, 0.5, "°"),
      number("shearHeight", "Shear height", 150, 10, 500),
      number("turbulence", "Turbulence", 3, 0, 20, 0.1),
      number("turbOctaves", "Turbulence octaves", 5, 1, 8, 1, undefined, "integer"),
      number("turbLacunarity", "Lacunarity", 2.1, 1.5, 4, 0.05),
      number("turbGain", "Turbulence gain", 0.55, 0.3, 0.8, 0.01),
      number("turbBaseFreq", "Base frequency", 0.005, 0.001, 0.05, 0.001),
      number("turbTimeScale", "Time scale", 1, 0, 5, 0.01),
      number("turbWindCoupling", "Wind coupling", 0.7, 0, 1, 0.01),
      number("verticalStrength", "Vertical strength", 0.15, 0, 1, 0.01),
      { key: "boundaryLayer", label: "Boundary layer", type: "boolean", value: true },
    ],
    presets: [
      { name: "Calm air", values: { speed: 0.55, strength: 3, gustStrength: 4, turbulence: 0.7, turbOctaves: 3, gustTemporality: 0.15, verticalStrength: 0.06 } },
      { name: "Meadow breeze", values: { direction: 45, speed: 1.8, strength: 12, gustStrength: 18, turbulence: 3 } },
      { name: "Gusty ridge wind", values: { direction: 125, speed: 2.7, strength: 24, gustStrength: 48, gustSpeed: 5.5, gustScale: 0.006, gustSharpness: 3.2, gustTemporality: 0.75, turbulence: 8, shearAngle: 38, turbWindCoupling: 0.85, verticalStrength: 0.35 } },
      { name: "Storm front", values: { direction: 280, speed: 4.2, strength: 38, waveFreq: 0.035, gustStrength: 58, gustSpeed: 7.5, gustScale: 0.01, gustSharpness: 4.5, gustTemporality: 0.9, turbulence: 14, turbOctaves: 7, turbWindCoupling: 1, verticalStrength: 0.7 } },
    ],
  },
  density: {
    name: "Density field",
    instance: "density-main",
    definition: "field.density",
    role: "Field",
    transform: true,
    parameters: [
      { key: "shape", label: "Shape", type: "enum", value: "radial", options: ["radial", "noise", "bands"] },
      number("radius", "Radius", 150, 1, 1000),
      number("falloff", "Falloff", 2, 0.1, 10, 0.1),
      number("scale", "Feature scale", 0.02, 0.001, 0.2, 0.001),
      number("seed", "Seed", 1, 0, 99999, 1, undefined, "seed"),
    ],
    presets: [
      { name: "Dense core", values: { shape: "radial", radius: 120, falloff: 3 } },
      { name: "Cloudy field", values: { shape: "noise", scale: 0.03, seed: 5 } },
      { name: "Strata bands", values: { shape: "bands", radius: 220, scale: 0.08, falloff: 1.5 } },
    ],
  },
  grass: {
    name: "Grass field",
    instance: "grass-main",
    definition: "grass",
    role: "Generator",
    transform: true,
    layers: true,
    parameters: [
      number("seed", "Seed", 7, 0, 99999, 1, undefined, "seed"),
      number("count", "Count", 10000, 1, 40000, 1, undefined, "integer"),
      number("fieldSize", "Field size", 600, 100, 2000, 25),
      number("bladeHeight", "Blade height", 80, 5, 200),
      number("bladeWidth", "Blade width", 5, 0.5, 20, 0.1),
      number("heightVariation", "Height variation", 0.35, 0, 1, 0.01),
      { key: "color", label: "Color", type: "color", value: "#1a6a20" },
    ],
    presets: [
      { name: "Meadow", values: { count: 10000, fieldSize: 600, bladeHeight: 80, bladeWidth: 5, heightVariation: 0.35, color: "#1a6a20" } },
      { name: "Dense turf", values: { count: 18000, fieldSize: 500, bladeHeight: 48, bladeWidth: 3.5, heightVariation: 0.22, color: "#235f2b" } },
      { name: "Windswept", values: { count: 8000, fieldSize: 800, bladeHeight: 125, bladeWidth: 6, heightVariation: 0.5, color: "#55732f" } },
    ],
  },
  snow: {
    name: "Snow coat",
    instance: "snow-1",
    definition: "layer.snow",
    role: "Shading layer",
    parent: "Grass field",
    hook: "baseColor",
    blend: "Replace",
    parameters: [
      { key: "color", label: "Color", type: "color", value: "#f1f5f9" },
      number("amount", "Amount", 0.6, 0, 1, 0.02),
      number("uvBias", "UV height bias", 0.35, 0, 1, 0.01),
    ],
    presets: [
      { name: "Light frost", values: { color: "#e2e8f0", amount: 0.3, uvBias: 0.5 } },
      { name: "Heavy snow", values: { color: "#f8fafc", amount: 0.85, uvBias: 0.25 } },
    ],
  },
  rocks: {
    name: "Stone circle",
    instance: "rocks-main",
    definition: "rock-formations",
    role: "Generator",
    transform: true,
    parameters: [
      number("seed", "Seed", 97, 0, 99999, 1, undefined, "seed"),
      { key: "formation", label: "Formation", type: "enum", value: "circle", options: ["scatter", "circle", "arc", "cluster"] },
      { key: "shape", label: "Shape", type: "enum", value: "standing-stones", options: ["boulders", "standing-stones", "outcrops", "mixed"] },
      number("count", "Count", 18, 1, 160, 1, undefined, "integer"),
      number("area", "Area", 600, 10, 2000, 10),
      number("spacing", "Spacing", 18, 0, 100),
      number("circleRadius", "Circle radius", 145, 5, 600, 5),
      number("arcAngle", "Arc angle", 240, 30, 360, 5, "°"),
      number("scale", "Scale", 25, 0.5, 100, 0.5),
      number("scaleVariation", "Scale variation", 0.3, 0, 1, 0.01),
      number("heightRatio", "Height ratio", 3.8, 0.25, 8, 0.05),
      number("widthVariation", "Width variation", 0.25, 0, 1, 0.01),
      number("lean", "Lean", 6, 0, 30, 0.5, "°"),
      number("erosion", "Erosion", 0.65, 0, 1, 0.01),
      number("layers", "Geometry layers", 4, 1, 8, 1, undefined, "integer"),
      number("altitude", "Altitude", 0, -100, 1000),
      number("rotationSpread", "Rotation spread", 20, 0, 180, 1, "°"),
      number("roughness", "Roughness", 0.88, 0, 1, 0.01),
      { key: "color", label: "Color", type: "color", value: "#6e706c" },
      { key: "variationColor", label: "Variation color", type: "color", value: "#a5a196" },
    ],
    presets: [
      { name: "Scattered boulders", values: { formation: "scatter", shape: "boulders", count: 32 } },
      { name: "Stone circle", values: { formation: "circle", shape: "standing-stones", count: 18, circleRadius: 145, scale: 25, scaleVariation: 0.3, heightRatio: 3.8, widthVariation: 0.25, lean: 6, rotationSpread: 20, color: "#6e706c", variationColor: "#a5a196" } },
      { name: "Desert outcrop", values: { formation: "cluster", shape: "outcrops", count: 28, area: 560, spacing: 12, scale: 38, scaleVariation: 0.68, heightRatio: 2.2, widthVariation: 0.5, lean: 2, erosion: 0.8, layers: 6, rotationSpread: 150, color: "#9f7048", variationColor: "#d4a66b" } },
    ],
  },
  fireflies: {
    name: "Fireflies",
    instance: "fireflies-main",
    definition: "fireflies",
    role: "Generator",
    transform: true,
    parameters: [
      number("seed", "Seed", 31, 0, 99999, 1, undefined, "seed"),
      number("count", "Count", 400, 1, 5000, 1, undefined, "integer"),
      number("area", "Area", 600, 10, 2000, 10),
      number("altitude", "Altitude", 90, -100, 1000, 5),
      number("height", "Height", 160, 0, 1000, 5),
      number("drift", "Drift", 20, 0, 100),
      number("driftRate", "Drift rate", 0.18, 0, 2, 0.01),
      number("pulseRate", "Pulse rate", 0.35, 0, 3, 0.01),
      number("synchronization", "Synchronization", 0, 0, 1, 0.01),
      number("glowSize", "Glow size", 18, 2, 64),
      number("brightness", "Brightness", 0.9, 0, 1, 0.01),
      { key: "color", label: "Color", type: "color", value: "#e9f88a" },
    ],
    presets: [
      { name: "Scattered sparks", values: {} },
      { name: "Synchronized glow", values: { synchronization: 1, pulseRate: 0.25, color: "#baff99" } },
      { name: "Quiet dusk", values: { count: 160, drift: 12, pulseRate: 0.16, brightness: 0.65, color: "#ffdf89" } },
    ],
  },
  sand: {
    name: "Sand particles",
    instance: "sand-main",
    definition: "simulation.sand",
    role: "Simulation",
    transform: true,
    parameters: [
      number("seed", "Seed", 1, 0, 99999, 1, undefined, "seed"),
      number("saltation", "Saltation particles", 3000, 0, 8000, 1, undefined, "integer"),
      number("creep", "Creep particles", 2000, 0, 5000, 1, undefined, "integer"),
      number("avalanche", "Avalanche particles", 500, 0, 2000, 1, undefined, "integer"),
      number("fieldSize", "Field size", 1200, 10, 5000),
      number("launchSpeed", "Launch speed", 35, 1, 80),
      number("launchThreshold", "Launch threshold", 6, 0, 20),
      number("gravity", "Gravity", 180, 0, 400),
      number("airDrag", "Air drag", 1.5, 0, 5, 0.1),
      number("creepSpeed", "Creep speed", 0.06, 0, 0.2, 0.005),
      number("angleOfRepose", "Angle of repose", 34, 20, 45, 1, "°"),
      number("avalancheSpeed", "Avalanche speed", 15, 0, 40),
      number("grainSize", "Grain size", 2.5, 0.1, 12, 0.1),
      number("opacity", "Opacity", 0.7, 0, 1, 0.01),
      { key: "color", label: "Color", type: "color", value: "#c5a36a" },
      { key: "windField", label: "Wind field", type: "enum", value: "field.wind", options: ["field.wind", "field.turbulence"] },
    ],
  },
  orbit: {
    name: "Orbit camera",
    instance: "orbit-main",
    definition: "rig.orbit",
    role: "Rig",
    parameters: [
      number("radius", "Radius", 500, 1, 10000),
      number("height", "Height", 230, -10000, 10000),
      number("speed", "Speed", 0.02, -1, 1, 0.001, "cycles/s"),
      number("phase", "Phase", 0, -1, 1, 0.01, "cycles"),
      number("targetX", "Target X", 0, -10000, 10000),
      number("targetY", "Target Y", 220, -10000, 10000),
      number("targetZ", "Target Z", 0, -10000, 10000),
    ],
  },
  bloom: {
    name: "Bloom",
    instance: "bloom-main",
    definition: "effect.bloom",
    role: "Effect",
    mix: 0.6,
    parameters: [
      number("threshold", "Threshold", 0.7, 0, 2, 0.02),
      number("intensity", "Intensity", 0.6, 0, 3, 0.05),
      number("radius", "Radius", 2.5, 0, 10, 0.1),
    ],
    presets: [
      { name: "Subtle", values: { threshold: 0.8, intensity: 0.35, radius: 1.8 } },
      { name: "Dreamy", values: { threshold: 0.55, intensity: 0.9, radius: 4 } },
      { name: "Neon", values: { threshold: 0.4, intensity: 1.4, radius: 5.5 } },
    ],
  },
  "color-grade": {
    name: "Color grade",
    instance: "grade-main",
    definition: "effect.color-grade",
    role: "Effect",
    mix: 1,
    parameters: [
      number("exposure", "Exposure", 0, -3, 3, 0.05, "stops"),
      number("contrast", "Contrast", 1, 0, 2, 0.02),
      number("saturation", "Saturation", 1, 0, 2, 0.02),
      number("temperature", "Temperature", 0, -1, 1, 0.02),
      number("vignette", "Vignette", 0.2, 0, 1, 0.02),
    ],
    presets: [
      { name: "Neutral", values: { exposure: 0, contrast: 1, saturation: 1, temperature: 0, vignette: 0 } },
      { name: "Warm cinema", values: { exposure: 0.1, contrast: 1.15, saturation: 1.1, temperature: 0.25, vignette: 0.35 } },
      { name: "Cool noir", values: { exposure: -0.15, contrast: 1.35, saturation: 0.25, temperature: -0.3, vignette: 0.5 } },
    ],
  },
};

const values = new Map<string, Record<string, Scalar>>();

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function section(title: string, note?: string): HTMLElement {
  const wrapper = element("section", "rp-property-group");
  const header = element("header");
  header.append(element("strong", undefined, title));
  if (note) header.append(element("span", undefined, note));
  wrapper.append(header);
  return wrapper;
}

function contextSection(definition: SelectionDefinition): HTMLElement {
  const wrapper = section(
    definition.role === "Shading layer" ? "Layer context" : "Selection context",
    definition.role,
  );
  const context = element("div", "rp-layer-context");
  const entries = definition.role === "Shading layer"
    ? [["PARENT ELEMENT", definition.parent ?? ""], ["DEFINITION", definition.definition], ["BLEND", definition.blend ?? ""]]
    : [["INSTANCE", definition.instance], ["DEFINITION", definition.definition], ["ROLE", definition.role]];
  for (const [label, value] of entries) {
    const entry = element("span");
    entry.append(element("small", undefined, label), element("strong", undefined, value));
    context.append(entry);
  }
  wrapper.append(context);
  if (definition.hook) wrapper.append(element("p", undefined, `Shader hook: ${definition.hook}`));
  const enabled = element("label", "rp-check-row");
  enabled.append(element("span", undefined, "Enabled in variation"));
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.checked = true;
  enabled.append(checkbox);
  wrapper.append(enabled);
  return wrapper;
}

function transformSection(onChange: () => void): HTMLElement {
  const wrapper = section("Transform", "Runtime-owned placement");
  for (const [label, initial] of [["Position", "0"], ["Rotation", "0"], ["Scale", "1"]]) {
    wrapper.append(element("span", "rp-axis-label", label));
    const row = element("div", "rp-vector-row");
    for (const axis of ["X", "Y", "Z"]) {
      const field = element("label", undefined, axis);
      const input = element("input");
      input.type = "number";
      input.value = initial;
      input.addEventListener("input", onChange);
      field.append(input);
      row.append(field);
    }
    wrapper.append(row);
  }
  return wrapper;
}

function formatValue(value: Scalar, unit?: string): string {
  return `${String(value)}${unit ? ` ${unit}` : ""}`;
}

export function setupSelectionInspector(
  markChanged: (message: string) => void,
): (key: string) => void {
  const view = document.querySelector<HTMLElement>('[data-rp-inspector-view="selection"]');

  function render(key: string): void {
    const definition = definitions[key] ?? definitions.grass;
    if (!view) return;
    const current = values.get(key) ?? Object.fromEntries(
      definition.parameters.map((parameter) => [parameter.key, parameter.value]),
    );
    values.set(key, current);
    view.replaceChildren(contextSection(definition));

    if (definition.role === "Effect") {
      const runtime = section("Effect stack", "Ordered");
      const enabled = element("label", "rp-check-row");
      enabled.append(element("span", undefined, "Enabled in composition"));
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.checked = true;
      enabled.append(checkbox);
      runtime.append(enabled);
      const mix = element("label", "rp-property-row");
      mix.append(element("span", undefined, "Mix"));
      const slider = element("input");
      slider.type = "range";
      slider.min = "0";
      slider.max = "1";
      slider.step = "0.01";
      slider.value = String(definition.mix ?? 1);
      const output = element("output", undefined, `${Math.round(Number(slider.value) * 100)}%`);
      slider.addEventListener("input", () => {
        output.textContent = `${Math.round(Number(slider.value) * 100)}%`;
        markChanged(`Updated ${definition.name} mix.`);
      });
      mix.append(slider, output);
      runtime.append(mix);
      view.append(runtime);
    }

    {
      const presets = section("Preset", definition.presets?.length ? "Definition presets" : "Project presets");
      const savePreset = element("button", undefined, "Save preset");
      savePreset.type = "button";
      savePreset.addEventListener("click", () => markChanged(`Save preset is available for ${definition.name}.`));
      presets.querySelector("header")?.append(savePreset);
      const row = element("label", "rp-property-row");
      row.append(element("span", undefined, "Preset"));
      const select = element("select");
      select.append(new Option("Custom", ""));
      for (const preset of definition.presets ?? []) select.append(new Option(preset.name, preset.name));
      select.addEventListener("change", () => {
        const preset = definition.presets?.find((candidate) => candidate.name === select.value);
        if (!preset) return;
        Object.assign(current, preset.values);
        render(key);
        markChanged(`Applied ${preset.name} preset to ${definition.name}.`);
      });
      row.append(select);
      presets.append(row);
      view.append(presets);
    }

    if (definition.transform) {
      view.append(transformSection(() => markChanged(`Updated ${definition.name} transform.`)));
    }

    const schema = section(
      definition.name,
      definition.parameters.every((parameter) => parameter.type === "boolean" || parameter.type === "color" || parameter.type === "number")
        ? "Schema controls"
        : "Definition schema",
    );
    for (const parameter of definition.parameters) {
      if (parameter.type === "boolean") {
        const row = element("label", "rp-check-row");
        row.append(element("span", undefined, parameter.label));
        const input = element("input");
        input.type = "checkbox";
        input.checked = Boolean(current[parameter.key]);
        input.addEventListener("change", () => {
          current[parameter.key] = input.checked;
          markChanged(`Updated ${definition.name} ${parameter.label.toLowerCase()}.`);
        });
        row.append(input);
        schema.append(row);
        continue;
      }

      const row = element("label", "rp-property-row");
      row.append(element("span", undefined, parameter.label));
      let control: HTMLInputElement | HTMLSelectElement;
      if (parameter.type === "enum") {
        const select = element("select");
        for (const option of parameter.options ?? []) select.append(new Option(option, option));
        select.value = String(current[parameter.key]);
        control = select;
      } else {
        const input = element("input");
        input.type = parameter.type === "color" ? "color" : "range";
        input.value = String(current[parameter.key]);
        if (parameter.min !== undefined) input.min = String(parameter.min);
        if (parameter.max !== undefined) input.max = String(parameter.max);
        if (parameter.step !== undefined) input.step = String(parameter.step);
        control = input;
      }
      const output = element("output", undefined, formatValue(current[parameter.key], parameter.unit));
      control.addEventListener("input", () => {
        current[parameter.key] = parameter.type === "color" || parameter.type === "enum"
          ? control.value
          : Number(control.value);
        output.textContent = formatValue(current[parameter.key], parameter.unit);
        markChanged(`Updated ${definition.name} ${parameter.label.toLowerCase()}.`);
      });
      row.append(control, output);
      schema.append(row);
    }
    view.append(schema);

    if (definition.layers) {
      const layers = section("Shading layers", "Ordered");
      const entry = element("div", "rp-subentry");
      const identity = element("span");
      identity.append(element("strong", undefined, "Snow coat"), element("small", undefined, "snow-1 · layer.snow"));
      entry.append(identity);
      for (const label of ["↑", "↓", "Remove"]) entry.append(element("button", undefined, label));
      layers.append(entry);
      const addRow = element("div", "rp-add-inline");
      const select = element("select");
      select.append(new Option("layer.color-tint · Color tint"), new Option("layer.emissive-pulse · Emissive pulse"));
      const add = element("button", undefined, "Add layer");
      add.type = "button";
      add.addEventListener("click", () => markChanged(`Add ${select.value} to ${definition.name}.`));
      addRow.append(select, add);
      layers.append(addRow);
      view.append(layers);
    }

    const actions = section(
      definition.role === "Effect" ? "Effect actions"
        : definition.role === "Rig" ? "Rig actions"
          : definition.role === "Shading layer" ? "Layer actions"
            : "Element actions",
      definition.role === "Shading layer" ? `Ordered on ${definition.parent}` : "Composition structure",
    );
    const actionRow = element("div", "rp-action-row");
    for (const label of ["Move up", "Move down", definition.role === "Shading layer" ? "Remove layer" : "Remove"]) {
      const button = element("button", undefined, label);
      button.type = "button";
      button.addEventListener("click", () => markChanged(`${label} is available for ${definition.name}.`));
      actionRow.append(button);
    }
    actions.append(actionRow);
    view.append(actions);

    view.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach((checkbox) => {
      if (checkbox.dataset.bound === "true") return;
      checkbox.dataset.bound = "true";
      checkbox.addEventListener("change", () => {
        markChanged(`${definition.name} ${checkbox.checked ? "enabled" : "disabled"}.`);
      });
    });
  }

  render("grass");
  return render;
}
