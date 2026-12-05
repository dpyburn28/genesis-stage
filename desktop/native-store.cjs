const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

class NativeStore {
  constructor() {
    this.roots = new Map();
    this.writers = new Map();
  }

  async addRoot(selectedPath) {
    const root = await fs.realpath(selectedPath);
    if (!(await fs.stat(root)).isDirectory()) throw new Error("Project folder is not a directory");
    const id = randomUUID();
    this.roots.set(id, root);
    return id;
  }

  async resolve(id, relative, allowMissing = false) {
    const root = this.roots.get(id);
    if (!root) throw new Error("Unknown project folder");
    if (typeof relative !== "string" || relative.includes("\\") || relative.includes("\0")) {
      throw new Error("Invalid project path");
    }
    const parts = relative === "" ? [] : relative.split("/");
    if (parts.some((part) => !part || part === "." || part === "..")) {
      throw new Error("Invalid project path");
    }
    let current = root;
    for (let i = 0; i < parts.length; i++) {
      current = path.join(current, parts[i]);
      try {
        const stat = await fs.lstat(current);
        if (stat.isSymbolicLink()) throw new Error("Symbolic links are not allowed in project paths");
        if (i < parts.length - 1 && !stat.isDirectory()) throw new Error("Project path is not a directory");
      } catch (error) {
        if (allowMissing && i === parts.length - 1 && error.code === "ENOENT") return current;
        throw error;
      }
    }
    return current;
  }

  async directory(id, relative, create) {
    const target = await this.resolve(id, relative, Boolean(create));
    if (create) {
      try { await fs.mkdir(target); }
      catch (error) { if (error.code !== "EEXIST") throw error; }
    }
    const checked = await this.resolve(id, relative);
    if (!(await fs.lstat(checked)).isDirectory()) throw new Error("Project path is not a directory");
  }

  async file(id, relative, create) {
    const target = await this.resolve(id, relative, Boolean(create));
    if (create) {
      try {
        const handle = await fs.open(target, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
        await handle.close();
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    }
    const checked = await this.resolve(id, relative);
    if (!(await fs.lstat(checked)).isFile()) throw new Error("Project path is not a file");
  }

  /** @returns {Promise<Array<{ name: string; kind: "file" | "directory" }>>} */
  async entries(id, relative) {
    const target = await this.resolve(id, relative);
    const entries = await fs.readdir(target, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() || entry.isDirectory())
      .map((entry) => ({ name: entry.name, kind: entry.isDirectory() ? "directory" : "file" }));
  }

  async read(id, relative) {
    const target = await this.resolve(id, relative);
    const file = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    try { return await file.readFile(); }
    finally { await file.close(); }
  }

  async remove(id, relative) {
    if (!relative) throw new Error("Cannot remove the project folder");
    const target = await this.resolve(id, relative);
    if (!(await fs.lstat(target)).isFile()) throw new Error("Project path is not a file");
    await fs.unlink(target);
  }

  async createWritable(id, relative) {
    const target = await this.resolve(id, relative);
    if (!(await fs.lstat(target)).isFile()) throw new Error("Project path is not a file");
    const temporary = path.join(path.dirname(target), `.gen-stage-${randomUUID()}.tmp`);
    const file = await fs.open(temporary, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
    const writer = randomUUID();
    this.writers.set(writer, { id, relative, target, temporary, file });
    return writer;
  }

  async write(writer, position, data) {
    const entry = this.writers.get(writer);
    if (!entry) throw new Error("Unknown project writer");
    if (!Number.isSafeInteger(position) || position < 0 || !(data instanceof Uint8Array) || data.byteLength > 4 * 1024 * 1024) {
      throw new Error("Invalid project write");
    }
    let written = 0;
    while (written < data.byteLength) {
      const result = await entry.file.write(data, written, data.byteLength - written, position + written);
      if (!result.bytesWritten) throw new Error("Project write made no progress");
      written += result.bytesWritten;
    }
  }

  async close(writer) {
    const entry = this.writers.get(writer);
    if (!entry) throw new Error("Unknown project writer");
    await entry.file.close();
    entry.file = undefined;
    await this.resolve(entry.id, entry.relative);
    await fs.rename(entry.temporary, entry.target);
    this.writers.delete(writer);
  }

  async abort(writer) {
    const entry = this.writers.get(writer);
    if (!entry) return;
    const errors = [];
    if (entry.file) {
      try { await entry.file.close(); } catch (error) { errors.push(error); }
    }
    try { await fs.unlink(entry.temporary); } catch (error) { if (error.code !== "ENOENT") errors.push(error); }
    if (errors.length) throw new AggregateError(errors, "Could not remove temporary project file");
    this.writers.delete(writer);
  }

  async dispose() {
    const results = await Promise.allSettled([...this.writers.keys()].map((writer) => this.abort(writer)));
    const errors = results.filter((result) => result.status === "rejected").map((result) => result.reason);
    if (errors.length) throw new AggregateError(errors, "Could not clean up temporary project files");
  }
}

module.exports = { NativeStore };
