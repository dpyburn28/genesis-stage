import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const packageRoots = [
  "packages/contract",
  "packages/runtime",
  "packages/field-wind",
  "packages/field-turbulence",
  "packages/field-density",
  "packages/bundle-terrain",
  "packages/bundle-sun",
  "packages/generator-scatter",
  "packages/generator-sky",
  "packages/generator-sky-atmosphere",
  "packages/generator-grass",
  "packages/generator-wildflowers",
  "packages/generator-rain",
  "packages/generator-fireflies",
  "packages/generator-fog-banks",
  "packages/generator-water-ocean",
  "packages/generator-rock-formations",
  "packages/generator-flocking-birds",
  "packages/generator-tree",
  "packages/generator-pebbles",
  "packages/generator-orbit-dots",
  "packages/generator-sprout-patch",
  "packages/effect-dither",
  "packages/effect-datamosh",
  "packages/effect-color-grade",
  "packages/effect-bloom",
  "packages/rig-orbit",
  "packages/rig-path",
  "packages/rig-drift",
  "packages/rig-three-point",
  "packages/rig-ambient-hemi",
  "packages/modulator-noise",
  "packages/modulator-envelope",
  "packages/layer-snow",
  "packages/layer-emissive-pulse",
  "packages/layer-color-tint",
  "packages/simulation-sand",
  "packages/panel",
  "packages/project-store",
  "packages/generator-cube",
];
const forbiddenCalls = [
  ["Date.now", "Date.now"],
  ["performance.now", "performance.now"],
  ["Math.random", "Math.random"],
];
let failures = [];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(fullPath));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) files.push(fullPath);
  }
  return files;
}

for (const packageRoot of packageRoots) {
  const files = await walk(path.join(root, packageRoot, "src"));
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const [label, forbidden] of forbiddenCalls) {
      if (source.includes(forbidden)) failures.push(`${path.relative(root, file)}: forbidden ${label}`);
    }
    if (packageRoot.startsWith("packages/generator-") && !file.endsWith(".test.ts")) {
      if (/from\s+["']@gen-stage\/(runtime|panel|studio)/.test(source)) {
        failures.push(`${path.relative(root, file)}: generator imports a runtime package`);
      }
    }
    if (packageRoot.startsWith("packages/rig-") && !file.endsWith(".test.ts")
      && /from\s+["']@gen-stage\/(runtime|panel|studio)/.test(source)) {
      failures.push(`${path.relative(root, file)}: rig imports a runtime package`);
    }
    if (packageRoot.startsWith("packages/simulation-") && !file.endsWith(".test.ts")
      && /from\s+["']@gen-stage\/(runtime|panel|studio)/.test(source)) {
      failures.push(`${path.relative(root, file)}: simulation imports a runtime package`);
    }
    if (packageRoot.startsWith("packages/effect-") && !file.endsWith(".test.ts")
      && /from\s+["']@gen-stage\/(runtime|panel|studio)/.test(source)) {
      failures.push(`${path.relative(root, file)}: effect imports a runtime package`);
    }
  }
}

for (const packageRoot of packageRoots) {
  const files = await walk(path.join(root, packageRoot, "src"));
  for (const file of files) {
    const source = await readFile(file, "utf8");
    if (packageRoot === "packages/contract") {
      if (/from\s+["']three["']/.test(source) || /from\s+["']@gen-stage\/(runtime|panel|studio)/.test(source)) {
        failures.push(`${path.relative(root, file)}: contract has forbidden dependency`);
      }
    }
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("Boundary lint passed.");
