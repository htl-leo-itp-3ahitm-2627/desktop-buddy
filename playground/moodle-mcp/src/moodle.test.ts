import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { test } from "vitest";
import { configSchema } from "./config.js";
import { appendParams, MoodleClient } from "./moodle.js";
import { createServer } from "./server.js";

const config = configSchema.parse({
  url: "https://example.org/moodle/",
  username: "alice",
});

test("configuration normalizes subpaths and rejects insecure URLs and plaintext secrets", () => {
  assert.equal(config.url, "https://example.org/moodle");
  for (const url of [
    "http://example.org",
    "https://user:pass@example.org",
    "https://example.org/?token=abc",
  ]) {
    assert.throws(() => configSchema.parse({ url, username: "alice" }));
  }
  assert.throws(() => configSchema.parse({ ...config, password: "oops" }));
});

test("Moodle encodes POST requests, preserves subpaths and caches token only in memory", async () => {
  const requests: { url: string; body: URLSearchParams }[] = [];
  const client = new MoodleClient(
    config,
    () => "p&secret",
    async (url, init) => {
      assert.equal(init?.redirect, "error");
      assert.equal(init?.method, "POST");
      const body = init?.body as URLSearchParams;
      requests.push({ url: String(url), body });
      return Response.json(
        String(url).endsWith("token.php") ? { token: "private-token" } : [],
      );
    },
  );
  await client.call("mod_assign_get_assignments", { courseids: [12, 34] });
  await client.call("core_webservice_get_site_info");
  assert.equal(requests.length, 3);
  assert.equal(requests[0]?.url, "https://example.org/moodle/login/token.php");
  assert.equal(requests[0]?.body.get("password"), "p&secret");
  assert.equal(requests[1]?.body.get("courseids[1]"), "34");
  assert.equal(requests[2]?.body.get("wstoken"), "private-token");
  const body = new URLSearchParams();
  appendParams(body, { filter: true }, "options");
  assert.equal(body.get("options[filter]"), "true");
});

test("server error bodies cannot expose secrets", async () => {
  const client = new MoodleClient(
    config,
    () => "secret",
    async () =>
      Response.json({
        error: "secret private-token",
        errorcode: "invalidlogin",
      }),
  );
  await assert.rejects(
    client.call("anything"),
    (error: Error) => !error.message.includes("secret"),
  );
});

test("MCP handshake, tool listing and tool execution work end to end", async () => {
  const moodle = new MoodleClient(
    config,
    () => "secret",
    async (url) =>
      Response.json(
        String(url).endsWith("token.php")
          ? { token: "private" }
          : { userid: 42 },
      ),
  );
  const server = createServer(moodle);
  const client = new Client({ name: "test", version: "1.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 5);
    assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint));
    const result = await client.callTool({
      name: "moodle_site_info",
      arguments: {},
    });
    assert.match(JSON.stringify(result.content), /42/);
    const invalid = await client.callTool({
      name: "moodle_course_contents",
      arguments: { courseId: -1 },
    });
    assert.equal(invalid.isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});

test("parameter encoding omits nullish values and preserves scalar values", () => {
  const body = new URLSearchParams();
  appendParams(body, [null, undefined, 0, false, "a&b"], "values");
  assert.equal(
    body.toString(),
    "values%5B2%5D=0&values%5B3%5D=false&values%5B4%5D=a%26b",
  );
});

test("network, HTTP, malformed JSON, invalid response and missing-token failures", async () => {
  const cases: [() => Promise<Response>, RegExp][] = [
    [
      async () => {
        throw new Error("secret");
      },
      /connectivity/,
    ],
    [async () => new Response("secret", { status: 503 }), /HTTP 503/],
    [async () => new Response("not json"), /invalid JSON/],
    ...[null, false, 1, "text"].map(
      (value) =>
        [async () => Response.json(value), /unexpected response/] as [
          () => Promise<Response>,
          RegExp,
        ],
    ),
    [async () => Response.json({ exception: "secret" }), /rejected/],
    [async () => Response.json({}), /did not issue a token/],
    [async () => Response.json({ token: "" }), /did not issue a token/],
  ];
  for (const [request, message] of cases) {
    await assert.rejects(
      new MoodleClient(config, () => "secret", request).call("anything"),
      message,
    );
  }
});

test("default fetch transport can be constructed", () => {
  assert.ok(new MoodleClient(config, () => "secret"));
});

test("all MCP tools map arguments correctly and return safe errors", async () => {
  const calls: { name: string | null; body: URLSearchParams }[] = [];
  let failure: unknown;
  const moodle = new MoodleClient(
    config,
    () => "secret",
    async (url, init) => {
      if (String(url).endsWith("token.php"))
        return Response.json({ token: "private" });
      const body = init?.body as URLSearchParams;
      calls.push({ name: body.get("wsfunction"), body });
      return Response.json({ userid: 42 });
    },
  );
  const original = moodle.call.bind(moodle);
  moodle.call = async (...args) => {
    if (failure) throw failure;
    return original(...args);
  };
  const server = createServer(moodle);
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(b);
    await client.connect(a);
    for (const [name, args] of [
      ["moodle_my_courses", {}],
      ["moodle_course_contents", { courseId: 12 }],
      ["moodle_assignments", { courseIds: [12, 34] }],
      ["moodle_assignment_status", { assignmentId: 99 }],
    ] as const) {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError);
    }
    assert.deepEqual(
      calls.map((call) => call.name),
      [
        "core_webservice_get_site_info",
        "core_enrol_get_users_courses",
        "core_course_get_contents",
        "mod_assign_get_assignments",
        "mod_assign_get_submission_status",
      ],
    );
    assert.equal(calls[1]?.body.get("userid"), "42");
    assert.equal(calls[2]?.body.get("courseid"), "12");
    assert.equal(calls[3]?.body.get("courseids[1]"), "34");
    assert.equal(calls[4]?.body.get("assignid"), "99");
    for (const error of [new Error("Known failure"), "unknown failure"]) {
      failure = error;
      const result = await client.callTool({
        name: "moodle_site_info",
        arguments: {},
      });
      assert.equal(result.isError, true);
      assert.match(
        JSON.stringify(result.content),
        error instanceof Error ? /Known failure/ : /Moodle request failed/,
      );
    }
  } finally {
    await client.close();
    await server.close();
  }
});
