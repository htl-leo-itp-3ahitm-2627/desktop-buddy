# moodle-mcp

TypeScript stdio MCP server for Moodle. Requires Node.js 22+ and pnpm.

## Setup

From this directory:

```sh
pnpm install
pnpm build
pnpm configure
```

The interactive setup asks for the HTTPS Moodle base URL (including a subpath if
applicable), username, service shortname, and a masked password. It checks the
connection before saving. Never pass your password as a command-line argument.

Moodle must allow username/password web-service token creation and REST access.
The default service is `moodle_mobile_app`; your administrator can supply a
different service shortname. SSO-only accounts, MFA or disabled mobile services
may prevent this login method. The service must expose the functions used by the
tools. This server does not bypass site authentication policies.

## Credential storage

URL, username and service are saved in the project's gitignored
`.config/config.json`, with owner-only permissions on Unix. Passwords are stored
using `@napi-rs/keyring`:

- Linux: explicitly requires the desktop Secret Service over session D-Bus.
  On KDE, enable/unlock KWallet and its Secret Service integration. Run setup and
  the MCP client in the same graphical user session. If another Secret Service
  provider owns the D-Bus service, that provider receives the secret.
- macOS: Keychain.
- Windows: Windows Credential Manager.

There is no plaintext or Linux kernel-keyring fallback. A wallet may ask for
desktop authorization. No wallet settings are changed automatically. Password
entries are scoped to the URL and username. Tokens are held only in process
memory and are sent in POST bodies over HTTPS. Redirects are rejected.

`pnpm dev forget` deletes the password for the current configuration. If changing
accounts, forget the old password first if you no longer need it. It does not
revoke tokens on Moodle; use Moodle's security settings for revocation.

An optional absolute `MOODLE_MCP_CONFIG_DIR` overrides the config directory. If
using an override inside a repository, add it to that repository's ignore rules.
The default path works independently of the MCP host's working directory.

## MCP client configuration

After building and configuring, register the server with Codex CLI from this directory:

```sh
codex mcp add moodle --env "DBUS_SESSION_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS" --env "XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR" -- node "$(pwd)/dist/cli.js"
```

On Linux, these variables let the MCP child process reach the desktop wallet.
Run the command in your graphical desktop session; register again if its session
address changes. On macOS and Windows, omit the two Linux environment options.
Successful setup also prints a command using the current session values.

If Codex reports connection closed during initialization, run the server directly
to see its stderr diagnostic. If it cannot read the wallet, unlock KWallet and
register again with the desktop session variables above.

For other MCP clients, use an absolute path and forward the same Linux session variables:

```json
{
  "mcpServers": {
    "moodle": {
      "command": "node",
      "args": ["/absolute/path/to/playground/moodle-mcp/dist/cli.js"]
    }
  }
}
```

Protocol traffic is on stdout; diagnostics go to stderr.
On startup, the server authenticates with Moodle and connects the MCP transport,
then prints `Moodle MCP ready.` to stderr. A five-second startup deadline reports
which step timed out (configuration, wallet access, Moodle authentication, or MCP
transport) and aborts outstanding HTTP requests. Immediate failures are reported
without waiting for the deadline. The native wallet API is synchronous: if the OS
blocks that call, JavaScript can report its timeout only after the call returns. Start with `pnpm start`
or `pnpm dev` when testing manually.

Available read-only tools:

| Tool                     | Purpose                                             |
| ------------------------ | --------------------------------------------------- |
| moodle_site_info         | Current user, site information, available functions |
| moodle_my_courses        | Current user's enrolled courses                     |
| moodle_course_contents   | Sections, modules and file metadata                 |
| moodle_assignments       | Assignments for specified course IDs                |
| moodle_assignment_status | Current user's submission and grading status        |

Tools return Moodle JSON. They do not submit work, change grades, download
files, or expose a generic arbitrary-function API. Course content is external
data and should be treated as untrusted by the consuming assistant.

## Development

```sh
pnpm check          # TypeScript
pnpm lint           # Biome lint, formatting and import checks
pnpm lint:fix       # Apply safe fixes
pnpm format         # Format files
pnpm test           # Run tests
pnpm test:coverage  # Enforce 100% coverage for every source file
```

The tests cover configuration persistence and permissions, URL validation,
native wallet boundaries, every CLI command and error path, Moodle request
encoding and failures, token reuse, and MCP handshakes and all tool calls.
Vitest uses V8 coverage with 100% statements, branches, functions and lines required
per file across all production TypeScript, including the CLI. Reports are written
to the gitignored coverage/ directory; open coverage/index.html for details.
Tests mock native wallet and prompt dependencies so they never touch your real
credentials. Biome ignores generated files and local credential configuration.
A live connection and wallet round-trip require your local setup and credentials.

References:
[Moodle web-service clients](https://docs.moodle.org/dev/Creating_a_web_service_client),
[MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/server),
[native keyring backend selection](https://github.com/Brooooooklyn/keyring-node#linux-backend-selection).
