import { waterOcean } from "@gen-stage/generator-water-ocean";
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { Color } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
const preset = document.querySelector<HTMLSelectElement>("#preset");
if (!canvas || !preset) throw new Error("Missing water demo controls");

const registry = new DefinitionRegistry();
registry.register(waterOcean);
const stage = new Stage(canvas, [1280, 720]);
stage.scene.background = new Color("#8db2c5");
stage.camera.position.set(260, 145, 420);
stage.camera.lookAt(0, 0, 0);
const controls = new OrbitControls(stage.camera, canvas);
controls.target.set(0, 0, 0);
controls.update();
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);

function loadPreset(presetId: string): void {
  runtime.load({
    format: "composition", version: 1, id: "water-demo", title: "Water demo", seed: 17,
    stage: { size: [1280, 720], fps: 60, background: "#8db2c5" },
    elements: [{ id: "water", definition: "water-ocean", preset: presetId, params: { waterLevel: 0 } }],
  });
}
loadPreset(preset.value);
preset.addEventListener("change", () => loadPreset(preset.value));
stage.start(runtime.clock, () => {
  controls.update();
  runtime.update();
}, () => runtime.render());
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  stage.stop();
  controls.dispose();
  runtime.dispose();
  stage.dispose();
});
