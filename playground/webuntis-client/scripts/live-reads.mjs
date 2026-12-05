import process from "node:process";
import { parseArgs } from "node:util";
import { WebUntisClient, WebUntisError } from "../dist/index.js";

const {
  WEBUNTIS_HOST,
  WEBUNTIS_SCHOOL,
  WEBUNTIS_USERNAME,
  WEBUNTIS_PASSWORD,
  WEBUNTIS_QR,
  WEBUNTIS_TIME_ZONE,
  WEBUNTIS_START,
  WEBUNTIS_END,
  WEBUNTIS_DIAGNOSTICS,
  WEBUNTIS_PASSWORD_SESSION,
} = process.env;

const { values } = parseArgs({
  options: {
    diagnostics: { type: "boolean" },
    "password-session": { type: "string" },
  },
});
const passwordSession = values["password-session"] ?? WEBUNTIS_PASSWORD_SESSION;
const traceRequests = values.diagnostics || WEBUNTIS_DIAGNOSTICS === "1";

if (
  !WEBUNTIS_HOST ||
  !WEBUNTIS_SCHOOL ||
  (!WEBUNTIS_QR && !(WEBUNTIS_USERNAME && WEBUNTIS_PASSWORD)) ||
  (WEBUNTIS_QR && (WEBUNTIS_USERNAME || WEBUNTIS_PASSWORD)) ||
  Boolean(WEBUNTIS_START) !== Boolean(WEBUNTIS_END)
) {
  console.error(
    "Set WEBUNTIS_HOST and WEBUNTIS_SCHOOL, plus either WEBUNTIS_QR or both WEBUNTIS_USERNAME and WEBUNTIS_PASSWORD.",
  );
  console.error(
    "Set both WEBUNTIS_START and WEBUNTIS_END as YYYY-MM-DD to include date-range reads.",
  );
  process.exit(1);
}

if (
  passwordSession !== undefined &&
  (WEBUNTIS_QR || !["mobile", "cookie"].includes(passwordSession))
) {
  console.error(
    "Use --password-session=mobile or --password-session=cookie with password sign-in.",
  );
  process.exit(1);
}

function diagnostics(enabled) {
  if (!enabled) return undefined;
  return async (url, init) => {
    const request = new Headers(init.headers);
    const response = await fetch(url, init);
    const sessionCookie = /(?:^|;\s*)JSESSIONID=/;
    const sent = sessionCookie.test(request.get("cookie") ?? "");
    const received = response.headers
      .getSetCookie()
      .some((cookie) => cookie.startsWith("JSESSIONID="));
    const bearer = request.has("authorization");
    const year = request.has("x-webuntis-api-school-year-id");
    console.log(
      `${init.method} ${url.pathname} HTTP ${response.status} (bearer=${bearer}, sessionCookie=${sent}, setSessionCookie=${received}, schoolYear=${year})`,
    );
    return response;
  };
}

const client = new WebUntisClient({
  host: WEBUNTIS_HOST,
  school: WEBUNTIS_SCHOOL,
  timeZone: WEBUNTIS_TIME_ZONE,
  fetch: diagnostics(traceRequests),
});

async function check(operation, run, describe = () => "validated") {
  try {
    const result = await run();
    console.log(`${operation} passed (${describe(result)})`);
    return result;
  } catch (error) {
    if (!(error instanceof WebUntisError)) throw error;
    const { status } = error.context;
    console.error(
      `${operation} ${error.code}${status === undefined ? "" : ` (HTTP ${status})`}`,
    );
    if (traceRequests && error.code === "PROTOCOL")
      console.error(error.message);
    if (!["PERMISSION_DENIED", "UNAVAILABLE"].includes(error.code))
      process.exitCode = 1;
    return undefined;
  }
}

try {
  if (traceRequests) {
    console.log(
      `Sign-in flow ${WEBUNTIS_QR ? "qr" : (passwordSession ?? "school default")}`,
    );
  }
  const session = WEBUNTIS_QR
    ? await client.loginWithQr(WEBUNTIS_QR)
    : await client.loginWithPassword(
        { username: WEBUNTIS_USERNAME, password: WEBUNTIS_PASSWORD },
        { session: passwordSession },
      );
  console.log(`Signed in with ${session.mode}. Tenant ${session.tenantId}.`);
  const formats = await check(
    "timetable.formats",
    () => client.timetable.formats(),
    ({ data }) => `${Object.keys(data).length} types`,
  );
  await check("timetable.calendar", () => client.timetable.calendar());
  await check("messages.status", () => client.messages.status());

  if (WEBUNTIS_START && WEBUNTIS_END) {
    const range = { start: WEBUNTIS_START, end: WEBUNTIS_END };
    const formatId = formats?.data[session.role];
    if (formatId && ["STUDENT", "TEACHER"].includes(session.role)) {
      await check(
        "timetable.personal",
        () => client.timetable.personal({ ...range, formatId }),
        ({ data }) => `${data.length} days`,
      );
    }
    await check(
      "homework.list",
      () => client.homework.list(range),
      ({ data }) => `${data.length} records`,
    );
    await check(
      "exams.list",
      () => client.exams.list(range),
      ({ data }) => `${data.length} records`,
    );
    await check(
      "absences.list",
      () => client.absences.list(range),
      ({ data }) => `${data.absences.length} records`,
    );
  }
} catch (error) {
  console.error(
    error instanceof WebUntisError
      ? `${error.code} (${error.context.operation})`
      : "Live check failed.",
  );
  process.exitCode = 1;
} finally {
  client.logout();
}
