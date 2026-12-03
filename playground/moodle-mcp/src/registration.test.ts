import { expect, test } from "vitest";
import { registrationCommand } from "./registration.js";

test("registration forwards desktop session variables and quotes shell arguments", () => {
  expect(
    registrationCommand("/a b/cli.js", {
      DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus",
      XDG_RUNTIME_DIR: "/run/user/1000",
      PASSWORD: "never print",
    }),
  ).toBe(
    "codex mcp add moodle --env 'DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus' --env 'XDG_RUNTIME_DIR=/run/user/1000' -- node '/a b/cli.js'",
  );
  expect(registrationCommand("/a'b/cli.js", {})).toBe(
    "codex mcp add moodle -- node '/a'\\''b/cli.js'",
  );
  expect(registrationCommand("/cli.js", { XDG_RUNTIME_DIR: "" })).toBe(
    "codex mcp add moodle -- node '/cli.js'",
  );
});

test("registration defaults to the current session environment", () => {
  expect(registrationCommand("/cli.js")).toBe(
    registrationCommand("/cli.js", process.env),
  );
});
