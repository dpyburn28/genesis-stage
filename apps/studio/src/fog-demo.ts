import { fogBanks } from "@gen-stage/generator-fog-banks";
import { CompositionRuntime, DefinitionRegistry, Stage } from "@gen-stage/runtime";
import { Color, GridHelper } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector<HTMLCanvasElement>("#stage");
const density = document.querySelector<HTMLInputElement>("#density");
if (!canvas || !density) throw new Error("Missing fog demo controls");

const registry = new DefinitionRegistry();
registry.register(fogBanks);
const stage = new Stage(canvas, [1280, 720]);
stage.scene.background = new Color("#18232e");
stage.camera.position.set(0, 180, 450);
stage.camera.lookAt(0, 65, 0);
const cameraControls = new OrbitControls(stage.camera, canvas);
cameraControls.target.set(0, 65, 0);
cameraControls.update();
const grid = new GridHelper(900, 18, "#566572", "#344657");
stage.scene.add(grid);
const runtime = new CompositionRuntime(registry, stage.scene, stage.camera, stage.renderer);
runtime.load({
  format: "composition", version: 1, id: "fog-demo", title: "Fog banks demo", seed: 7,
  stage: { size: [1280, 720], fps: 60, background: "#18232e" },
  elements: [{ id: "fog", definition: "fog-banks", preset: "fog-rolling" }],
});
density.addEventListener("input", () => {
  runtime.setElementParams("fog", { density: Number(density.value) });
});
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
