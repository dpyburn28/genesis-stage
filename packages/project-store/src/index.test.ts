import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserProjectStore } from "./index";
import type { OfflineTakeFile } from "@gen-stage/contract";

function offlineRecord(path: string): OfflineTakeFile {
  const id = path.slice("takes/".length, -".webm".length);
  return {
    format: "take", version: 2, id, mode: "offline", deterministic: true,
    performance: { composition: "base", score: "score" }, seed: 1,
    output: { file: path, size: [1920, 1080], fps: 60, mimeType: "video/webm;codecs=vp9,opus", duration: 30 },
    environment: { packages: {}, three: "0.180.0" },
    inputs: {
      composition: { format: "composition", version: 1, id: "base", title: "Base", seed: 1,
        stage: { size: [1920, 1080], fps: 60, background: "#000000" }, elements: [] },
      score: { format: "score", version: 1, id: "score", base: { composition: "base" }, duration: 30, tracks: [], cues: [] },
      variations: [], presets: [],
    },
    camera: { position: [0, 0, 1], quaternion: [0, 0, 0, 1], up: [0, 1, 0],
      fov: 60, aspect: 16 / 9, near: 0.1, far: 100, zoom: 1 },
  };
}

type MemoryEntry = MemoryDirectory | MemoryFile;

class MemoryFile {
  readonly kind = "file";
  readonly name: string;
  value: string | Blob;

  constructor(name: string, value = "") {
    this.name = name;
    this.value = value;
  }

  async getFile(): Promise<File> {
    return new File([this.value], this.name);
  }

  async createWritable(): Promise<{
    write(value: string | Blob | { type: "write"; position: number; data: Uint8Array<ArrayBuffer> }): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
  }> {
    let value = this.value;
    return {
      write: async (next) => {
        if (typeof next === "string" || next instanceof Blob) {
          value = next;
        } else {
          const previous = new Uint8Array(await new Blob([value]).arrayBuffer());
          const bytes = new Uint8Array(Math.max(previous.length, next.position + next.data.length));
          bytes.set(previous);
          bytes.set(next.data, next.position);
          value = new Blob([bytes]);
        }
      },
      close: async () => { this.value = value; },
      abort: async () => {},
    };
  }
}

class MemoryDirectory {
  readonly kind = "directory";
  readonly name: string;
  private readonly children = new Map<string, MemoryEntry>();

  constructor(name: string) {
    this.name = name;
  }

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<MemoryDirectory> {
    let entry = this.children.get(name);
    if (!entry && options?.create) {
      entry = new MemoryDirectory(name);
      this.children.set(name, entry);
    }
    if (!entry) throw new DOMException("Directory does not exist", "NotFoundError");
    if (entry.kind !== "directory") throw new DOMException("Not a directory", "TypeMismatchError");
    return entry;
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<MemoryFile> {
    let entry = this.children.get(name);
    if (!entry && options?.create) {
      entry = new MemoryFile(name);
      this.children.set(name, entry);
    }
    if (!entry) throw new DOMException("File does not exist", "NotFoundError");
    if (entry.kind !== "file") throw new DOMException("Not a file", "TypeMismatchError");
    return entry;
  }

  async *entries(): AsyncIterable<[string, MemoryEntry]> {
    yield* this.children.entries();
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.children.delete(name)) throw new DOMException("File does not exist", "NotFoundError");
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("BrowserProjectStore", () => {
  it("round-trips validated scores and preserves unknown fields", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const score = {
      format: "score" as const, version: 1 as const, id: "test", base: { composition: "base" },
      duration: 10, tracks: [], cues: [], future: { data: 1 },
    };
    await store.saveScore(score);
    const loaded = await store.readScore("test");
    expect(loaded).toEqual(score);
    delete loaded.future;
    await store.saveScore({ ...loaded, duration: 20 });
    expect(await store.readScore("test")).toMatchObject({ duration: 20, future: { data: 1 } });
    await expect(store.readScore("../test")).rejects.toThrow("single file name");
    await expect(store.saveScore({ ...score, duration: 0 })).rejects.toThrow("duration");
  });

  it("explains which browsers support project folder access", async () => {
    vi.stubGlobal("window", {});
    await expect(new BrowserProjectStore().openProject()).rejects.toThrow("Chrome or Edge");
  });

  it("lists project JSON files and writes binary takes", async () => {
    const root = new MemoryDirectory("project");
    const showDirectoryPicker = vi.fn(async () => root);
    vi.stubGlobal("window", { showDirectoryPicker });
    const store = new BrowserProjectStore();

    await store.openProject();
    expect(showDirectoryPicker).toHaveBeenCalledWith({ mode: "readwrite" });
    expect(await store.listJson("compositions")).toEqual([]);
    await store.writeJson("compositions/meadow.json", { id: "meadow" });
    await store.writeBlob("takes/take-1.webm", new Blob(["video"]));

    expect(await store.listJson("compositions")).toEqual(["meadow"]);
    const take = await root.getDirectoryHandle("takes");
    const file = await take.getFileHandle("take-1.webm");
    expect(await (await file.getFile()).text()).toBe("video");
  });

  it("round-trips binary project assets and reports missing files", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const bytes = new Uint8Array([0, 0xff, 0xc3, 0x28, 0x80, 10]);
    await store.writeBlob("assets/audio/track.bin", new Blob([bytes]));
    expect(new Uint8Array(await (await store.readBlob("assets/audio/track.bin")).arrayBuffer())).toEqual(bytes);
    await expect(store.readBlob("assets/audio/missing.bin")).rejects.toMatchObject({ name: "NotFoundError" });
  });

  it("writes a seekable take and commits only after the stream closes", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const take = await store.createTakeWriter();
    const writer = take.stream.getWriter();
    await writer.write({ type: "write", position: 0, data: new Uint8Array([1, 2, 3]) });
    await writer.write({ type: "write", position: 1, data: new Uint8Array([9]) });
    await expect(take.commit()).rejects.toThrow("not been closed");
    await writer.close();
    await take.commit();
    const directory = await root.getDirectoryHandle("takes");
    const file = await directory.getFileHandle(take.path.split("/")[1]);
    expect(await (await file.getFile()).text()).toBe("\u0001\t\u0003");
    await expect(take.abort()).rejects.toThrow("committed");
  });

