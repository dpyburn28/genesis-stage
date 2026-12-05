import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const packagesDirectory = path.join(root, "packages");
const buildConfigPath = path.join(root, "tsconfig.build.json");
const failures = [];

const packageDirectories = (await readdir(packagesDirectory, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const buildConfig = JSON.parse(await readFile(buildConfigPath, "utf8"));
const references = new Set((buildConfig.references ?? []).map((reference) => path.normalize(reference.path)));
const compositePackages = new Set();

for (const name of packageDirectories) {
  const relative = path.join("packages", name);
  const manifestPath = path.join(root, relative, "package.json");
  const tsconfigPath = path.join(root, relative, "tsconfig.json");
  try {
    await readFile(manifestPath, "utf8");
  } catch {
    failures.push(`${relative}: package.json is missing`);
  }
  try {
    const config = JSON.parse(await readFile(tsconfigPath, "utf8"));
    if (config.compilerOptions?.composite === true) {
      compositePackages.add(path.normalize(relative));
    }
  } catch {
    failures.push(`${relative}: tsconfig.json is missing or invalid`);
  }
}

for (const relative of compositePackages) {
  if (!references.has(relative)) {
    failures.push(`${relative}: composite package is not referenced by tsconfig.build.json`);
  }
}

for (const reference of references) {
  if (!compositePackages.has(reference)) {
    failures.push(`${reference}: tsconfig.build.json references a package without composite: true`);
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

const studioManifest = JSON.parse(await readFile(path.join(root, "apps/studio/package.json"), "utf8"));
const studioDependencies = new Set(Object.keys(studioManifest.dependencies ?? {}));
const studioSourceFiles = await walk(path.join(root, "apps/studio/src"));
for (const file of studioSourceFiles) {
  const source = await readFile(file, "utf8");
  for (const match of source.matchAll(/from\s+["'](@gen-stage\/[^"']+)["']/g)) {
    if (!studioDependencies.has(match[1])) {
      failures.push(`${path.relative(root, file)}: studio imports undeclared dependency ${match[1]}`);
    }
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`Workspace check passed: ${compositePackages.size} composite packages.`);
