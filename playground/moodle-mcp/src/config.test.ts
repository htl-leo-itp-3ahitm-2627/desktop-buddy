import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("config roundtrip, private modes, missing and invalid configuration", async () => {
  const root = await mkdtemp(join(tmpdir(), "moodle-mcp-"));
  const dir = join(root, "config");
  vi.stubEnv("MOODLE_MCP_CONFIG_DIR", dir);
  vi.resetModules();
  const { configDir, readConfig, saveConfig } = await import("./config.js");
  const config = {
    url: "https://example.org",
    username: "alice",
    service: "mobile",
  };
  try {
    expect(configDir).toBe(dir);
    await expect(readConfig()).rejects.toThrow("Missing or invalid");
    await saveConfig(config);
    expect(await readConfig()).toEqual(config);
    expect(
      JSON.parse(await readFile(join(dir, "config.json"), "utf8")),
    ).toEqual(config);
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    expect((await stat(join(dir, "config.json"))).mode & 0o777).toBe(0o600);
    await writeFile(join(dir, "config.json"), "{bad json");
    await expect(readConfig()).rejects.toThrow("Missing or invalid");
    await writeFile(join(dir, "config.json"), "{}");
    await expect(readConfig()).rejects.toThrow("Missing or invalid");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("default directory and URL validation", async () => {
  vi.stubEnv("MOODLE_MCP_CONFIG_DIR", undefined);
  vi.resetModules();
  const { configDir, normalizeUrl } = await import("./config.js");
  expect(configDir).toMatch(/moodle-mcp\/\.config$/);
  for (const url of [
    "https://user@example.org",
    "https://:pass@example.org",
    "https://example.org?q=1",
    "https://example.org#x",
    "invalid",
  ]) {
    expect(() => normalizeUrl(url)).toThrow();
  }
  expect(normalizeUrl("https://example.org/path///")).toBe(
    "https://example.org/path",
  );
});
