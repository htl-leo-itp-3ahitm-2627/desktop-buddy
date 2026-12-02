import { afterEach, beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  input: vi.fn(),
  password: vi.fn(),
  readConfig: vi.fn(),
  saveConfig: vi.fn(),
  entry: vi.fn(),
  readPassword: vi.fn(),
  setPassword: vi.fn(),
  deletePassword: vi.fn(),
  call: vi.fn(),
  connect: vi.fn(),
  transport: vi.fn(),
  client: vi.fn(),
}));
vi.mock("@inquirer/prompts", () => ({
  input: mocks.input,
  password: mocks.password,
}));
vi.mock("./config.js", async (original) => ({
  ...(await original<typeof import("./config.js")>()),
  configDir: "/test/config",
  readConfig: mocks.readConfig,
  saveConfig: mocks.saveConfig,
}));
vi.mock("./secrets.js", () => ({
  credentialEntry: mocks.entry,
  readPassword: mocks.readPassword,
}));
vi.mock("./moodle.js", () => ({
  MoodleClient: class {
    constructor(...args: unknown[]) {
      mocks.client(...args);
    }
    call = mocks.call;
  },
}));
vi.mock("./server.js", () => ({
  createServer: () => ({ connect: mocks.connect }),
}));
vi.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
  StdioServerTransport: class {
    constructor() {
      mocks.transport();
    }
  },
}));
const config = {
  url: "https://example.org",
  username: "alice",
  service: "mobile",
};
const argv = [...process.argv];
const exitCode = process.exitCode;
const ttyDescriptor = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");
function setTTY(value: boolean) {
  Object.defineProperty(process.stdin, "isTTY", { configurable: true, value });
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.argv = ["node", "cli"];
  setTTY(true);
  mocks.input
    .mockResolvedValueOnce(config.url)
    .mockResolvedValueOnce(config.username)
    .mockResolvedValueOnce(config.service);
  mocks.password.mockResolvedValue("secret");
  mocks.readConfig.mockResolvedValue(config);
  mocks.entry.mockReturnValue({
    setPassword: mocks.setPassword,
    deletePassword: mocks.deletePassword,
  });
  mocks.readPassword.mockReturnValue("stored-secret");
  mocks.call.mockResolvedValue({});
  mocks.connect.mockResolvedValue(undefined);
  process.exitCode = undefined;
});
afterEach(() => {
  vi.restoreAllMocks();
  if (ttyDescriptor)
    Object.defineProperty(process.stdin, "isTTY", ttyDescriptor);
  else Reflect.deleteProperty(process.stdin, "isTTY");
  process.argv = argv;
  process.exitCode = exitCode;
});
async function run(command?: string) {
  if (command) process.argv.push(command);
  await import("./cli.js");
  await vi.waitFor(() => {
    expect(
      mocks.connect.mock.calls.length +
        vi.mocked(console.error).mock.calls.length,
    ).toBeGreaterThan(0);
  });
}
test("configure validates before saving password and configuration", async () => {
  await run("configure");
  expect(console.error).toHaveBeenCalledWith(
    expect.stringMatching(
      /^Add to Codex CLI: codex mcp add moodle.* -- node '.*\/dist\/cli\.js'$/,
    ),
  );
  expect(mocks.client).toHaveBeenCalledWith(config, expect.any(Function));
  expect(mocks.client.mock.calls[0]?.[1]()).toBe("secret");
  expect(mocks.call).toHaveBeenCalledWith("core_webservice_get_site_info");
  expect(mocks.setPassword).toHaveBeenCalledWith("secret");
  expect(mocks.saveConfig).toHaveBeenCalledWith(config);
  expect(mocks.call.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.setPassword.mock.invocationCallOrder[0] ?? 0,
  );
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("Connected."),
  );
});
test.each([
  ["non-interactive", () => setTTY(false), "interactive terminal"],
  [
    "empty password",
    () => mocks.password.mockResolvedValue(""),
    "must not be empty",
  ],
  [
    "login failure",
    () => mocks.call.mockRejectedValue(new Error("Login failed")),
    "Login failed",
  ],
  [
    "wallet failure",
    () =>
      mocks.setPassword.mockImplementation(() => {
        throw new Error("sensitive");
      }),
    "Could not save password",
  ],
  [
    "config failure",
    () =>
      mocks.saveConfig.mockRejectedValue(
        new Error("Cannot write configuration"),
      ),
    "Cannot write configuration",
  ],
] as const)("configure handles %s", async (_name, setup, message) => {
  setup();
  await run("configure");
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(message));
  expect(process.exitCode).toBe(1);
  if (_name !== "config failure")
    expect(mocks.saveConfig).not.toHaveBeenCalled();
});
test("forget deletes the configured credential", async () => {
  await run("forget");
  expect(mocks.entry).toHaveBeenCalledWith(config);
  expect(mocks.deletePassword).toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith("Stored password deleted.");
});
test("forget reports storage errors", async () => {
  mocks.deletePassword.mockImplementation(() => {
    throw new Error("sensitive");
  });
  await run("forget");
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("Could not delete stored password"),
  );
  expect(process.exitCode).toBe(1);
});
test.each([undefined, "serve"])(
  "serve connects stdio (command: %s)",
  async (command) => {
    await run(command);
    expect(mocks.transport).toHaveBeenCalled();
    expect(mocks.connect).toHaveBeenCalled();
    expect(mocks.client.mock.calls[0]?.[1]()).toBe("stored-secret");
    expect(mocks.call).toHaveBeenCalledWith("core_webservice_get_site_info");
    expect(console.error).toHaveBeenCalledWith("Moodle MCP ready.");
    expect(mocks.readPassword).toHaveBeenCalledWith(config);
  },
);
test("unknown commands report usage", async () => {
  await run("invalid");
  expect(console.error).toHaveBeenCalledWith(
    "Usage: moodle-mcp [serve|configure|forget]",
  );
  expect(process.exitCode).toBe(1);
});
test("non-Error failures use a generic message", async () => {
  mocks.readConfig.mockRejectedValue("sensitive");
  await run("serve");
  expect(console.error).toHaveBeenCalledWith("Moodle MCP failed.");
  expect(process.exitCode).toBe(1);
});
