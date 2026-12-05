import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const electron = vi.hoisted(() => {
  const window = {
    loadFile: vi.fn<(file: string) => Promise<void>>(),
    loadURL: vi.fn<(url: string) => Promise<void>>(),
    webContents: {
      on: vi.fn<
        (
          event: string,
          listener: (event: { preventDefault: () => void }) => void,
        ) => void
      >(),
      setWindowOpenHandler:
        vi.fn<(handler: () => { action: string }) => void>(),
    },
  };
  const BrowserWindow = Object.assign(
    vi.fn(
      class {
        loadFile = window.loadFile;
        loadURL = window.loadURL;
        webContents = window.webContents;
      },
    ),
    { getAllWindows: vi.fn<() => (typeof window)[]>() },
  );

  return {
    app: {
      exit: vi.fn(),
      isPackaged: false,
      on: vi.fn<(event: string, listener: () => void) => void>(),
      quit: vi.fn(),
      whenReady: vi.fn<() => Promise<void>>(),
    },
    BrowserWindow,
    window,
  };
});

vi.mock("electron", () => ({
  app: electron.app,
  BrowserWindow: electron.BrowserWindow,
}));

const { app, BrowserWindow, window } = electron;
const developmentUrl = "http://localhost:5173";
const originalPlatform = process.platform;

function emitAppEvent(event: string) {
  const registration = app.on.mock.calls.find(([name]) => name === event);
  if (!registration) {
    throw new Error(`Electron listener was not registered for ${event}.`);
  }
  registration[1]();
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("ELECTRON_RENDERER_URL", undefined);
  app.isPackaged = false;
  app.whenReady.mockResolvedValue(undefined);
  BrowserWindow.getAllWindows.mockReturnValue([]);
  window.loadFile.mockResolvedValue(undefined);
  window.loadURL.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  Object.defineProperty(process, "platform", { value: originalPlatform });
});

it("opens a sandboxed window with the development renderer once Electron is ready", async () => {
  vi.stubEnv("ELECTRON_RENDERER_URL", developmentUrl);
  const ready = Promise.withResolvers<void>();
  app.whenReady.mockReturnValue(ready.promise);

  await import("./index");
  expect(BrowserWindow).not.toHaveBeenCalled();

  ready.resolve();
  await ready.promise;

  expect(BrowserWindow).toHaveBeenCalledExactlyOnceWith({
    title: "Luna",
    width: 360,
    height: 360,
    backgroundColor: "#f7f4ed",
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  expect(window.loadURL).toHaveBeenCalledExactlyOnceWith(developmentUrl);
  expect(window.loadFile).not.toHaveBeenCalled();
});

it.each([
  { isPackaged: false, rendererUrl: undefined },
  { isPackaged: true, rendererUrl: developmentUrl },
])(
  "loads the built renderer when isPackaged=$isPackaged and the dev URL is $rendererUrl",
  async ({ isPackaged, rendererUrl }) => {
    app.isPackaged = isPackaged;
    vi.stubEnv("ELECTRON_RENDERER_URL", rendererUrl);

    await import("./index");

    expect(window.loadFile).toHaveBeenCalledExactlyOnceWith(
      join(import.meta.dirname, "../renderer/index.html"),
    );
    expect(window.loadURL).not.toHaveBeenCalled();
  },
);

it("blocks extra windows and renderer-initiated navigation", async () => {
  await import("./index");

  expect(window.webContents.setWindowOpenHandler).toHaveBeenCalledOnce();
  expect(window.webContents.setWindowOpenHandler.mock.lastCall?.[0]()).toEqual({
    action: "deny",
  });
  expect(window.webContents.on).toHaveBeenCalledWith(
    "will-navigate",
    expect.any(Function),
  );
  const preventDefault = vi.fn();
  window.webContents.on.mock.lastCall?.[1]({ preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
});

it("reopens Luna on activation when all windows are closed", async () => {
  await import("./index");
  BrowserWindow.getAllWindows.mockReturnValue([window]);
  emitAppEvent("activate");
  expect(BrowserWindow).toHaveBeenCalledOnce();

  BrowserWindow.getAllWindows.mockReturnValue([]);
  emitAppEvent("activate");
  expect(BrowserWindow).toHaveBeenCalledTimes(2);
});

it.each([
  { platform: "linux", quitCalls: 1 },
  { platform: "darwin", quitCalls: 0 },
])(
  "calls quit $quitCalls times when all windows close on $platform",
  async ({ platform, quitCalls }) => {
    Object.defineProperty(process, "platform", { value: platform });
    await import("./index");

    emitAppEvent("window-all-closed");

    expect(app.quit).toHaveBeenCalledTimes(quitCalls);
  },
);

it("reports a renderer load failure and exits with an error", async () => {
  const error = new Error("Renderer unavailable");
  const logError = vi.spyOn(console, "error").mockImplementation(() => {});
  window.loadFile.mockRejectedValue(error);

  await import("./index");

  await vi.waitFor(() => expect(app.exit).toHaveBeenCalledExactlyOnceWith(1));
  expect(logError).toHaveBeenCalledExactlyOnceWith(
    "Could not load the Luna window.",
    error,
  );
});