  it("removes a canceled partial take", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const take = await store.createTakeWriter();
    const writer = take.stream.getWriter();
    await writer.write({ type: "write", position: 0, data: new Uint8Array([1, 2, 3]) });
    await writer.close();
    await take.abort();
    const directory = await root.getDirectoryHandle("takes");
    await expect(directory.getFileHandle(take.path.split("/")[1])).rejects.toThrow();
    await take.abort();
  });

  it("does not overwrite an existing take when a generated name collides", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    await store.writeBlob("takes/take-existing.webm", new Blob(["original"]));
    vi.stubGlobal("crypto", { randomUUID: () => "existing" });
    await expect(store.createTakeWriter()).rejects.toThrow("already exists");
    const directory = await root.getDirectoryHandle("takes");
    const file = await directory.getFileHandle("take-existing.webm");
    expect(await (await file.getFile()).text()).toBe("original");
  });

  it("writes a matching record only after its video commits and rejects collisions", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const take = await store.createTakeWriter();
    const record = offlineRecord(take.path);
    await expect(take.saveRecord(record)).rejects.toThrow("before the take is committed");
    await take.stream.getWriter().close();
    await take.commit();
    await expect(take.saveRecord({ ...record, id: "different" })).rejects.toThrow("does not match");
    await take.saveRecord(record);
    expect(await store.readJson(`takes/${record.id}.json`)).toEqual(record);
    await expect(take.saveRecord(record)).rejects.toThrow("already exists");
  });

  it("removes a failed record placeholder but preserves the committed video", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const take = await store.createTakeWriter();
    await take.stream.getWriter().close();
    await take.commit();
    vi.spyOn(MemoryFile.prototype, "createWritable").mockResolvedValueOnce({
      write: async () => { throw new Error("record write failed"); },
      close: async () => {},
      abort: async () => {},
    });
    const record = offlineRecord(take.path);
    await expect(take.saveRecord(record)).rejects.toThrow("record write failed");
    const directory = await root.getDirectoryHandle("takes");
    await expect(directory.getFileHandle(`${record.id}.json`)).rejects.toThrow();
    await expect(directory.getFileHandle(`${record.id}.webm`)).resolves.toBeDefined();
  });

  it("does not create video when a take record already uses its generated id", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    await store.writeJson("takes/take-existing.json", { old: true });
    vi.stubGlobal("crypto", { randomUUID: () => "existing" });
    await expect(store.createTakeWriter()).rejects.toThrow("already exists");
    expect(await store.readJson("takes/take-existing.json")).toEqual({ old: true });
  });

  it("reports a failure to remove a partial take", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const take = await store.createTakeWriter();
    const directory = await root.getDirectoryHandle("takes");
    vi.spyOn(directory, "removeEntry").mockRejectedValue(new Error("remove failed"));
    await expect(take.abort()).rejects.toMatchObject({
      errors: [expect.objectContaining({ message: "remove failed" })],
    });
  });

  it("surfaces write failures and can remove the partial take", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    vi.spyOn(MemoryFile.prototype, "createWritable").mockResolvedValueOnce({
      write: async () => { throw new Error("disk full"); },
      close: async () => {},
      abort: async () => {},
    });
    const take = await store.createTakeWriter();
    const writer = take.stream.getWriter();
    await expect(writer.write({ type: "write", position: 0, data: new Uint8Array([1]) }))
      .rejects.toThrow("disk full");
    await take.abort();
    const directory = await root.getDirectoryHandle("takes");
    await expect(directory.getFileHandle(take.path.split("/")[1])).rejects.toThrow();
  });

  it("aborts a failed ordinary project write", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const abort = vi.fn(async () => {});
    vi.spyOn(MemoryFile.prototype, "createWritable").mockResolvedValueOnce({
      write: async () => { throw new Error("disk full"); },
      close: async () => {},
      abort,
    });
    await expect(store.writeJson("compositions/failure.json", {})).rejects.toThrow("disk full");
    expect(abort).toHaveBeenCalledOnce();
  });

  it("explains picker aborts without assuming the selection was canceled", async () => {
    const root = new MemoryDirectory("current");
    const showDirectoryPicker = vi.fn()
      .mockResolvedValueOnce(root)
      .mockRejectedValueOnce(new DOMException("Aborted", "AbortError"));
    vi.stubGlobal("window", {
      showDirectoryPicker,
    });
    const store = new BrowserProjectStore();
    await store.openProject();

    await expect(store.openProject()).rejects.toThrow(
      "The selection may have been canceled, blocked by the browser, or denied permission",
    );
    await store.writeJson("compositions/kept.json", { id: "kept" });
    expect(await store.listJson("compositions")).toEqual(["kept"]);
  });

  it("preserves the current project if initialization of a selected folder fails", async () => {
    const current = new MemoryDirectory("current");
    const next = new MemoryDirectory("next");
    const projectFile = await next.getFileHandle("project.json", { create: true });
    vi.spyOn(projectFile, "getFile").mockRejectedValue(new DOMException("Read aborted", "AbortError"));
    const showDirectoryPicker = vi.fn().mockResolvedValueOnce(current).mockResolvedValueOnce(next);
    vi.stubGlobal("window", { showDirectoryPicker });
    const store = new BrowserProjectStore();
    await store.openProject();

    await expect(store.openProject()).rejects.toThrow("Read aborted");
    await store.writeJson("compositions/kept.json", { id: "kept" });
    expect(await store.listJson("compositions")).toEqual(["kept"]);
    await expect(next.getDirectoryHandle("compositions")).rejects.toThrow();
  });

  it("does not treat invalid project JSON as a missing project", async () => {
    const root = new MemoryDirectory("project");
    await root.getFileHandle("project.json", { create: true }).then(async (file) => {
      const writable = await file.createWritable();
      await writable.write("{invalid");
      await writable.close();
    });
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();

    await expect(store.openProject()).rejects.toThrow();
    const projectFile = await root.getFileHandle("project.json");
    expect(await (await projectFile.getFile()).text()).toBe("{invalid");
  });

  it("migrates a legacy preset when read without overwriting the original", async () => {
    const root = new MemoryDirectory("project");
    const directory = await root.getDirectoryHandle("presets", { create: true });
    const file = await directory.getFileHandle("grass.json", { create: true });
    const original = JSON.stringify({
      format: "preset", version: 1, id: "grass", target: { definition: "grass", apiVersion: 0 },
      params: { count: 10, futureParam: 5 }, extra: "kept",
    });
    const writable = await file.createWritable();
    await writable.write(original);
    await writable.close();
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    expect(await store.readJson("presets/grass.json")).toMatchObject({
      version: 2, target: { definition: "grass", apiVersion: 1 }, extra: "kept",
    });
    expect(await (await file.getFile()).text()).toBe(original);
  });

  it("backs up an existing legacy preset and preserves unknown data when saving", async () => {
    const root = new MemoryDirectory("project");
    vi.stubGlobal("window", { showDirectoryPicker: async () => root });
    const store = new BrowserProjectStore();
    await store.openProject();
    const path = "presets/generators/grass/old.json";
    const original = {
      format: "preset", version: 1, id: "old", title: "Old",
      target: { definition: "grass", apiVersion: 0, custom: "kept" },
      params: { count: 10, futureParam: 5 }, extra: "kept",
    };
    await store.writeJson(path, original);
    await store.savePreset("grass", {
      format: "preset", version: 2, id: "old", title: "Updated",
      target: { definition: "grass", apiVersion: 1 }, params: { count: 20 },
    });
    const directory = await root.getDirectoryHandle("presets");
    const generators = await directory.getDirectoryHandle("generators");
    const grass = await generators.getDirectoryHandle("grass");
    const backup = await grass.getFileHandle("old.json.backup");
    expect(JSON.parse(await (await backup.getFile()).text())).toEqual(original);
    expect(await store.readJson(path)).toMatchObject({
      version: 2, title: "Updated", target: { apiVersion: 1, custom: "kept" },
      params: { count: 20, futureParam: 5 }, extra: "kept",
    });
  });
});
