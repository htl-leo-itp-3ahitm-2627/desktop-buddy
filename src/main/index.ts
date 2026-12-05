import { join } from "node:path";
import { app, BrowserWindow } from "electron";

function createWindow(): void {
  const window = new BrowserWindow({
    title: "Luna",
    width: 360,
    height: 360,
    backgroundColor: "#f7f4ed",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());

  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  const load =
    !app.isPackaged && devServerUrl
      ? window.loadURL(devServerUrl)
      : window.loadFile(join(__dirname, "../renderer/index.html"));

  void load.catch((error: unknown) => {
    console.error("Could not load the Luna window.", error);
    app.exit(1);
  });
}

void app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
