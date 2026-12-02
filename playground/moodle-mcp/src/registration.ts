function quote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function registrationCommand(
  serverPath: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const options = ["DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR"]
    .filter((name) => env[name])
    .map((name) => ` --env ${quote(`${name}=${env[name]}`)}`)
    .join("");
  return `codex mcp add moodle${options} -- node ${quote(serverPath)}`;
}
