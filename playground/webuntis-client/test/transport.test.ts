import { describe, expect, it, vi } from "vitest";
import { configure } from "../src/config.js";
import { json, Transport } from "../src/transport.js";
import { mockFetch, school } from "./fixtures.js";

const read = {
  effect: "read",
  operation: "test.read",
  path: "/WebUntis/test",
} as const;
const write = {
  ...read,
  effect: "write",
  operation: "test.write",
  method: "POST",
  body: { test: true },
} as const;

describe("transport", () => {
  it.each([
    [301, "PROTOCOL"],
    [401, "AUTHENTICATION"],
    [403, "PERMISSION_DENIED"],
    [404, "UNAVAILABLE"],
    [405, "UNAVAILABLE"],
    [410, "UNAVAILABLE"],
    [501, "UNAVAILABLE"],
    [400, "VALIDATION"],
    [409, "VALIDATION"],
    [422, "VALIDATION"],
    [500, "UPSTREAM"],
  ])("classifies HTTP %i", async (status, code) => {
    const { fetch } = mockFetch();
    fetch.mockResolvedValue(
      new Response("untrusted", {
        status,
        headers: {
          "x-request-id": "contains spaces",
          "retry-after": "invalid-date",
        },
      }),
    );
    const transport = new Transport(configure({ ...school, fetch }));
    await expect(transport.request(read, json)).rejects.toMatchObject({
      code,
      context: { status },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("retries safe POST reads using Retry-After and sanitized request IDs", async () => {
    const { fetch } = mockFetch();
    fetch
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "retry-after": "0" } }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 503,
          headers: { "retry-after": "Thu, 01 Jan 1970 00:00:00 GMT" },
        }),
      )
      .mockResolvedValueOnce(
        Response.json(
          { success: true },
          { headers: { "x-request-id": "safe-id" } },
        ),
      );
    const transport = new Transport(configure({ ...school, fetch }));
    await expect(
      transport.request(
        { ...read, method: "POST", body: { list: true } },
        json,
      ),
    ).resolves.toMatchObject({
      data: { success: true },
      context: { requestId: "safe-id", status: 200 },
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("caps the number of attempts and returns long Retry-After to the caller", async () => {
    const { fetch } = mockFetch();
    fetch.mockImplementation(
      async () =>
        new Response(null, { status: 429, headers: { "retry-after": "0" } }),
    );
    const transport = new Transport(configure({ ...school, fetch }));
    await expect(transport.request(read, json)).rejects.toMatchObject({
      code: "RATE_LIMITED",
      context: { retryAfterMs: 0 },
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    fetch.mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "retry-after": "45" } }),
    );
    await expect(transport.request(read, json)).rejects.toMatchObject({
      code: "RATE_LIMITED",
      context: { retryAfterMs: 45000 },
    });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("cancels a safe read during backoff", async () => {
    const { fetch } = mockFetch();
    const controller = new AbortController();
    fetch.mockImplementationOnce(async () => {
      setTimeout(() => controller.abort("private"), 20);
      return new Response(null, {
        status: 503,
        headers: { "retry-after": "1" },
      });
    });
    const transport = new Transport(configure({ ...school, fetch }));
    await expect(
      transport.request({ ...read, signal: controller.signal }, json),
    ).rejects.toMatchObject({ code: "CANCELLED" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([307, 408, 503, 200])(
    "reports an uncertain write for status %i with an invalid body",
    async (status) => {
      const { fetch } = mockFetch();
      fetch.mockResolvedValueOnce(
        new Response("<html>private</html>", { status }),
      );
      const transport = new Transport(configure({ ...school, fetch }));
      await expect(transport.request(write, json)).rejects.toMatchObject({
        code: "UNCERTAIN_WRITE",
        context: { status },
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("preserves a definite write rejection", async () => {
    const { fetch } = mockFetch();
    fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(
      new Transport(configure({ ...school, fetch })).request(write, json),
    ).rejects.toMatchObject({ code: "AUTHENTICATION" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("retries network failures for a read, keeping network error details private", async () => {
    const { fetch } = mockFetch();
    fetch.mockRejectedValue(new Error("sensitive transport detail"));
    const transport = new Transport(configure({ ...school, fetch }));
    await expect(transport.request(read, json)).rejects.toMatchObject({
      code: "NETWORK",
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("times out a stalled read body and never replays a stalled write", async () => {
    const { fetch } = mockFetch();
    const transport = new Transport(
      configure({ ...school, fetch, timeoutMs: 10 }),
    );
    const stalled = new ReadableStream<Uint8Array>();
    fetch
      .mockResolvedValueOnce(new Response(stalled))
      .mockImplementationOnce(() => new Promise(() => {}));
    await expect(transport.request(read, json)).rejects.toMatchObject({
      code: "TIMEOUT",
      context: { status: 200 },
    });
    await expect(transport.request(write, json)).rejects.toMatchObject({
      code: "UNCERTAIN_WRITE",
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("returns an uncertain outcome if the caller cancels after dispatch", async () => {
    const { fetch } = mockFetch();
    const controller = new AbortController();
    fetch.mockImplementationOnce(() => {
      controller.abort(new Error("private"));
      return new Promise(() => {});
    });
    const transport = new Transport(configure({ ...school, fetch }));
    await expect(
      transport.request({ ...write, signal: controller.signal }, json),
    ).rejects.toMatchObject({ code: "UNCERTAIN_WRITE" });
    await expect(
      transport.request({ ...write, signal: controller.signal }, json),
    ).rejects.toMatchObject({ code: "CANCELLED" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("retains a definite denial even if discarding the body fails", async () => {
    const { fetch } = mockFetch();
    const response = new Response("private", { status: 403 });
    vi.spyOn(response.body as ReadableStream, "cancel").mockRejectedValueOnce(
      new Error("closed"),
    );
    fetch.mockResolvedValueOnce(response);
    await expect(
      new Transport(configure({ ...school, fetch })).request(read, json),
    ).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
  });
});

it("preserves a read timeout when no HTTP response arrived", async () => {
  const { fetch } = mockFetch();
  fetch.mockImplementation(() => new Promise(() => {}));
  const transport = new Transport(
    configure({ ...school, fetch, timeoutMs: 10 }),
  );
  await expect(transport.request(read, json)).rejects.toMatchObject({
    code: "TIMEOUT",
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});
