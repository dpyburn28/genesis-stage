import { fieldWind } from "@gen-stage/field-wind";
import { wildflowers } from "@gen-stage/generator-wildflowers";
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { Color } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
const color = document.querySelector<HTMLInputElement>("#color");
const status = document.querySelector<HTMLOutputElement>("#status");
if (!canvas || !color || !status) throw new Error("Missing wildflower demo controls");

const registry = new DefinitionRegistry();
registry.register(fieldWind);
registry.register(wildflowers);
const stage = new Stage(canvas, [1280, 720]);
stage.scene.background = new Color("#25394d");
stage.camera.position.set(0, 200, 400);
stage.camera.lookAt(0, 50, 0);
const cameraControls = new OrbitControls(stage.camera, canvas);
cameraControls.target.set(0, 50, 0);
cameraControls.update();
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);
runtime.load({
  format: "composition", version: 1, id: "wildflowers-demo", title: "Wildflowers demo", seed: 7,
  stage: { size: [1280, 720], fps: 60, background: "#25394d" },
  elements: [
    { id: "wind", definition: "field.wind", params: { strength: 12, gustStrength: 18 } },
    { id: "flowers", definition: "wildflowers" },
  ],
});
color.addEventListener("input", () => runtime.setElementParams("flowers", { color: color.value }));
stage.start(runtime.clock, () => { cameraControls.update(); runtime.update(); }, () => runtime.render());
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  stage.stop();
  cameraControls.dispose();
  runtime.dispose();
  stage.dispose();
});
