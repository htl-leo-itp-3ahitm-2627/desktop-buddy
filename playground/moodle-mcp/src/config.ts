import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export function normalizeUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("Moodle URL must use HTTPS.");
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(
      "Use the Moodle base URL without credentials, query, or fragment.",
    );
  }
  return url.toString().replace(/\/+$/, "");
}
export const configSchema = z
  .object({
    url: z.string().transform(normalizeUrl),
    username: z.string().trim().min(1),
    service: z.string().trim().min(1).default("moodle_mobile_app"),
  })
  .strict();
export type Config = z.infer<typeof configSchema>;
export const configDir = resolve(
  process.env.MOODLE_MCP_CONFIG_DIR ??
    fileURLToPath(new URL("../.config/", import.meta.url)),
);
export async function readConfig(): Promise<Config> {
  try {
    return configSchema.parse(
      JSON.parse(await readFile(join(configDir, "config.json"), "utf8")),
    );
  } catch {
    throw new Error(
      "Missing or invalid configuration. Run pnpm configure first.",
    );
  }
}
export async function saveConfig(config: Config): Promise<void> {
  await mkdir(configDir, { recursive: true, mode: 0o700 });
  await writeFile(
    join(configDir, "config.json"),
    `${JSON.stringify(config, null, 2)}\n`,
    { mode: 0o600 },
  );
}
