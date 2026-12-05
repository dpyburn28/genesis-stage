import { fieldWind } from "@gen-stage/field-wind";
import { rain } from "@gen-stage/generator-rain";
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { Color, GridHelper } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
const density = document.querySelector<HTMLInputElement>("#density");
if (!canvas || !density) throw new Error("Missing rain demo controls");

const registry = new DefinitionRegistry();
registry.register(fieldWind);
registry.register(rain);
const stage = new Stage(canvas, [1280, 720]);
stage.scene.background = new Color("#202d3a");
stage.camera.position.set(0, 180, 400);
stage.camera.lookAt(0, 100, 0);
const cameraControls = new OrbitControls(stage.camera, canvas);
cameraControls.target.set(0, 100, 0);
cameraControls.update();
const grid = new GridHelper(900, 18, "#445769", "#344657");
stage.scene.add(grid);
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);
runtime.load({
  format: "composition", version: 1, id: "rain-demo", title: "Rain demo", seed: 7,
  stage: { size: [1280, 720], fps: 60, background: "#202d3a" },
  elements: [
    { id: "wind", definition: "field.wind", params: { strength: 20, gustStrength: 22 } },
    { id: "rain", definition: "rain" },
  ],
});
density.addEventListener("input", () => runtime.setElementParams("rain", { density: Number(density.value) }));
stage.start(runtime.clock, () => { cameraControls.update(); runtime.update(); }, () => runtime.render());
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  stage.stop();
  cameraControls.dispose();
  runtime.dispose();
  grid.dispose();
  stage.dispose();
});
