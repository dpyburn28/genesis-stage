import { CONTRACT_API_VERSION } from "./types";

export function migrateFile<T extends { format: string; version: number }>(
  file: T,
  targetVersion: number,
): T & { version: number } {
  if (file.version > targetVersion) {
    throw new Error(
      `File format ${file.format} version ${file.version} is newer than this runtime supports`,
    );
  }
  const migrated = { ...file };
  for (let version = file.version; version < targetVersion; version += 1) {
    const migration = migrations[`${file.format}:v${version}->v${version + 1}`];
    if (!migration) {
      throw new Error(`Missing migration for ${file.format} v${version} -> v${version + 1}`);
    }
    Object.assign(migrated, migration(migrated));
  }
  return { ...migrated, version: targetVersion };
}

type Migration = (file: Record<string, unknown>) => Record<string, unknown>;
const compatibleV0PresetTargets = new Set([
  "cube", "field.wind", "field.height", "terrain", "field.sun", "sun",
  "sky-temperate", "sky-desert", "sky-atmosphere", "scatter", "grass", "layer.wind-sway", "tree",
]);

const migrations: Record<string, Migration> = {
  "take:v1->v2": (file) => {
    if (file.mode !== "live") throw new Error("Cannot migrate a take with an invalid v1 mode");
    return file;
  },
  "preset:v1->v2": (file) => {
    const target = file.target;
    if (!target || typeof target !== "object" || Array.isArray(target)) {
      throw new Error("Preset migration requires a target definition and API version");
    }
    const entry = target as Record<string, unknown>;
    if (typeof entry.definition !== "string" || !Number.isInteger(entry.apiVersion)) {
      throw new Error("Preset migration requires a target definition and API version");
    }
    if (entry.apiVersion === 0 && compatibleV0PresetTargets.has(entry.definition)) {
      return { ...file, target: { ...entry, apiVersion: CONTRACT_API_VERSION } };
    }
    if (entry.apiVersion === CONTRACT_API_VERSION) return file;
    throw new Error(`Cannot migrate preset target "${entry.definition}" from apiVersion ${entry.apiVersion}`);
  },
};
