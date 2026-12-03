import { createHash } from "node:crypto";
import { Entry } from "@napi-rs/keyring";
import type { Config } from "./config.js";

export function credentialEntry(config: Config): Entry {
  const account = createHash("sha256")
    .update(JSON.stringify([config.url, config.username]))
    .digest("hex");
  try {
    return new Entry("moodle-mcp", account, {
      linux: { store: "secret-service" },
    });
  } catch {
    throw new Error(
      "OS credential storage unavailable. On KDE, enable and unlock KWallet with Secret Service support in this desktop session.",
    );
  }
}
export function readPassword(config: Config): string {
  try {
    const password = credentialEntry(config).getPassword();
    if (!password) throw new Error();
    return password;
  } catch {
    throw new Error(
      "Cannot read Moodle password from OS credential storage. Unlock your wallet or run pnpm configure.",
    );
  }
}
