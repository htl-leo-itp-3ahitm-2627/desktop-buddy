import { createHmac } from "node:crypto";
import type { Configuration } from "./config.js";
import { bool, id, optional, record, text } from "./decode.js";
import { type ErrorContext, WebUntisError } from "./errors.js";
import { json, protocol, type Transport } from "./transport.js";

export interface PasswordCredentials {
  username: string;
  password: string;
}

export interface PasswordLoginOptions {
  signal?: AbortSignal;
  /** Defaults to a cookie session at HTL Leonding and mobile authentication elsewhere. */
  session?: "mobile" | "cookie";
}

export interface SessionInfo {
  mode: "password" | "qr";
  tenantId: string;
  schoolYearId?: string;
  personId?: string;
  role?: string;
  emailUpdateRequired?: boolean;
}

export interface Session {
  info: SessionInfo;
  headers: Record<string, string>;
  expiresAt?: number;
  qrAuth?: () => { user: string; clientTime: number; otp: number };
}

export type OpenSession = (signal: AbortSignal) => Promise<Session>;

const base32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const identityPath = "/WebUntis/api/rest/view/v1/mobile/data";
const loginOperation = "login";

function rejected(
  message: string,
  context: ErrorContext = { operation: loginOperation },
): never {
  throw new WebUntisError("AUTHENTICATION", message, context);
}

function token(value: unknown, context: ErrorContext): string {
  const jwt = text(value, context, "JWT");
  if (!/^[A-Za-z0-9._~-]+$/.test(jwt)) return protocol(context, "JWT");
  return jwt;
}

function expiresAt(jwt: string): number | undefined {
  const encoded = jwt.split(".")[1];
  if (!encoded) return undefined;
  try {
    const claims: { exp?: unknown } | null = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );
    if (typeof claims?.exp === "number" && Number.isFinite(claims.exp))
      return claims.exp * 1_000;
  } catch {
    // Only the server validates the token. The expiry hint is optional.
  }
  return undefined;
}

function sessionCookie(headers: Headers): string | undefined {
  for (const cookie of headers.getSetCookie()) {
    const match = /^JSESSIONID=[A-Za-z0-9._~-]+(?=;|$)/.exec(cookie);
    if (match) return match[0];
  }
  return undefined;
}

function tenantCookie(headers: Headers): string | undefined {
  for (const cookie of headers.getSetCookie()) {
    const tenant = /^Tenant-Id=(?:"([0-9]+)"|([0-9]+))(?=;|$)/i.exec(cookie);
    if (tenant) return tenant[1] ?? tenant[2];
  }
  return undefined;
}

async function discoverTenant(
  config: Configuration,
  transport: Transport,
  signal: AbortSignal,
  loginHeaders: Headers,
): Promise<string | undefined> {
  const tenantId = tenantCookie(loginHeaders);
  if (tenantId !== undefined) return tenantId;

  // Some View requests expect tenant context even with a valid bearer token.
  const page = await transport.request(
    {
      operation: loginOperation,
      path: "/WebUntis/",
      query: { school: config.school },
      method: "HEAD",
      effect: "login",
      signal,
    },
    async (response) => tenantCookie(response.headers),
  );
  return page.data;
}

function schoolCookie(school: string): string {
  return `schoolname=_${Buffer.from(school).toString("base64")}`;
}

async function mintToken(
  config: Configuration,
  transport: Transport,
  signal: AbortSignal,
  cookie: string,
) {
  return transport.request(
    {
      operation: loginOperation,
      path: "/WebUntis/api/token/new",
      headers: {
        accept: "text/plain, */*",
        cookie: `${cookie}; ${schoolCookie(config.school)}`,
      },
      effect: "login",
      signal,
    },
    async (response, context) => token((await response.text()).trim(), context),
  );
}

