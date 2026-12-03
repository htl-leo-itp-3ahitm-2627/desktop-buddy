#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { input, password } from "@inquirer/prompts";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { configDir, configSchema, readConfig, saveConfig } from "./config.js";
import { MoodleClient } from "./moodle.js";
import { registrationCommand } from "./registration.js";
import { credentialEntry, readPassword } from "./secrets.js";
import { createServer } from "./server.js";
import { startup } from "./startup.js";

async function main(): Promise<void> {
  const command = process.argv[2] ?? "serve";
  if (command === "configure") {
    if (!process.stdin.isTTY)
      throw new Error("Run configure in an interactive terminal.");
    const config = configSchema.parse({
      url: await input({ message: "Moodle base URL (HTTPS):" }),
      username: await input({ message: "Moodle username:" }),
      service: await input({
        message: "Web service shortname:",
        default: "moodle_mobile_app",
      }),
    });
    const secret = await password({ message: "Moodle password:", mask: "*" });
    if (!secret) throw new Error("Password must not be empty.");
    // Validate before saving either configuration or credentials.
    await new MoodleClient(config, () => secret).call(
      "core_webservice_get_site_info",
    );
    try {
      credentialEntry(config).setPassword(secret);
    } catch {
      throw new Error(
        "Could not save password in OS credential storage. Unlock your wallet and retry.",
      );
    }
    await saveConfig(config);
    console.error(
      `Connected. Configuration saved in ${configDir}; password saved in OS credential storage.`,
    );
    const serverPath = fileURLToPath(
      new URL("../dist/cli.js", import.meta.url),
    );
    console.error(`Add to Codex CLI: ${registrationCommand(serverPath)}`);
  } else if (command === "forget") {
    const config = await readConfig();
    try {
      credentialEntry(config).deletePassword();
    } catch {
      throw new Error(
        "Could not delete stored password. Check that your wallet is unlocked and the entry exists.",
      );
    }
    console.error("Stored password deleted.");
  } else if (command === "serve") {
    await startup(async (step, signal) => {
      const config = await readConfig();
      step("reading password from OS credential storage");
      const secret = readPassword(config);
      step("authenticating with Moodle");
      const client = new MoodleClient(config, () => secret, fetch, signal);
      await client.call("core_webservice_get_site_info");
      step("connecting MCP transport");
      await createServer(client).connect(new StdioServerTransport());
    });
    console.error("Moodle MCP ready.");
  } else {
    throw new Error("Usage: moodle-mcp [serve|configure|forget]");
  }
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Moodle MCP failed.");
  process.exitCode = 1;
});
