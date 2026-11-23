import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { createProjectStore } from "../examples/cube/src/desktop-store";

const { NativeStore } = createRequire(import.meta.url)("./native-store.cjs");
let directory: string;
let native: InstanceType<typeof NativeStore>;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "gen-stage-desktop-test-"));
  native = new NativeStore();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await native.dispose();
  await rm(directory, { recursive: true, force: true });
});

async function desktopStore() {
  const root = await native.addRoot(directory);
  const invoke = async (operation: (...args: unknown[]) => Promise<unknown>, ...args: unknown[]) => {
    try { return { ok: true, value: await operation(...args) }; }
    catch (error) {
      if (error instanceof Error) {
        return { ok: false, code: "code" in error ? error.code : undefined, message: error.message };
      }
      return { ok: false, message: String(error) };
    }
  };
  vi.stubGlobal("window", { genStageDesktop: {
    select: async () => ({ ok: true, value: root }),
    directory: (...args: unknown[]) => invoke(native.directory.bind(native), ...args),
    file: (...args: unknown[]) => invoke(native.file.bind(native), ...args),
    entries: (...args: unknown[]) => invoke(native.entries.bind(native), ...args),
    read: (...args: unknown[]) => invoke(native.read.bind(native), ...args),
    remove: (...args: unknown[]) => invoke(native.remove.bind(native), ...args),
    createWritable: (...args: unknown[]) => invoke(native.createWritable.bind(native), ...args),
    write: (...args: unknown[]) => invoke(native.write.bind(native), ...args),
    close: (...args: unknown[]) => invoke(native.close.bind(native), ...args),
    abort: (...args: unknown[]) => invoke(native.abort.bind(native), ...args),
  } });
  const store = createProjectStore();
  await store.openProject();
  return store;
}

describe("native project storage", () => {
  it("reports picker cancellation through the isolated bridge", async () => {
    vi.stubGlobal("window", { genStageDesktop: {
      select: async () => ({ ok: false, code: "ABORT", message: "Canceled" }),
    } });
    await expect(createProjectStore().openProject()).rejects.toThrow("Project folder selection canceled.");
  });

  it("uses the same project and score format and streams seekable takes", async () => {
    const store = await desktopStore();
    const score = {
      format: "score" as const, version: 1 as const, id: "test", base: { composition: "base" },
      duration: 10, tracks: [], cues: [], future: { retained: true },
    };
    await store.saveScore(score);
    await store.saveScore({ ...score, duration: 20 });
    expect(await store.readScore("test")).toMatchObject({ duration: 20, future: { retained: true } });
    expect(await store.listJson("scores")).toEqual(["test"]);
    const take = await store.createTakeWriter();
    const writer = take.stream.getWriter();
    await writer.write({ type: "write", position: 0, data: new Uint8Array([1, 2, 3]) });
    await writer.write({ type: "write", position: 1, data: new Uint8Array([9]) });
    await writer.close();
    await take.commit();
    expect([...await readFile(join(directory, take.path))]).toEqual([1, 9, 3]);
    await store.writeBlob("takes/live.webm", new Blob([new Uint8Array(4 * 1024 * 1024 + 1).fill(42)]));
    expect((await readFile(join(directory, "takes/live.webm"))).length).toBe(4 * 1024 * 1024 + 1);
  });

  it("removes canceled takes and keeps existing files intact on abort", async () => {
    const store = await desktopStore();
    const take = await store.createTakeWriter();
    const writer = take.stream.getWriter();
    await writer.write({ type: "write", position: 0, data: new Uint8Array([1]) });
    await writer.close();
    await take.abort();
    expect(await readdir(join(directory, "takes"))).toEqual([]);
    await writeFile(join(directory, "project.json"), "original");
    const root = await native.addRoot(directory);
    const output = await native.createWritable(root, "project.json");
    await native.write(output, 0, new Uint8Array([7]));
    await native.abort(output);
    expect(await readFile(join(directory, "project.json"), "utf8")).toBe("original");
  });

  it("round-trips binary assets without text decoding", async () => {
    const store = await desktopStore();
    const bytes = new Uint8Array(4 * 1024 * 1024 + 3);
    bytes.set([0, 255, 195, 40, 128], 0);
    bytes.set([0, 254, 255], bytes.length - 3);
    await store.writeBlob("assets/audio/track.bin", new Blob([bytes]));
    const actual = Buffer.from(await (await store.readBlob("assets/audio/track.bin")).arrayBuffer());
    expect(actual.equals(Buffer.from(bytes))).toBe(true);
    await store.writeBlob("assets/audio/empty.bin", new Blob([]));
    expect((await store.readBlob("assets/audio/empty.bin")).size).toBe(0);
    await expect(store.readBlob("assets/audio/missing.bin")).rejects.toMatchObject({ name: "NotFoundError" });
  });

  it("rejects traversal, symlinks, and invalid writes", async () => {
    const root = await native.addRoot(directory);
    await symlink(tmpdir(), join(directory, "outside"));
    await expect(native.file(root, "../escape", true)).rejects.toThrow("Invalid project path");
    await expect(native.directory(root, "outside", false)).rejects.toThrow("Symbolic links");
    await expect(native.read(root, "outside/file")).rejects.toThrow("Symbolic links");
    await native.file(root, "file.json", true);
    const writer = await native.createWritable(root, "file.json");
    await expect(native.write(writer, -1, new Uint8Array([1]))).rejects.toThrow("Invalid project write");
    await native.abort(writer);
  });

  it("surfaces a disk write failure and removes a partial take", async () => {
    const store = await desktopStore();
    const take = await store.createTakeWriter();
    vi.spyOn(native, "write").mockRejectedValueOnce(Object.assign(new Error("No space left on device"), { code: "ENOSPC" }));
    const writer = take.stream.getWriter();
    await expect(writer.write({ type: "write", position: 0, data: new Uint8Array([1]) }))
      .rejects.toThrow("No space left on device");
    await take.abort();
    expect(await readdir(join(directory, "takes"))).toEqual([]);
  });
});
