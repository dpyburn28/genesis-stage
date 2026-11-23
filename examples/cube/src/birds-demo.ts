import { flockingBirds } from "@gen-stage/generator-flocking-birds";
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { Color, GridHelper } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
const spread = document.querySelector<HTMLInputElement>("#spread");
if (!canvas || !spread) throw new Error("Missing bird demo controls");

const registry = new DefinitionRegistry();
registry.register(flockingBirds);
const stage = new Stage(canvas, [1280, 720]);
stage.scene.background = new Color("#9cc4d4");
stage.camera.position.set(0, 190, 650);
stage.camera.lookAt(100, 270, 0);
const cameraControls = new OrbitControls(stage.camera, canvas);
cameraControls.target.set(100, 270, 0);
cameraControls.update();
const grid = new GridHelper(1000, 20, "#6b938c", "#8baea8");
stage.scene.add(grid);
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);
runtime.load({
  format: "composition", version: 1, id: "birds-demo", title: "Birds demo", seed: 7,
  stage: { size: [1280, 720], fps: 60, background: "#9cc4d4" },
  elements: [{ id: "birds", definition: "flocking-birds" }],
});
spread.addEventListener("input", () => runtime.setElementParams("birds", { spread: Number(spread.value) }));
stage.start(runtime.clock, () => { cameraControls.update(); runtime.update(); }, () => runtime.render());
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  stage.stop();
  cameraControls.dispose();
  runtime.dispose();
  grid.dispose();
  stage.dispose();
});
