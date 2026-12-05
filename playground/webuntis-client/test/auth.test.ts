import { afterEach, describe, expect, it, vi } from "vitest";
import { oneTimePassword } from "../src/auth.js";
import { WebUntisClient } from "../src/index.js";
import { mockFetch, password, responseHeaders, school } from "./fixtures.js";

const qr =
  "untis://setschool?url=sample.webuntis.com&school=test-campus&user=student&key=gezdgnbvgy3tqojqgezdgnbvgy3tqojq";

describe("configuration", () => {
  it.each([
    { host: "not a URL" },
    { host: "http://school.webuntis.com" },
    { host: "https://name:secret@school.webuntis.com" },
    { host: "https://school.webuntis.com/path" },
    { host: "https://localhost" },
    { school: "../another-school" },
    { timeoutMs: 0 },
    { timeoutMs: 1.5 },
    { timeoutMs: 2 ** 31 },
    { cacheTtlMs: -1 },
    { cacheTtlMs: Number.NaN },
    { timeZone: "Bad/Zone" },
  ])("rejects invalid configuration %#", (overrides) => {
    expect(() => new WebUntisClient({ ...school, ...overrides })).toThrow(
      expect.objectContaining({ code: "CONFIGURATION" }),
    );
  });

  it("accepts a normalized host and school time zone", () => {
    expect(
      new WebUntisClient({
        ...school,
        host: `${school.host.toUpperCase()}/`,
        timeZone: "Europe/Vienna",
      }),
    ).toBeInstanceOf(WebUntisClient);
  });
});

