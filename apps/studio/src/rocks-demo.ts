import { rockFormations } from "@gen-stage/generator-rock-formations";
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { Color, DirectionalLight, GridHelper, HemisphereLight } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
const preset = document.querySelector<HTMLSelectElement>("#preset");
if (!canvas || !preset) throw new Error("Missing rock demo controls");

const registry = new DefinitionRegistry();
registry.register(rockFormations);
const stage = new Stage(canvas, [1280, 720]);
stage.scene.background = new Color("#1b2732");
stage.scene.add(
  new HemisphereLight("#d9e7ef", "#4b3d31", 1.6),
  new DirectionalLight("#fff0d3", 2.2),
);
const keyLight = stage.scene.children[stage.scene.children.length - 1];
keyLight.position.set(-180, 300, 220);
stage.camera.position.set(260, 185, 320);
stage.camera.lookAt(0, 65, 0);
const cameraControls = new OrbitControls(stage.camera, canvas);
cameraControls.target.set(0, 65, 0);
cameraControls.update();
const grid = new GridHelper(800, 16, "#465665", "#2e3a44");
stage.scene.add(grid);
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);

function loadPreset(presetId: string): void {
  runtime.load({
    format: "composition", version: 1, id: "rocks-demo", title: "Rock formations demo", seed: 7,
    stage: { size: [1280, 720], fps: 60, background: "#1b2732" },
    elements: [{ id: "rocks", definition: "rock-formations", preset: presetId }],
  });
}

loadPreset(preset.value);
preset.addEventListener("change", () => loadPreset(preset.value));
stage.start(
  runtime.clock,
  () => {
    cameraControls.update();
    runtime.update();
  },
  () => runtime.render(),
);
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  stage.stop();
  cameraControls.dispose();
  runtime.dispose();
  grid.dispose();
  stage.dispose();
});
