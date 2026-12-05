import { WebUntisError } from "./errors.js";

export type Fetch = (url: URL, init: RequestInit) => Promise<Response>;

export interface ClientOptions {
  host: string;
  school: string;
  /** School time zone, when known. Never inferred from the Node process. */
  timeZone?: string;
  timeoutMs?: number;
  /** Default off. Lifetime of validated read responses in milliseconds. */
  cacheTtlMs?: number;
  fetch?: Fetch;
}

function invalid(message: string): never {
  throw new WebUntisError("CONFIGURATION", message, { operation: "configure" });
}

export function schoolOrigin(value: string): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (
    url?.protocol !== "https:" ||
    url.origin !== value.replace(/\/$/, "").toLowerCase() ||
    !url.hostname.includes(".")
  ) {
    invalid("Provide a bare HTTPS origin for your WebUntis school.");
  }
  return url.origin;
}

export function configure(options: ClientOptions) {
  const origin = schoolOrigin(options.host);
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(options.school)) {
    invalid("Provide the technical school slug from your WebUntis account.");
  }
  const timeoutMs = options.timeoutMs ?? 10_000;
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647
  ) {
    invalid("timeoutMs must be an integer from 1 to 2147483647.");
  }
  const cacheTtlMs = options.cacheTtlMs ?? 0;
  if (!Number.isSafeInteger(cacheTtlMs) || cacheTtlMs < 0) {
    invalid("cacheTtlMs must be a non-negative safe integer.");
  }
  if (options.timeZone !== undefined) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: options.timeZone });
    } catch {
      invalid("Provide a valid school time zone identifier.");
    }
  }
  return {
    origin,
    school: options.school,
    timeZone: options.timeZone,
    timeoutMs,
    cacheTtlMs,
    fetch: options.fetch ?? globalThis.fetch,
  };
}

export type Configuration = ReturnType<typeof configure>;
