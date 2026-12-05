const { app, BrowserWindow, dialog, ipcMain, protocol, session } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { NativeStore } = require("./native-store.cjs");

protocol.registerSchemesAsPrivileged([{
  scheme: "genstage",
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}]);

const store = new NativeStore();
let window;
let quitting = false;

async function serve(request) {
  const url = new URL(request.url);
  if (url.hostname !== "studio") return new Response("Not found", { status: 404 });
  const root = path.join(app.getAppPath(), "apps", "studio", "dist");
  let relative;
  try { relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname); }
  catch { return new Response("Invalid path", { status: 400 }); }
  const target = path.resolve(root, `.${relative}`);
  if (!target.startsWith(`${root}${path.sep}`)) return new Response("Forbidden", { status: 403 });
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
  try {
    const bytes = await fs.readFile(target);
    return new Response(bytes, { headers: {
      "Content-Type": types[path.extname(target)] || "application/octet-stream",
      "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error.code === "ENOENT") return new Response("Not found", { status: 404 });
    console.error("Could not load studio asset:", error);
    return new Response("Could not load studio asset", { status: 500 });
  }
}

app.whenReady().then(async () => {
  protocol.handle("genstage", serve);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  /** @type {import("./ipc-types").ProjectOperationMap} */
  const operations = {
    async select() {
      const result = await dialog.showOpenDialog(window, { properties: ["openDirectory", "createDirectory"] });
      if (result.canceled || !result.filePaths[0]) {
        const error = /** @type {Error & { code?: string }} */ (new Error("Project folder selection canceled"));
        error.code = "ABORT";
        throw error;
      }
      return store.addRoot(result.filePaths[0]);
    },
    directory: (...args) => store.directory(...args),
    file: (...args) => store.file(...args),
    entries: (...args) => store.entries(...args),
    read: (...args) => store.read(...args),
    remove: (...args) => store.remove(...args),
    createWritable: (...args) => store.createWritable(...args),
    write: (...args) => store.write(...args),
    close: (...args) => store.close(...args),
    abort: (...args) => store.abort(...args),
  };
  ipcMain.handle("project:operation", async (event, name, args) => {
    if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame
      || event.senderFrame.url !== "genstage://studio/") {
      return { ok: false, message: "Unauthorized project request" };
    }
    if (typeof name !== "string" || !Object.hasOwn(operations, name) || !Array.isArray(args)) {
      return { ok: false, message: "Invalid project operation" };
    }
    try {
      return { ok: true, value: await operations[name](...args) };
    } catch (error) {
      console.error(`Project operation ${name} failed:`, error);
      return { ok: false, code: error.code, message: error.message || String(error) };
    }
  });

  function createWindow() {
    window = new BrowserWindow({
      width: 1440, height: 900, minWidth: 800, minHeight: 600, title: "Gen-Stage",
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false,
      },
    });
    window.setMenuBarVisibility(false);
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event, url) => {
      if (url !== "genstage://studio/") event.preventDefault();
    });
    window.loadURL("genstage://studio/").catch((error) => {
      console.error("Could not load the studio:", error);
      dialog.showErrorBox("Could not load the studio", String(error));
    });
  }
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}).catch((error) => {
  console.error("Could not start Gen-Stage:", error);
  dialog.showErrorBox("Could not start Gen-Stage", String(error));
  app.quit();
});

app.on("window-all-closed", () => app.quit());
app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  store.dispose().catch((error) => {
    console.error("Could not clean up temporary project files:", error);
    dialog.showErrorBox("Project cleanup failed", String(error));
  }).finally(() => app.quit());
});
