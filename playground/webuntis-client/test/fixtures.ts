import { vi } from "vitest";
import type { Fetch } from "../src/index.js";

export const school = {
  host: "https://sample.webuntis.com",
  school: "test-campus",
};

export const password = { username: "student", password: "synthetic-password" };

export function mockFetch() {
  const fetch = vi.fn<Fetch>();
  return {
    fetch,
    login(jwt = "sample-token") {
      return fetch
        .mockResolvedValueOnce(
          Response.json(
            { jwt },
            {
              headers: { "set-cookie": 'Tenant-Id="4321"; Path=/' },
            },
          ),
        )
        .mockResolvedValueOnce(
          Response.json({ tenant: { id: 4321 }, schoolYear: { id: 17 } }),
        );
    },
  };
}

export function responseHeaders(
  fetch: ReturnType<typeof mockFetch>["fetch"],
  index: number,
) {
  return new Headers(fetch.mock.calls[index]?.[1].headers);
}