async function identify(
  config: Configuration,
  transport: Transport,
  signal: AbortSignal,
  mode: SessionInfo["mode"],
  jwt: string,
  cookie: string | undefined,
  tenantHint?: string,
): Promise<Session> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${jwt}`,
    cookie: [cookie, schoolCookie(config.school)].filter(Boolean).join("; "),
  };
  if (tenantHint !== undefined) headers["tenant-id"] = tenantHint;

  const identity = await transport.request(
    {
      operation: loginOperation,
      path: identityPath,
      effect: "login",
      headers,
      signal,
    },
    json,
  );
  const mobile = record(identity.data, identity.context, "mobile data");
  let tenantId = tenantHint;
  if (mobile.tenant !== undefined) {
    const tenant = record(mobile.tenant, identity.context, "tenant");
    tenantId = id(tenant.id, identity.context, "tenant.id");
  }
  if (tenantId === undefined) return protocol(identity.context, "tenant.id");
  if (tenantHint !== undefined && tenantId !== tenantHint) {
    return rejected(
      "Sign-in and mobile data identify different schools.",
      identity.context,
    );
  }
  const year = optional(
    mobile.schoolYear,
    identity.context,
    "schoolYear",
    record,
  );
  const schoolYearId = optional(
    year?.id,
    identity.context,
    "schoolYear.id",
    id,
  );
  const user = optional(mobile.user, identity.context, "user", record);
  const person = optional(
    user?.person,
    identity.context,
    "user.person",
    record,
  );
  const personId = optional(person?.id, identity.context, "user.person.id", id);
  const role = optional(user?.role, identity.context, "user.role", text);
  headers["tenant-id"] = tenantId;
  if (schoolYearId !== undefined)
    headers["x-webuntis-api-school-year-id"] = schoolYearId;
  const updatedCookie = sessionCookie(identity.headers);
  if (updatedCookie)
    headers.cookie = `${updatedCookie}; ${schoolCookie(config.school)}`;
  return {
    info: { mode, tenantId, schoolYearId, personId, role },
    headers,
    expiresAt: expiresAt(jwt),
  };
}

export function passwordLogin(
  config: Configuration,
  transport: Transport,
  credentials: PasswordCredentials,
  session: PasswordLoginOptions["session"],
): OpenSession {
  const { username, password } = credentials;
  if (!username || !password)
    return rejected("Enter the WebUntis username and password.");

  const preferredSession =
    config.origin === "https://htl-leonding.webuntis.com" &&
    config.school === "htl-leonding"
      ? "cookie"
      : "mobile";
  if ((session ?? preferredSession) === "cookie")
    return cookiePasswordLogin(config, transport, credentials);

  return async (signal) => {
    const reply = await transport.request(
      {
        operation: loginOperation,
        path: `/WebUntis/api/mobile/v2/${config.school}/authentication`,
        effect: "login",
        method: "POST",
        body: { username, password },
        signal,
      },
      json,
    );
    const body = record(reply.data, reply.context, "mobile authentication");
    if (
      optional(
        body.isPasswordChangeRequired,
        reply.context,
        "isPasswordChangeRequired",
        bool,
      )
    ) {
      return rejected(
        "Change the account password in WebUntis before signing in.",
        reply.context,
      );
    }
    const emailUpdateRequired = optional(
      body.isEmailUpdateRequired,
      reply.context,
      "isEmailUpdateRequired",
      bool,
    );
    const jwt = token(body.jwt, reply.context);
    const tenantHint = await discoverTenant(
      config,
      transport,
      signal,
      reply.headers,
    );
    const session = await identify(
      config,
      transport,
      signal,
      "password",
      jwt,
      sessionCookie(reply.headers),
      tenantHint,
    );
    session.info.emailUpdateRequired = emailUpdateRequired;
    return session;
  };
}

function cookiePasswordLogin(
  config: Configuration,
  transport: Transport,
  { username, password }: PasswordCredentials,
): OpenSession {
  return async (signal) => {
    const requestId = "webuntis-client";
    const reply = await transport.request(
      {
        operation: loginOperation,
        path: "/WebUntis/jsonrpc.do",
        query: { school: config.school },
        method: "POST",
        effect: "login",
        body: {
          jsonrpc: "2.0",
          id: requestId,
          method: "authenticate",
          params: { user: username, password, client: requestId },
        },
        signal,
      },
      json,
    );
    const envelope = record(
      reply.data,
      reply.context,
      "password authentication",
    );
    if (envelope.id !== requestId || envelope.jsonrpc !== "2.0") {
      return protocol(reply.context, "password authentication");
    }
    if (envelope.error !== undefined) {
      return rejected(
        "School rejected cookie sign-in. Try QR or mobile password sign-in.",
        reply.context,
      );
    }
    const result = record(envelope.result, reply.context, "result");
    const sessionId = text(result.sessionId, reply.context, "sessionId");
    if (!/^[A-Za-z0-9._~-]+$/.test(sessionId)) {
      return protocol(reply.context, "sessionId");
    }

    const cookie = `JSESSIONID=${sessionId}`;
    const minted = await mintToken(config, transport, signal, cookie);
    const tenantHint = await discoverTenant(
      config,
      transport,
      signal,
      reply.headers,
    );
    return identify(
      config,
      transport,
      signal,
      "password",
      minted.data,
      sessionCookie(minted.headers) ?? cookie,
      tenantHint,
    );
  };
}

function decodeSecret(value: string): Buffer {
  const normalized = value.toUpperCase().replace(/=+$/, "");
  if (
    !/^[A-Z2-7]+$/.test(normalized) ||
    ![0, 2, 4, 5, 7].includes(normalized.length % 8)
  ) {
    return rejected(
      "The enrollment key is invalid. Generate a new QR code in WebUntis.",
    );
  }

  let bits = 0;
  let buffer = 0;
  const bytes: number[] = [];
  for (const digit of normalized) {
    buffer = (buffer << 5) | base32.indexOf(digit);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

export function oneTimePassword(secret: Buffer, now: number): number {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  return (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
}

function readEnrollment(config: Configuration, payload: string) {
  const qr = URL.canParse(payload) ? new URL(payload) : undefined;
  if (
    qr?.protocol !== "untis:" ||
    qr.host !== "setschool" ||
    qr.pathname !== ""
  ) {
    return rejected("Enter the decoded untis://setschool enrollment payload.");
  }
  const server = qr.searchParams.get("url");
  const school = qr.searchParams.get("school");
  const user = qr.searchParams.get("user");
  const key = qr.searchParams.get("key");
  if (!server || !school || !user || !key)
    return rejected(
      "The enrollment payload is missing school or account information.",
    );

  // WebUntis QR codes can carry a hostname instead of a complete origin.
  const host = server.includes("://") ? server : `https://${server}`;
  if (
    host.replace(/\/$/, "").toLowerCase() !== config.origin ||
    school !== config.school
  ) {
    return rejected(
      "The enrollment school or host differs from the selected school.",
    );
  }
  return { user, secret: decodeSecret(key) };
}

