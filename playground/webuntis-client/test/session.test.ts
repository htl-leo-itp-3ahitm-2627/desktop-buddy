import { expect, it, vi } from "vitest";
import type { Session } from "../src/auth.js";
import { configure } from "../src/config.js";
import { Connection } from "../src/connection.js";
import { WebUntisClient } from "../src/index.js";
import { mockFetch, password, responseHeaders, school } from "./fixtures.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}

function tokenWithExpiry(exp: number) {
  return `header.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.signature`;
}

const consent = {
  email: "student@example.invalid",
  telephoneNumber: null,
  mobileNumber: null,
  street: null,
  postCode: null,
  city: null,
};
const ok = (unread: number) => Response.json({ unreadMessagesCount: unread });
const stale = () => new Response(null, { status: 401 });

it("requires authentication and rejects pre-aborted requests without dispatch", async () => {
  const { fetch, login } = mockFetch();
  const client = new WebUntisClient({ ...school, fetch });
  await expect(client.messages.status()).rejects.toMatchObject({
    code: "AUTHENTICATION",
  });
  await expect(
    client.timetable.personal({
      start: "2028-02-29",
      end: "2028-02-29",
      formatId: "3",
    }),
  ).rejects.toMatchObject({ code: "AUTHENTICATION" });
  login();
  await client.loginWithPassword(password);
  await expect(
    client.messages.status({ signal: AbortSignal.abort("private") }),
  ).rejects.toMatchObject({ code: "CANCELLED" });
  client.logout();
  await expect(client.messages.status()).rejects.toMatchObject({
    code: "AUTHENTICATION",
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("shares renewal across concurrent reads, even if one caller cancels", async () => {
  const { fetch, login } = mockFetch();
  login();
  const client = new WebUntisClient({ ...school, fetch });
  await client.loginWithPassword(password);
  const renewal = deferred<Response>();
  fetch
    .mockResolvedValueOnce(stale())
    .mockResolvedValueOnce(stale())
    .mockReturnValueOnce(renewal.promise)
    .mockResolvedValueOnce(Response.json({ tenant: { id: 4321 } }))
    .mockResolvedValueOnce(ok(4));

  const controller = new AbortController();
  const cancelled = client.messages.status({ signal: controller.signal });
  const remaining = client.messages.status();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(5));
  controller.abort("private");
  await expect(cancelled).rejects.toMatchObject({ code: "CANCELLED" });
  renewal.resolve(
    Response.json(
      { jwt: "renewed-token" },
      { headers: { "set-cookie": "Tenant-Id=4321" } },
    ),
  );
  await expect(remaining).resolves.toEqual({ data: { unread: 4 } });
  expect(responseHeaders(fetch, 6).get("authorization")).toBe(
    "Bearer renewed-token",
  );
  expect(fetch).toHaveBeenCalledTimes(7);
});

it("uses the newly established session for a late 401 and clears prior cached records", async () => {
  const { fetch, login } = mockFetch();
  login();
  const client = new WebUntisClient({ ...school, fetch, cacheTtlMs: 30_000 });
  await client.loginWithPassword(password);
  fetch.mockResolvedValueOnce(Response.json({ studentFormat: 4 }));
  await client.timetable.formats();

  const delayed = deferred<Response>();
  fetch.mockReturnValueOnce(delayed.promise).mockResolvedValueOnce(stale());
  login("new-token");
  fetch
    .mockResolvedValueOnce(ok(1))
    .mockResolvedValueOnce(ok(2))
    .mockResolvedValueOnce(Response.json({ studentFormat: 7 }));
  const late = client.messages.status();
  await expect(client.messages.status()).resolves.toEqual({
    data: { unread: 1 },
  });
  delayed.resolve(stale());
  await expect(late).resolves.toEqual({ data: { unread: 2 } });
  await expect(client.timetable.formats()).resolves.toEqual({
    data: { STUDENT: "7" },
  });
  expect(fetch).toHaveBeenCalledTimes(10);
});

it("does not change the tenant if renewal yields a different tenant", async () => {
  const { fetch, login } = mockFetch();
  login();
  const client = new WebUntisClient({ ...school, fetch });
  await client.loginWithPassword(password);
  fetch
    .mockResolvedValueOnce(stale())
    .mockResolvedValueOnce(
      Response.json(
        { jwt: "different-tenant" },
        { headers: { "set-cookie": "Tenant-Id=9999" } },
      ),
    )
    .mockResolvedValueOnce(Response.json({ tenant: { id: 9999 } }));
  await expect(client.messages.status()).rejects.toMatchObject({
    code: "AUTHENTICATION",
  });
  fetch.mockResolvedValueOnce(ok(0));
  await expect(client.messages.status()).resolves.toEqual({
    data: { unread: 0 },
  });
  expect(responseHeaders(fetch, 5).get("tenant-id")).toBe("4321");
});

it("renews an expired JWT before reading and attempts each write only once", async () => {
  const { fetch, login } = mockFetch();
  const jwt = tokenWithExpiry(1);
  login(jwt);
  const client = new WebUntisClient({ ...school, fetch });
  await client.loginWithPassword(password);
  fetch.mockResolvedValueOnce(stale());
  await expect(client.profile.updateContact(consent)).rejects.toMatchObject({
    code: "AUTHENTICATION",
  });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(responseHeaders(fetch, 2).get("authorization")).toBe(`Bearer ${jwt}`);
  login("renewed-token").mockResolvedValueOnce(stale());
  await expect(client.messages.status()).rejects.toMatchObject({
    code: "AUTHENTICATION",
  });
  expect(fetch).toHaveBeenCalledTimes(6);
});

it("isolates clients on the same host and defensively copies cached raw payloads", async () => {
  const { fetch, login } = mockFetch();
  login("first-token");
  const one = new WebUntisClient({ ...school, fetch, cacheTtlMs: 10_000 });
  await one.loginWithPassword(password);
  fetch
    .mockResolvedValueOnce(
      Response.json(
        { jwt: "second-token" },
        { headers: { "set-cookie": "Tenant-Id=9999" } },
      ),
    )
    .mockResolvedValueOnce(
      Response.json({ tenant: { id: 9999 }, schoolYear: { id: 18 } }),
    );
  const two = new WebUntisClient({
    ...school,
    school: "second-campus",
    fetch,
    cacheTtlMs: 10_000,
  });
  await two.loginWithPassword(password);
  fetch
    .mockResolvedValueOnce(
      Response.json({ unreadMessagesCount: 1, extra: [3] }),
    )
    .mockResolvedValueOnce(ok(2));
  const fromOne = await one.messages.status({ raw: true });
  fromOne.data.unread = 9;
  (fromOne.raw as { extra: number[] }).extra.push(4);
  await expect(two.messages.status()).resolves.toEqual({ data: { unread: 2 } });
  await expect(one.messages.status({ raw: true })).resolves.toEqual({
    data: { unread: 1 },
    raw: { unreadMessagesCount: 1, extra: [3] },
  });
  expect(responseHeaders(fetch, 4).get("cookie")).toBe(
    "schoolname=_dGVzdC1jYW1wdXM=",
  );
  expect(responseHeaders(fetch, 5).get("cookie")).toBe(
    "schoolname=_c2Vjb25kLWNhbXB1cw==",
  );
  expect(responseHeaders(fetch, 5).get("tenant-id")).toBe("9999");
  one.logout();
  await expect(two.messages.status()).resolves.toEqual({ data: { unread: 2 } });
});

it("expires cache entries and keeps reads racing a write out of the cache", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    const { fetch, login } = mockFetch();
    login();
    const client = new WebUntisClient({ ...school, fetch, cacheTtlMs: 10 });
    await client.loginWithPassword(password);
    const delayed = deferred<Response>();
    fetch
      .mockResolvedValueOnce(ok(3))
      .mockReturnValueOnce(delayed.promise)
      .mockResolvedValueOnce(Response.json(consent))
      .mockResolvedValueOnce(ok(1));
    await expect(client.messages.status()).resolves.toEqual({
      data: { unread: 3 },
    });
    now.mockReturnValue(1010);
    const inFlight = client.messages.status();
    await client.profile.updateContact(consent);
    delayed.resolve(ok(2));
    await expect(inFlight).resolves.toEqual({ data: { unread: 2 } });
    await expect(client.messages.status()).resolves.toEqual({
      data: { unread: 1 },
    });
    expect(fetch).toHaveBeenCalledTimes(6);
  } finally {
    now.mockRestore();
  }
});

const session: Session = {
  info: { mode: "password", tenantId: "42" },
  headers: {},
};

it.each(["read", "write"] as const)(
  "checks cancellation at the %s response boundary",
  async (effect) => {
    const connection = new Connection(configure(school));
    await connection.login(async () => session, {});
    const request = vi.spyOn(connection.transport, "request");
    request.mockImplementationOnce(async <T>(call: { operation: string }) => {
      connection.logout();
      return {
        data: { data: true } as T,
        headers: new Headers(),
        context: { operation: call.operation },
      };
    });
    await expect(
      connection.run(
        { effect, operation: "sample", path: "/sample" },
        () => true,
      ),
    ).rejects.toMatchObject({
      code: effect === "read" ? "CANCELLED" : "UNCERTAIN_WRITE",
    });
  },
);

it("cannot restore a session when logout wins the renewal race", async () => {
  const { fetch } = mockFetch();
  const connection = new Connection(configure({ ...school, fetch }));
  const renewal = deferred<Session>();
  const open = vi
    .fn()
    .mockResolvedValueOnce({ ...session, expiresAt: 1 })
    .mockReturnValueOnce(renewal.promise);
  await connection.login(open, {});
  const result = connection.run(
    { effect: "read", operation: "sample", path: "/sample" },
    () => true,
  );
  connection.logout();
  renewal.resolve(session);
  await expect(result).rejects.toMatchObject({ code: "CANCELLED" });
  expect(fetch).not.toHaveBeenCalled();
  expect(() => connection.scope("sample")).toThrow(
    expect.objectContaining({ code: "AUTHENTICATION" }),
  );
});
