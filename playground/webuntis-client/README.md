# webuntis-client

A typed Node.js 22+ client for the WebUntis APIs used by the web and mobile apps. It ships ESM and TypeScript declarations under the MIT license.

## Sign in and read a timetable

```ts
import { WebUntisClient } from "webuntis-client";

const untis = new WebUntisClient({
  host: "https://htl-leonding.webuntis.com",
  school: "htl-leonding",
  timeZone: "Europe/Vienna",
});

try {
  const session = await untis.loginWithPassword({
    username: process.env.WEBUNTIS_USERNAME!,
    password: process.env.WEBUNTIS_PASSWORD!,
  });

  const { data: formats } = await untis.timetable.formats();
  if (session.role === "STUDENT" && formats.STUDENT) {
    const { data: days } = await untis.timetable.personal({
      start: "2026-11-23",
      end: "2026-11-29",
      formatId: formats.STUDENT,
    });
    console.log(days);
  }
} finally {
  untis.logout();
}
```

For app enrollment, pass the decoded `untis://setschool?…` payload to `loginWithQr(payload)`. The host and school must match the client configuration. Treat the QR payload as a credential. Schools can disable either login method. [Untis Mobile profile setup](https://help.untis.at/hc/de/articles/360010794740-Wie-lege-ich-mein-Profil-in-Untis-Mobile-an)

The cookie-backed mode shown above requires password-based JSON-RPC sign-in. It exchanges the authenticated session cookie for a View token. HTL Leonding uses this mode by default. Other schools default to mobile authentication. Select either method explicitly with the `session` sign-in option. [WebUntis authentication flows](https://github.com/UntisPlus/webuntis-apis/blob/main/docs/02-authentication.md)

HTL Leonding’s HTTPS school bootstrap returned tenant ID `7049600` on November 27, 2026. The client discovers it at sign-in. The anonymous timetable grid request returned HTTP 403. An account at HTL Leonding verified that the cookie-backed flow can read timetable formats and message status. Its mobile password token worked for account metadata, and the grid, calendar, and message status endpoints returned HTTP 401 for that token.

## Coverage

**Documented contracts with synthetic tests.** View REST covers personal and selected timetables, formats, class filters, calendar details, holidays, time grids, mail folders, message permissions, recipients, account data, and dashboard data. The contact adapter reads and updates documented profile fields.

**Permission-dependent and companion APIs.** Attendance, homework, and exam lists use documented cookie REST endpoints. Attendance reports return PDF bytes and metadata. Office-hours reads use the QR-enrolled mobile session. Messaging, profile edits, and class register availability depend on the school's modules and the account's rights.

**Pending contract or permission verification.** Self-reported absence creation, editing and deletion; homework completion; sending and managing drafts or replies; attachments and explicit read confirmations; timetable favorites and additional filters; and appointment booking and cancellation. See the [operation inventory](operations.md) for exact endpoints, response models, session requirements, and gaps.

## Results and failures

- Resource calls return `{ data }`. Pass `{ raw: true }` to include the upstream JSON as `raw`. PDF downloads return a `Uint8Array` with content metadata. Message text and links are upstream content.
- IDs are strings. Date-only values use `YYYY-MM-DD`. Timetable, absence, and exam times preserve school-local values and the configured school time zone. For an offset-bearing source value, `instant` is the corresponding UTC ISO timestamp.
- Use `signal` on login and resource calls to cancel and `timeoutMs` on the client to bound an HTTP attempt. The transport can be injected through `fetch`. Its implementation must honor `redirect: "manual"`; the client rejects redirect responses.
- Use `WebUntisError.code` to handle sign-in failures, permission denials, unavailable features, invalid inputs, upstream or protocol errors, rate limits, timeouts, cancellation, and uncertain writes. The context can include an operation name, HTTP status, request ID, and retry delay.
- Safe reads can retry transient failures and honor `Retry-After` within the backoff budget. An expired token or HTTP 401 can trigger one shared renewal. A bare HTTP 404 maps to `UNAVAILABLE` because WebUntis can use it for several causes.
- Writes are single attempts. `messages.open()` is treated as a write because it may change read state. When a request returns `UNCERTAIN_WRITE`, check server state before trying again.
- By default, sessions and credentials stay in memory and caching is disabled. `cacheTtlMs` enables a per-connection cache, cleared on writes and session changes. `logout()` clears local state and cancels outstanding requests for that connection.

## Development and release

Install with the pinned pnpm version and run the same checks as CI.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm typecheck
pnpm test:coverage
pnpm build
pnpm test:pack
```

Vitest uses V8 to measure all runtime TypeScript, including files outside the import graph. It requires 100% statement, branch, function, and line coverage for every source file.

Run `pnpm test:live` after building and setting `WEBUNTIS_HOST`, `WEBUNTIS_SCHOOL`, and either `WEBUNTIS_QR` or both `WEBUNTIS_USERNAME` and `WEBUNTIS_PASSWORD` through your local environment. Optional `WEBUNTIS_START` and `WEBUNTIS_END` enable date-range reads. The script runs read-only checks and logs counts and status codes.

Run `node scripts/live-reads.mjs --diagnostics` to include endpoint statuses and whether the client sent a bearer token, session cookie, or school-year header. The trace omits credential values and response bodies. Add `--password-session=cookie` to select the cookie-backed flow.

Once hosted on GitHub, run **Release to GitHub Packages** from the default branch after updating the version. The workflow stages `@<owner>/webuntis-client` linked to that repository. GitHub Packages consumers use that scoped import and configure their npm scope for `https://npm.pkg.github.com`. [GitHub Packages npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)
