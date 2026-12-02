import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ entry: vi.fn(), getPassword: vi.fn() }));
vi.mock("@napi-rs/keyring", () => ({
  Entry: class {
    constructor(...args: unknown[]) {
      mocks.entry(...args);
    }
    getPassword = mocks.getPassword;
  },
}));

import { credentialEntry, readPassword } from "./secrets.js";

const config = {
  url: "https://example.org",
  username: "alice",
  service: "mobile",
};
beforeEach(() => {
  vi.resetAllMocks();
});

test("requires Secret Service and scopes credentials by URL and username", () => {
  credentialEntry(config);
  expect(mocks.entry).toHaveBeenLastCalledWith(
    "moodle-mcp",
    expect.stringMatching(/^[a-f0-9]{64}$/),
    { linux: { store: "secret-service" } },
  );
  const account = mocks.entry.mock.calls[0]?.[1];
  credentialEntry({ ...config, service: "different" });
  expect(mocks.entry.mock.calls[1]?.[1]).toBe(account);
  credentialEntry({ ...config, username: "bob" });
  expect(mocks.entry.mock.calls[2]?.[1]).not.toBe(account);
  credentialEntry({ ...config, url: "https://other.org" });
  expect(mocks.entry.mock.calls[3]?.[1]).not.toBe(account);
});
test("reports unavailable secure storage without native error details", () => {
  mocks.entry.mockImplementation(() => {
    throw new Error("sensitive native error");
  });
  expect(() => credentialEntry(config)).toThrow(
    "OS credential storage unavailable",
  );
});
test("reads password and rejects missing or inaccessible credentials", () => {
  mocks.getPassword.mockReturnValue("secret");
  expect(readPassword(config)).toBe("secret");
  for (const value of [null, ""]) {
    mocks.getPassword.mockReturnValue(value);
    expect(() => readPassword(config)).toThrow("Cannot read Moodle password");
  }
  mocks.getPassword.mockImplementation(() => {
    throw new Error("sensitive");
  });
  expect(() => readPassword(config)).toThrow("Cannot read Moodle password");
});
