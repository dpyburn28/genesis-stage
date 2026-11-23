import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const output = path.join(root, "examples", "cube", "dist");
const inputs = [
  path.join(root, "examples", "cube"),
  path.join(root, "packages"),
  path.join(root, "package.json"),
  path.join(root, "package-lock.json"),
];
const ignoredDirectories = new Set(["dist", "node_modules"]);
const ignoredFiles = new Set([".DS_Store"]);

async function latestModificationTime(entry) {
  const info = await stat(entry);
  if (!info.isDirectory()) return info.mtimeMs;

  const names = await readdir(entry);
  const children = names
    .filter((name) => !ignoredDirectories.has(name)
      && !ignoredFiles.has(name)
      && !name.endsWith(".tsbuildinfo"))
    .map((name) => path.join(entry, name));
  const times = await Promise.all(children.map(latestModificationTime));
  return Math.max(info.mtimeMs, ...times);
}

async function needsBuild() {
  try {
    const [inputTimes, outputTime] = await Promise.all([
      Promise.all(inputs.map(latestModificationTime)),
      latestModificationTime(output),
    ]);
    return Math.max(...inputTimes) > outputTime;
  } catch (error) {
    if (error.code === "ENOENT") return true;
    throw error;
  }
}

if (await needsBuild()) {
  const vite = path.join(root, "node_modules", ".bin", process.platform === "win32" ? "vite.cmd" : "vite");
  const child = spawn(vite, ["build", "--config", "examples/cube/vite.config.ts"], {
    cwd: root,
    stdio: "inherit",
  });
  const exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (exitCode !== 0) process.exit(exitCode ?? 1);
} else {
  console.log("Desktop assets are up to date.");
}
