import { assertScoreFile, migrateFile, type OfflineTakeFile, type PresetFile, type ProjectFile, type ScoreFile } from "@gen-stage/contract";

export interface ProjectStore {
  openProject(): Promise<void>;
  readJson<T>(path: string): Promise<T>;
  readBlob(path: string): Promise<Blob>;
  writeJson(path: string, value: unknown): Promise<void>;
  writeBlob(path: string, value: Blob): Promise<void>;
  createTakeWriter(): Promise<ProjectTakeWriter>;
  readScore(id: string): Promise<ScoreFile>;
  saveScore(score: ScoreFile): Promise<void>;
  listJson(path: string): Promise<string[]>;
  savePreset(definition: string, preset: PresetFile): Promise<void>;
  savePresetAt(directory: string, preset: PresetFile): Promise<void>;
  writeBackup(path: string, value: unknown): Promise<void>;
}

export interface ProjectTakeWriter {
  path: string;
  stream: WritableStream<{ type: "write"; position: number; data: Uint8Array<ArrayBuffer> }>;
  commit(): Promise<void>;
  abort(): Promise<void>;
  saveRecord(record: OfflineTakeFile): Promise<void>;
}

export interface FileHandleWithWritable {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(value: string | Blob | { type: "write"; position: number; data: Uint8Array<ArrayBuffer> }): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
  }>;
}

export interface DirectoryHandle {
  kind: "directory";
  name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleWithWritable>;
  removeEntry(name: string): Promise<void>;
  entries(): AsyncIterable<[string, FileHandleWithWritable | DirectoryHandle]>;
}

interface DirectoryPickerWindow {
  showDirectoryPicker(options: { mode: "readwrite" }): Promise<DirectoryHandle>;
}

async function ensureJsonDirectory(root: DirectoryHandle, path: string): Promise<DirectoryHandle> {
  let directory = root;
  const parts = path.split("/").filter(Boolean);
  for (const part of parts) {
    directory = await directory.getDirectoryHandle(part, { create: true });
  }
  return directory;
}

async function readFile(root: DirectoryHandle, path: string): Promise<File> {
  const parts = path.split("/").filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) throw new Error("A file path is required");
  let directory = root;
  for (const part of parts) {
    directory = await directory.getDirectoryHandle(part);
  }
  const handle = await directory.getFileHandle(fileName);
  return handle.getFile();
}

async function readJsonFromFile<T>(root: DirectoryHandle, path: string): Promise<T> {
  return JSON.parse(await (await readFile(root, path)).text()) as T;
}

async function writeJsonToFile(root: DirectoryHandle, path: string, value: unknown): Promise<void> {
  await writeToFile(root, path, JSON.stringify(value, null, 2));
}

async function writeBlobToFile(root: DirectoryHandle, path: string, value: Blob): Promise<void> {
  await writeToFile(root, path, value);
}

async function writeToFile(root: DirectoryHandle, path: string, value: string | Blob): Promise<void> {
  const parts = path.split("/").filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) throw new Error("A file path is required");
  const directory = await ensureJsonDirectory(root, parts.join("/"));
  const handle = await directory.getFileHandle(fileName, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(value);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); }
    catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `Could not write or clean up ${path}`);
    }
    throw error;
  }
}

function isNotFound(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotFoundError";
}

function scorePath(id: string): string {
  if (!id || id === "." || id === ".." || id.includes("/") || id.includes("\\")) {
    throw new Error("Score id must be a single file name");
  }
  return `scores/${id}.json`;
}

export class BrowserProjectStore implements ProjectStore {
  private root?: DirectoryHandle;
  private readonly pickDirectory?: () => Promise<DirectoryHandle>;

  constructor(pickDirectory?: () => Promise<DirectoryHandle>) {
    this.pickDirectory = pickDirectory;
  }

