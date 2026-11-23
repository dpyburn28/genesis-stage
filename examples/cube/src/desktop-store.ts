import { BrowserProjectStore, type DirectoryHandle, type FileHandleWithWritable } from "@gen-stage/project-store";

interface DesktopBridge {
  select(): Promise<string>;
  directory(root: string, path: string, create: boolean): Promise<void>;
  file(root: string, path: string, create: boolean): Promise<void>;
  entries(root: string, path: string): Promise<Array<{ name: string; kind: "file" | "directory" }>>;
  read(root: string, path: string): Promise<Uint8Array<ArrayBuffer>>;
  remove(root: string, path: string): Promise<void>;
  createWritable(root: string, path: string): Promise<string>;
  write(writer: string, position: number, data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(writer: string): Promise<void>;
  abort(writer: string): Promise<void>;
}

type BridgeResult<T> = { ok: true; value: T } | { ok: false; code?: string; message: string };
type RawDesktopBridge = {
  [K in keyof DesktopBridge]: (...args: Parameters<DesktopBridge[K]>) => Promise<BridgeResult<Awaited<ReturnType<DesktopBridge[K]>>>>;
};

declare global {
  interface Window { genStageDesktop?: RawDesktopBridge }
}

function unwrap<T>(result: BridgeResult<T>): T {
  if (result.ok) return result.value;
  if (result.code === "ENOENT") throw new DOMException(result.message, "NotFoundError");
  if (result.code === "ABORT") throw new DOMException(result.message, "AbortError");
  throw new Error(result.message);
}

function checkedBridge(raw: RawDesktopBridge): DesktopBridge {
  return {
    select: async () => unwrap(await raw.select()),
    directory: async (...args) => unwrap(await raw.directory(...args)),
    file: async (...args) => unwrap(await raw.file(...args)),
    entries: async (...args) => unwrap(await raw.entries(...args)),
    read: async (...args) => unwrap(await raw.read(...args)),
    remove: async (...args) => unwrap(await raw.remove(...args)),
    createWritable: async (...args) => unwrap(await raw.createWritable(...args)),
    write: async (...args) => unwrap(await raw.write(...args)),
    close: async (...args) => unwrap(await raw.close(...args)),
    abort: async (...args) => unwrap(await raw.abort(...args)),
  };
}

function childPath(parent: string, name: string): string {
  if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\\") || name.includes("\0")) {
    throw new Error("Invalid project file name");
  }
  return parent ? `${parent}/${name}` : name;
}

function desktopDirectory(bridge: DesktopBridge, root: string, path = "", name = "project"): DirectoryHandle {
  return {
    kind: "directory", name,
    async getDirectoryHandle(child, options) {
      const next = childPath(path, child);
      await bridge.directory(root, next, options?.create ?? false);
      return desktopDirectory(bridge, root, next, child);
    },
    async getFileHandle(child, options) {
      const next = childPath(path, child);
      await bridge.file(root, next, options?.create ?? false);
      return desktopFile(bridge, root, next, child);
    },
    async removeEntry(child) { await bridge.remove(root, childPath(path, child)); },
    async *entries() {
      for (const entry of await bridge.entries(root, path)) {
        const next = childPath(path, entry.name);
        yield [entry.name, entry.kind === "directory"
          ? desktopDirectory(bridge, root, next, entry.name)
          : desktopFile(bridge, root, next, entry.name)];
      }
    },
  };
}

function desktopFile(bridge: DesktopBridge, root: string, path: string, name: string): FileHandleWithWritable {
  return {
    kind: "file", name,
    async getFile() { return new File([await bridge.read(root, path)], name); },
    async createWritable() {
      const writer = await bridge.createWritable(root, path);
      let offset = 0;
      return {
        async write(value) {
          let data: Blob;
          if (typeof value === "string" || value instanceof Blob) data = new Blob([value]);
          else {
            offset = value.position;
            data = new Blob([value.data]);
          }
          const chunkSize = 4 * 1024 * 1024;
          for (let start = 0; start < data.size; start += chunkSize) {
            const chunk = new Uint8Array(await data.slice(start, start + chunkSize).arrayBuffer());
            await bridge.write(writer, offset, chunk);
            offset += chunk.byteLength;
          }
        },
        async close() { await bridge.close(writer); },
        async abort() { await bridge.abort(writer); },
      };
    },
  };
}

export function createProjectStore(): BrowserProjectStore {
  const raw = window.genStageDesktop;
  const bridge = raw && checkedBridge(raw);
  return bridge
    ? new BrowserProjectStore(async () => desktopDirectory(bridge, await bridge.select()))
    : new BrowserProjectStore();
}