describe("password login", () => {
  it("obtains tenant and year context without exposing credentials", async () => {
    const { fetch } = mockFetch();
    const authHeaders = new Headers();
    authHeaders.append("set-cookie", "unrelated=value");
    authHeaders.append("set-cookie", "JSESSIONID=auth-cookie; Path=/WebUntis");
    fetch
      .mockResolvedValueOnce(
        Response.json(
          {
            jwt: "header.eyJleHAiOjQ3MDAwMDAwMDB9.signature",
            isEmailUpdateRequired: true,
            isPasswordChangeRequired: false,
          },
          { headers: authHeaders },
        ),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          headers: { "set-cookie": 'Tenant-Id="4321"; Path=/' },
        }),
      )
      .mockResolvedValueOnce(
        Response.json(
          { schoolYear: { id: 17 } },
          {
            headers: {
              "set-cookie": "JSESSIONID=rotated-cookie; Path=/WebUntis",
            },
          },
        ),
      );
    const client = new WebUntisClient({ ...school, fetch });

    await expect(client.loginWithPassword(password)).resolves.toEqual({
      mode: "password",
      tenantId: "4321",
      schoolYearId: "17",
      emailUpdateRequired: true,
    });
    expect(fetch.mock.calls[0]?.[0].pathname).toBe(
      "/WebUntis/api/mobile/v2/test-campus/authentication",
    );
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1].body))).toEqual(password);
    expect(fetch.mock.calls[1]?.[0].searchParams.get("school")).toBe(
      school.school,
    );
    expect(fetch.mock.calls[1]?.[1].method).toBe("HEAD");
    expect(responseHeaders(fetch, 1).has("authorization")).toBe(false);
    expect(responseHeaders(fetch, 2).get("cookie")).toBe(
      "JSESSIONID=auth-cookie; schoolname=_dGVzdC1jYW1wdXM=",
    );
    expect(responseHeaders(fetch, 2).get("tenant-id")).toBe("4321");
    client.logout();
  });

  it("can discover tenant context from mobile data alone", async () => {
    const { fetch } = mockFetch();
    fetch
      .mockResolvedValueOnce(Response.json({ jwt: "header.bad.signature" }))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(Response.json({ tenant: { id: "4321" } }));
    const client = new WebUntisClient({ ...school, fetch });
    await expect(client.loginWithPassword(password)).resolves.toMatchObject({
      tenantId: "4321",
    });
    expect(responseHeaders(fetch, 2).has("tenant-id")).toBe(false);
  });

  it.each([
    [{ jwt: "token", isPasswordChangeRequired: true }, "AUTHENTICATION"],
    [{ jwt: "invalid token" }, "PROTOCOL"],
    [{ jwt: 99 }, "PROTOCOL"],
    [{ jwt: "token", isEmailUpdateRequired: "yes" }, "PROTOCOL"],
    [[], "PROTOCOL"],
    [null, "PROTOCOL"],
  ])("handles invalid or blocked login response %#", async (body, code) => {
    const { fetch } = mockFetch();
    fetch.mockResolvedValueOnce(Response.json(body));
    const client = new WebUntisClient({ ...school, fetch });
    await expect(client.loginWithPassword(password)).rejects.toMatchObject({
      code,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(["", "student"])(
    "rejects missing credentials (%s)",
    async (username) => {
      const { fetch } = mockFetch();
      const client = new WebUntisClient({ ...school, fetch });
      await expect(
        client.loginWithPassword({ username, password: "" }),
      ).rejects.toMatchObject({ code: "AUTHENTICATION" });
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it.each([{}, { tenant: { id: 42.5 } }])(
    "rejects missing or invalid tenant data %#",
    async (identity) => {
      const { fetch } = mockFetch();
      fetch
        .mockResolvedValueOnce(Response.json({ jwt: "token" }))
        .mockResolvedValueOnce(new Response(null))
        .mockResolvedValueOnce(Response.json(identity));
      await expect(
        new WebUntisClient({ ...school, fetch }).loginWithPassword(password),
      ).rejects.toMatchObject({ code: "PROTOCOL" });
    },
  );

  it("maps a denied login without exposing upstream error strings", async () => {
    const { fetch } = mockFetch();
    fetch.mockResolvedValueOnce(
      Response.json(password, {
        status: 401,
        headers: { requestid: "login-123" },
      }),
    );
    const result = new WebUntisClient({ ...school, fetch }).loginWithPassword(
      password,
    );
    await expect(result).rejects.toMatchObject({
      code: "AUTHENTICATION",
      context: { status: 401, requestId: "login-123" },
    });
    await expect(result).rejects.not.toThrow(password.password);
  });

  it("does not follow login redirects with credentials", async () => {
    const { fetch } = mockFetch();
    fetch.mockResolvedValueOnce(
      Response.redirect("https://outside.example/login", 307),
    );
    await expect(
      new WebUntisClient({ ...school, fetch }).loginWithPassword(password),
    ).rejects.toMatchObject({ code: "AUTHENTICATION" });
    expect(fetch.mock.calls[0]?.[1].redirect).toBe("manual");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("cancels a login before dispatch and ignores an old login after a new one", async () => {
    const { fetch, login } = mockFetch();
    fetch.mockImplementationOnce(() => new Promise(() => {}));
    const client = new WebUntisClient({ ...school, fetch });
    await expect(
      client.loginWithPassword(password, {
        signal: AbortSignal.abort("private"),
      }),
    ).rejects.toMatchObject({ code: "CANCELLED" });
    const stale = client.loginWithPassword(password);
    login();
    await expect(client.loginWithPassword(password)).resolves.toMatchObject({
      tenantId: "4321",
    });
    await expect(stale).rejects.toMatchObject({ code: "CANCELLED" });
  });
});

describe("QR enrollment", () => {
  afterEach(() => vi.restoreAllMocks());

  it("implements RFC 6238 and exchanges an enrolled cookie for a View token", async () => {
    expect(oneTimePassword(Buffer.from("12345678901234567890"), 59_000)).toBe(
      287082,
    );
    vi.spyOn(Date, "now").mockReturnValue(59_000);
    const { fetch } = mockFetch();
    fetch
      .mockResolvedValueOnce(
        Response.json(
          {
            jsonrpc: "2.0",
            id: "webuntis-client",
            result: { userData: { tenantId: 4321 } },
          },
          { headers: { "set-cookie": "JSESSIONID=qr-cookie; Path=/WebUntis" } },
        ),
      )
      .mockResolvedValueOnce(new Response(" qr-token\n"))
      .mockResolvedValueOnce(Response.json({ schoolYear: null }));
    const client = new WebUntisClient({ ...school, fetch });
    await expect(client.loginWithQr(qr)).resolves.toMatchObject({
      mode: "qr",
      tenantId: "4321",
    });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url?.pathname).toBe("/WebUntis/jsonrpc_intern.do");
    expect(url?.searchParams.get("m")).toBe("getUserData2017");
    expect(JSON.parse(String(init?.body)).params).toEqual([
      { auth: { user: "student", otp: 287082, clientTime: 59000 } },
    ]);
    expect(fetch.mock.calls[1]?.[0].pathname).toBe("/WebUntis/api/token/new");
    expect(responseHeaders(fetch, 1).get("cookie")).toContain(
      "JSESSIONID=qr-cookie",
    );
    expect(responseHeaders(fetch, 2).get("authorization")).toBe(
      "Bearer qr-token",
    );
  });

  it.each([
    "invalid",
    "https://setschool",
    "untis://other",
    "untis://setschool/path",
    "untis://setschool",
    qr.replace("sample.webuntis.com", "other.webuntis.com"),
    qr.replace("test-campus", "other-campus"),
    qr.replace(/key=.*/, "key=invalid1"),
    qr.replace(/key=.*/, "key=A"),
  ])(
    "rejects invalid or mismatched enrollment %# without sending it",
    async (payload) => {
      const { fetch } = mockFetch();
      await expect(
        new WebUntisClient({ ...school, fetch }).loginWithQr(payload),
      ).rejects.toMatchObject({ code: "AUTHENTICATION" });
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ id: "wrong", jsonrpc: "2.0" }, "PROTOCOL"],
    [{ id: "webuntis-client", jsonrpc: "1.0" }, "PROTOCOL"],
    [
      { id: "webuntis-client", jsonrpc: "2.0", error: { code: -1 } },
      "AUTHENTICATION",
    ],
    [
      { id: "webuntis-client", jsonrpc: "2.0", result: { userData: {} } },
      "PROTOCOL",
    ],
  ])("validates the enrollment envelope %#", async (body, code) => {
    const { fetch } = mockFetch();
    fetch.mockResolvedValueOnce(Response.json(body));
    await expect(
      new WebUntisClient({ ...school, fetch }).loginWithQr(qr),
    ).rejects.toMatchObject({ code });
  });

  it("rejects a different tenant and uses a rotated token cookie", async () => {
    const { fetch } = mockFetch();
    fetch
      .mockResolvedValueOnce(
        Response.json(
          {
            jsonrpc: "2.0",
            id: "webuntis-client",
            result: { userData: { tenantId: 4321 } },
          },
          { headers: { "set-cookie": "JSESSIONID=qr-cookie" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response("qr-token", {
          headers: { "set-cookie": "JSESSIONID=rotated" },
        }),
      )
      .mockResolvedValueOnce(Response.json({ tenant: { id: 999 } }));
    await expect(
      new WebUntisClient({ ...school, fetch }).loginWithQr(
        qr.replace("url=", "url=https%3A%2F%2F"),
      ),
    ).rejects.toMatchObject({ code: "AUTHENTICATION" });
    expect(responseHeaders(fetch, 2).get("cookie")).toContain(
      "JSESSIONID=rotated",
    );
  });
});

describe("password cookie sign-in", () => {
  const reply = (
    result: Record<string, unknown>,
    headers?: Record<string, string>,
  ) =>
    Response.json(
      { jsonrpc: "2.0", id: "webuntis-client", result },
      { headers },
    );

  it("keeps an explicit cookie-backed password session separate from mobile sign-in", async () => {
    const { fetch, login } = mockFetch();
    login("mobile-token").mockResolvedValueOnce(
      new Response(null, { status: 401 }),
    );
    login("renewed-mobile-token").mockResolvedValueOnce(
      new Response(null, { status: 401 }),
    );
    const client = new WebUntisClient({ ...school, fetch });
    await client.loginWithPassword(password);
    await expect(client.timetable.formats()).rejects.toMatchObject({
      code: "AUTHENTICATION",
      context: { status: 401 },
    });
    expect(fetch.mock.calls.map(([url]) => url.pathname)).not.toContain(
      "/WebUntis/jsonrpc.do",
    );
    expect(fetch).toHaveBeenCalledTimes(6);

    fetch
      .mockResolvedValueOnce(reply({ sessionId: "signed-in" }))
      .mockResolvedValueOnce(
        new Response("web-token", {
          headers: { "set-cookie": "JSESSIONID=rotated; Path=/WebUntis" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, { headers: { "set-cookie": "Tenant-Id=4321" } }),
      )
      .mockResolvedValueOnce(
        Response.json({ tenant: { id: 4321 }, schoolYear: { id: 17 } }),
      )
      .mockResolvedValueOnce(Response.json({ studentFormat: 7 }));

    await expect(
      client.loginWithPassword(password, { session: "cookie" }),
    ).resolves.toMatchObject({ mode: "password", tenantId: "4321" });
    expect(fetch.mock.calls[6]?.[0].pathname).toBe("/WebUntis/jsonrpc.do");
    expect(fetch.mock.calls[6]?.[0].searchParams.get("school")).toBe(
      school.school,
    );
    expect(JSON.parse(String(fetch.mock.calls[6]?.[1].body))).toMatchObject({
      method: "authenticate",
      params: { user: password.username, password: password.password },
    });
    expect(responseHeaders(fetch, 7).get("cookie")).toContain(
      "JSESSIONID=signed-in",
    );
    expect(responseHeaders(fetch, 7).get("accept")).toBe("text/plain, */*");
    await expect(client.timetable.formats()).resolves.toEqual({
      data: { STUDENT: "7" },
    });
    const headers = responseHeaders(fetch, 10);
    expect(headers.get("authorization")).toBe("Bearer web-token");
    expect(headers.get("cookie")).toContain("JSESSIONID=rotated");
    expect(headers.get("x-webuntis-api-school-year-id")).toBe("17");
  });

  it("uses the authenticated cookie when token exchange leaves it unchanged", async () => {
    const { fetch } = mockFetch();
    fetch
      .mockResolvedValueOnce(
        reply({ sessionId: "signed-in" }, { "set-cookie": "Tenant-Id=4321" }),
      )
      .mockResolvedValueOnce(new Response("web-token"))
      .mockResolvedValueOnce(Response.json({ tenant: { id: 4321 } }));
    const client = new WebUntisClient({ ...school, fetch });
    await client.loginWithPassword(password, { session: "cookie" });
    expect(responseHeaders(fetch, 2).get("cookie")).toContain(
      "JSESSIONID=signed-in",
    );
  });

  it.each([
    [{ jsonrpc: "2.0", id: "wrong" }, "PROTOCOL"],
    [{ jsonrpc: "1.0", id: "webuntis-client" }, "PROTOCOL"],
    [
      {
        jsonrpc: "2.0",
        id: "webuntis-client",
        result: { sessionId: "invalid; cookie=value" },
      },
      "PROTOCOL",
    ],
    [
      {
        jsonrpc: "2.0",
        id: "webuntis-client",
        error: { code: -8509, message: "private" },
      },
      "AUTHENTICATION",
    ],
  ])(
    "rejects an invalid cookie authentication response %#",
    async (body, code) => {
      const { fetch } = mockFetch();
      fetch.mockResolvedValueOnce(Response.json(body));
      const client = new WebUntisClient({ ...school, fetch });
      await expect(
        client.loginWithPassword(password, { session: "cookie" }),
      ).rejects.toMatchObject({ code });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
});

it("uses the verified password flow by default at HTL Leonding and honors explicit mobile sign-in", async () => {
  const { fetch, login } = mockFetch();
  const htl = {
    host: "https://htl-leonding.webuntis.com",
    school: "htl-leonding",
  };
  const client = new WebUntisClient({ ...htl, fetch });
  fetch
    .mockResolvedValueOnce(
      Response.json(
        {
          id: "webuntis-client",
          jsonrpc: "2.0",
          result: { sessionId: "school-session" },
        },
        { headers: { "set-cookie": "Tenant-Id=7049600" } },
      ),
    )
    .mockResolvedValueOnce(new Response("view-token"))
    .mockResolvedValueOnce(Response.json({ tenant: { id: 7049600 } }))
    .mockResolvedValueOnce(Response.json({ studentFormat: 5 }));

  await client.loginWithPassword(password);
  expect(fetch.mock.calls[0]?.[0].pathname).toBe("/WebUntis/jsonrpc.do");
  expect(fetch.mock.calls[0]?.[0].searchParams.get("school")).toBe(htl.school);
  await expect(client.timetable.formats()).resolves.toEqual({
    data: { STUDENT: "5" },
  });

  login();
  await client.loginWithPassword(password, { session: "mobile" });
  expect(fetch.mock.calls[4]?.[0].pathname).toBe(
    "/WebUntis/api/mobile/v2/htl-leonding/authentication",
  );
});

it("leaves other schools on mobile authentication even when they share the HTL Leonding host", async () => {
  const { fetch, login } = mockFetch();
  login();
  const client = new WebUntisClient({
    ...school,
    host: "https://htl-leonding.webuntis.com",
    fetch,
  });
  await client.loginWithPassword(password);
  expect(fetch.mock.calls[0]?.[0].pathname).toBe(
    "/WebUntis/api/mobile/v2/test-campus/authentication",
  );
});