  async openProject(): Promise<void> {
    const picker = (window as unknown as DirectoryPickerWindow);
    if (!this.pickDirectory && typeof picker.showDirectoryPicker !== "function") {
      throw new Error("This browser does not support project folder access. Open the app in Chrome or Edge instead.");
    }
    let root: DirectoryHandle;
    try {
      root = this.pickDirectory ? await this.pickDirectory() : await picker.showDirectoryPicker({ mode: "readwrite" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        if (this.pickDirectory) throw new Error("Project folder selection canceled.");
        throw new Error(
          "The folder was not opened. The selection may have been canceled, blocked by the browser, or denied permission. If using VS Code's integrated browser, open the app in Chrome or Edge instead. Otherwise, try a dedicated project subfolder and allow read and write access.",
        );
      }
      throw error;
    }
    let project: ProjectFile | undefined;
    try {
      project = await readJsonFromFile<ProjectFile>(root, "project.json");
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
    if (!project) {
      await writeJsonToFile(root, "project.json", {
        format: "project",
        version: 1,
        id: "gen-stage-project",
        title: "Gen-Stage Project",
      } satisfies ProjectFile);
    }
    this.root = root;
  }

  private requireRoot(): DirectoryHandle {
    if (!this.root) throw new Error("Open a project folder first");
    return this.root;
  }

  async readJson<T>(path: string): Promise<T> {
    const value = await readJsonFromFile<unknown>(this.requireRoot(), path);
    if (value && typeof value === "object" && "format" in value && value.format === "preset") {
      if (!("version" in value) || typeof value.version !== "number") {
        throw new Error(`Preset "${path}" needs a format version`);
      }
      return migrateFile(value as { format: string; version: number }, 2) as T;
    }
    return value as T;
  }

  async writeJson(path: string, value: unknown): Promise<void> {
    await writeJsonToFile(this.requireRoot(), path, value);
  }

  async readBlob(path: string): Promise<Blob> {
    return readFile(this.requireRoot(), path);
  }

  async writeBlob(path: string, value: Blob): Promise<void> {
    await writeBlobToFile(this.requireRoot(), path, value);
  }

  async readScore(id: string): Promise<ScoreFile> {
    const value = await readJsonFromFile<unknown>(this.requireRoot(), scorePath(id));
    assertScoreFile(value);
    if (value.id !== id) throw new Error(`Score id does not match file name "${id}"`);
    return value;
  }

  async saveScore(score: ScoreFile): Promise<void> {
    assertScoreFile(score);
    const path = scorePath(score.id);
    let existing: ScoreFile | undefined;
    try {
      const value = await readJsonFromFile<unknown>(this.requireRoot(), path);
      assertScoreFile(value);
      existing = value;
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
    if (existing !== undefined) {
      if (existing.id !== score.id) throw new Error(`Score id does not match file name "${score.id}"`);
    }
    await writeJsonToFile(this.requireRoot(), path, { ...existing, ...score });
  }

  async createTakeWriter(): Promise<ProjectTakeWriter> {
    const directory = await ensureJsonDirectory(this.requireRoot(), "takes");
    const id = `take-${crypto.randomUUID()}`;
    const name = `${id}.webm`;
    const recordName = `${id}.json`;
    for (const candidate of [name, recordName]) {
      try {
        await directory.getFileHandle(candidate);
        throw new Error(`Take file already exists: takes/${candidate}`);
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    }
    const handle = await directory.getFileHandle(name, { create: true });
    let file: Awaited<ReturnType<FileHandleWithWritable["createWritable"]>>;
    try {
      file = await handle.createWritable();
    } catch (error) {
      try {
        await directory.removeEntry(name);
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], `Could not create or remove takes/${name}`);
      }
      throw error;
    }
    let state: "open" | "committed" | "aborted" = "open";
    let streamClosed = false;
    const stream = new WritableStream<{ type: "write"; position: number; data: Uint8Array<ArrayBuffer> }>({
      write: (chunk) => file.write(chunk),
      close: () => { streamClosed = true; },
    });
    return {
      path: `takes/${name}`,
      stream,
      async commit() {
        if (state !== "open") throw new Error(`Take writer is ${state}`);
        if (!streamClosed) throw new Error("Take stream has not been closed");
        await file.close();
        state = "committed";
      },
      async abort() {
        if (state === "aborted") return;
        if (state === "committed") throw new Error("Cannot abort a committed take");
        const failures: unknown[] = [];
        try { await file.abort(); } catch (error) { failures.push(error); }
        try { await directory.removeEntry(name); } catch (error) { failures.push(error); }
        if (failures.length) throw new AggregateError(failures, `Could not clean up takes/${name}`);
        state = "aborted";
      },
      async saveRecord(record) {
        if (state !== "committed") throw new Error("Cannot save a record before the take is committed");
        if (record.format !== "take" || record.version !== 2 || record.mode !== "offline"
          || record.id !== id || record.output.file !== `takes/${name}`) {
          throw new Error("Take record does not match the committed video");
        }
        try {
          await directory.getFileHandle(recordName);
          throw new Error(`Take file already exists: takes/${recordName}`);
        } catch (error) {
          if (!isNotFound(error)) throw error;
        }
        const handle = await directory.getFileHandle(recordName, { create: true });
        let writable: Awaited<ReturnType<FileHandleWithWritable["createWritable"]>> | undefined;
        try {
          writable = await handle.createWritable();
          await writable.write(JSON.stringify(record, null, 2));
          await writable.close();
        } catch (error) {
          const failures: unknown[] = [error];
          if (writable) {
            try { await writable.abort(); } catch (cleanupError) { failures.push(cleanupError); }
          }
          try { await directory.removeEntry(recordName); } catch (cleanupError) { failures.push(cleanupError); }
          if (failures.length > 1) throw new AggregateError(failures, `Could not save or clean up takes/${recordName}`);
          throw error;
        }
      },
    };
  }

  async listJson(path: string): Promise<string[]> {
    const root = this.requireRoot();
    const parts = path.split("/").filter(Boolean);
    let directory = root;
    try {
      for (const part of parts) {
        directory = await directory.getDirectoryHandle(part);
      }
    } catch (error) {
      if (isNotFound(error)) return [];
      throw error;
    }

    const files: string[] = [];
    for await (const [name, handle] of directory.entries()) {
      if (handle.kind === "file" && name.endsWith(".json")) {
        files.push(name.slice(0, -".json".length));
      }
    }
    return files.sort();
  }

  async savePreset(definition: string, preset: PresetFile): Promise<void> {
    await this.savePresetAt(`presets/generators/${definition}`, preset);
  }

  async savePresetAt(directory: string, preset: PresetFile): Promise<void> {
    const cleanDir = directory.replace(/\/+$/g, "");
    const path = `${cleanDir}/${preset.id}.json`;
    let existing: unknown;
    try {
      existing = await readJsonFromFile<unknown>(this.requireRoot(), path);
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
    if (existing !== undefined) {
      if (!existing || typeof existing !== "object" || !("format" in existing)
        || existing.format !== "preset" || !("version" in existing)
        || typeof existing.version !== "number") {
        throw new Error(`Cannot overwrite invalid preset "${path}"`);
      }
      const migrated = migrateFile(existing as { format: string; version: number }, 2) as PresetFile;
      if (!migrated.target || typeof migrated.target !== "object"
        || migrated.target.definition !== preset.target.definition
        || migrated.target.apiVersion !== preset.target.apiVersion) {
        throw new Error(`Preset "${path}" targets a different definition`);
      }
      if (existing.version < 2) await this.writeBackup(path, existing);
      preset = {
        ...migrated,
        ...preset,
        target: { ...migrated.target, ...preset.target },
        params: { ...migrated.params, ...preset.params },
      };
    }
    await this.writeJson(path, preset);
  }

  async writeBackup(path: string, value: unknown): Promise<void> {
    await this.writeJson(`${path}.backup`, value);
  }
}
