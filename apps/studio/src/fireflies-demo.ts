import { fireflies } from "@gen-stage/generator-fireflies";
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { Color, GridHelper } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
const synchronization = document.querySelector<HTMLInputElement>("#synchronization");
if (!canvas || !synchronization) throw new Error("Missing fireflies demo controls");

const registry = new DefinitionRegistry();
registry.register(fireflies);
const stage = new Stage(canvas, [1280, 720]);
stage.scene.background = new Color("#0b1325");
stage.camera.position.set(0, 180, 400);
stage.camera.lookAt(0, 100, 0);
const cameraControls = new OrbitControls(stage.camera, canvas);
cameraControls.target.set(0, 100, 0);
cameraControls.update();
const grid = new GridHelper(600, 12, "#1c3938", "#132c2c");
stage.scene.add(grid);
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);
runtime.load({
  format: "composition", version: 1, id: "fireflies-demo", title: "Fireflies demo", seed: 7,
  stage: { size: [1280, 720], fps: 60, background: "#0b1325" },
  elements: [{ id: "fireflies", definition: "fireflies" }],
});
synchronization.addEventListener("input", () => {
  runtime.setElementParams("fireflies", { synchronization: Number(synchronization.value) });
});
stage.start(runtime.clock, () => { cameraControls.update(); runtime.update(); }, () => runtime.render());
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  stage.stop();
  cameraControls.dispose();
  runtime.dispose();
  grid.dispose();
  stage.dispose();
});
