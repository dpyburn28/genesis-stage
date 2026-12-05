import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const packagesDirectory = path.join(root, "packages");
const frameworkPackages = new Set([
  "@gen-stage/contract",
  "@gen-stage/runtime",
  "@gen-stage/panel",
  "@gen-stage/project-store",
  "@gen-stage/studio",
]);
const definitionPackagePattern = /@gen-stage\/(?:generator|field|bundle|effect|rig|modulator|layer|simulation)-[a-z0-9-]+/g;
const frameworkImportPattern = /from\s+["'](@gen-stage\/(?:runtime|panel|project-store|studio))["']/;
const anyFrameworkImportPattern = /from\s+["']@gen-stage\/(?!contract["'])/;
const forbiddenCalls = [
  ["Date.now", "Date.now"],
  ["performance.now", "performance.now"],
  ["Math.random", "Math.random"],
];
const failures = [];

const packages = [];
for (const entry of await readdir(packagesDirectory, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const relative = path.join("packages", entry.name);
  const manifestPath = path.join(root, relative, "package.json");
  try {
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    packages.push({ relative, name: manifest.name ?? `@gen-stage/${entry.name}` });
  } catch {
    failures.push(`${relative}: package.json is missing or invalid`);
  }
}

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

for (const pkg of packages) {
  const files = await walk(path.join(root, pkg.relative, "src"));
  const isDefinition = !frameworkPackages.has(pkg.name);
  for (const file of files) {
    const relativeFile = path.relative(root, file);
    const source = await readFile(file, "utf8");
    for (const [label, forbidden] of forbiddenCalls) {
      if (source.includes(forbidden)) failures.push(`${relativeFile}: forbidden ${label}`);
    }
    if (file.endsWith(".test.ts")) continue;

    if (pkg.name === "@gen-stage/contract") {
      if (/from\s+["']three["']/.test(source) || anyFrameworkImportPattern.test(source)) {
        failures.push(`${relativeFile}: contract has forbidden dependency`);
      }
      continue;
    }

    if (isDefinition) {
      const frameworkImport = source.match(frameworkImportPattern);
      if (frameworkImport) {
        failures.push(`${relativeFile}: definition imports framework package ${frameworkImport[1]}`);
      }
      for (const match of source.matchAll(definitionPackagePattern)) {
        if (match[0] !== pkg.name) {
          failures.push(`${relativeFile}: definition imports another definition package ${match[0]}`);
        }
      }
    }
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`Boundary lint passed: ${packages.length} packages.`);