export function qrLogin(
  config: Configuration,
  transport: Transport,
  payload: string,
): OpenSession {
  const { user, secret } = readEnrollment(config, payload);
  const qrAuth = () => {
    const clientTime = Date.now();
    return { clientTime, user, otp: oneTimePassword(secret, clientTime) };
  };
  return async (signal) => {
    const method = "getUserData2017";
    const requestId = "webuntis-client";
    const reply = await transport.request(
      {
        operation: loginOperation,
        path: "/WebUntis/jsonrpc_intern.do",
        query: { m: method, school: config.school, v: "i2.2" },
        effect: "login",
        method: "POST",
        body: {
          jsonrpc: "2.0",
          id: requestId,
          method,
          params: [{ auth: qrAuth() }],
        },
        signal,
      },
      json,
    );
    const envelope = record(reply.data, reply.context, "enrollment response");
    if (envelope.id !== requestId || envelope.jsonrpc !== "2.0")
      return protocol(reply.context, "enrollment response");
    if (envelope.error !== undefined)
      return rejected(
        "School rejected QR enrollment. Generate a new code or check that app access is enabled.",
        reply.context,
      );
    const result = record(envelope.result, reply.context, "result");
    const userData = record(result.userData, reply.context, "userData");
    const tenantHint = optional(
      userData.tenantId,
      reply.context,
      "userData.tenantId",
      id,
    );
    const cookie = sessionCookie(reply.headers);
    if (!cookie) return protocol(reply.context, "enrollment session cookie");

    const minted = await mintToken(config, transport, signal, cookie);

    const session = await identify(
      config,
      transport,
      signal,
      "qr",
      minted.data,
      sessionCookie(minted.headers) ?? cookie,
      tenantHint,
    );
    return { ...session, qrAuth };
  };
}
