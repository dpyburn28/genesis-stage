import { skyAtmosphere } from "@gen-stage/generator-sky-atmosphere";
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
const preset = document.querySelector<HTMLSelectElement>("#preset");
const elevation = document.querySelector<HTMLInputElement>("#sun-elevation");
if (!canvas || !preset || !elevation) throw new Error("Missing sky demo controls");

const registry = new DefinitionRegistry();
registry.register(skyAtmosphere);
const stage = new Stage(canvas, [1920, 1080]);
stage.camera.position.set(0, 2, 8);
stage.camera.lookAt(0, 2, 0);
const controls = new OrbitControls(stage.camera, canvas);
controls.enablePan = false;
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);

function load(): void {
  runtime.load({
    format: "composition",
    version: 1,
    id: "sky-demo",
    title: "Versatile sky",
    seed: 1701,
    stage: { size: [1920, 1080], fps: 60, background: "#07111f" },
    elements: [{
      id: "sky",
      definition: "sky-atmosphere",
      preset: preset.value,
      params: { sunSource: "internal", sunElevation: Number(elevation.value) },
    }],
  });
}

function syncElevation(): void {
  runtime.setParams("sky", { sunElevation: Number(elevation.value) });
}

load();
preset.addEventListener("change", load);
elevation.addEventListener("input", syncElevation);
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
