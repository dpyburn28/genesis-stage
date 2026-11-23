const { contextBridge, ipcRenderer } = require("electron");

const request = (name, ...args) => ipcRenderer.invoke("project:operation", name, args);

contextBridge.exposeInMainWorld("genStageDesktop", {
  select: () => request("select"),
  directory: (root, path, create) => request("directory", root, path, create),
  file: (root, path, create) => request("file", root, path, create),
  entries: (root, path) => request("entries", root, path),
  read: (root, path) => request("read", root, path),
  remove: (root, path) => request("remove", root, path),
  createWritable: (root, path) => request("createWritable", root, path),
  write: (writer, position, data) => request("write", writer, position, data),
  close: (writer) => request("close", writer),
  abort: (writer) => request("abort", writer),
});
