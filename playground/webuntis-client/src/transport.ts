import { setTimeout as delay } from "node:timers/promises";
import type { Configuration } from "./config.js";
import { type ErrorContext, WebUntisError } from "./errors.js";

export interface OperationOptions {
  signal?: AbortSignal;
  raw?: boolean;
}

export interface Result<T> {
  data: T;
  raw?: unknown;
}

export type Effect = "read" | "write" | "login";

export interface Call {
  operation: string;
  path: string;
  effect: Effect;
  method?: "GET" | "HEAD" | "POST" | "PUT" | "DELETE";
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
}

export interface Reply<T> {
  data: T;
  headers: Headers;
  context: ErrorContext;
}

type Decoder<T> = (response: Response, context: ErrorContext) => Promise<T>;

const retryable = new Set([408, 429, 502, 503, 504]);
const maxAttempts = 3;
const maxRetryDelayMs = 5_000;

export function cancelled(operation: string) {
  return new WebUntisError("CANCELLED", "Request was cancelled.", {
    operation,
  });
}

export function checkCancelled(
  signal: AbortSignal | undefined,
  operation: string,
) {
  if (signal?.aborted) throw cancelled(operation);
}

/** Also bounds custom transports that do not observe the fetch signal. */
export async function untilAborted<T>(
  work: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  let abort!: () => void;
  const interruption = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });

  try {
    return await Promise.race([work, interruption]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

function retryAfter(value: string | null): number | undefined {
  if (value === null) return undefined;
  const ms = /^\d+$/.test(value)
    ? Number(value) * 1_000
    : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined;
}

function responseContext(response: Response, operation: string): ErrorContext {
  const context: ErrorContext = { operation, status: response.status };
  const requestId =
    response.headers.get("requestid") ?? response.headers.get("x-request-id");
  if (requestId && /^[A-Za-z0-9_-]{1,80}$/.test(requestId)) {
    context.requestId = requestId;
  }
  const retryAfterMs = retryAfter(response.headers.get("retry-after"));
  if (retryAfterMs !== undefined) context.retryAfterMs = retryAfterMs;
  return context;
}

export function uncertain(context: ErrorContext) {
  return new WebUntisError(
    "UNCERTAIN_WRITE",
    "WebUntis may have applied the change. Check server state before trying again.",
    context,
  );
}

function httpError(status: number, context: ErrorContext, effect: Effect) {
  if (status >= 300 && status < 400) {
    if (effect === "write") return uncertain(context);
    if (effect === "login") {
      return new WebUntisError(
        "AUTHENTICATION",
        "Login redirected. Check the school URL or use another login method.",
        context,
      );
    }
    return new WebUntisError(
      "PROTOCOL",
      "WebUntis redirected the request.",
      context,
    );
  }
  if (effect === "login" && [400, 401, 403, 404, 422].includes(status)) {
    return new WebUntisError(
      "AUTHENTICATION",
      "School rejected this login. Check the account and school slug or try another login method.",
      context,
    );
  }
  if (status === 401)
    return new WebUntisError(
      "AUTHENTICATION",
      "WebUntis rejected the session.",
      context,
    );
  if (status === 403)
    return new WebUntisError(
      "PERMISSION_DENIED",
      "WebUntis denied this action.",
      context,
    );
  if ([404, 405, 410, 501].includes(status)) {
    return new WebUntisError(
      "UNAVAILABLE",
      "This WebUntis capability is unavailable for the current session.",
      context,
    );
  }
  if ([400, 409, 422].includes(status))
    return new WebUntisError(
      "VALIDATION",
      "WebUntis rejected the submitted values.",
      context,
    );
  if (status === 429)
    return new WebUntisError(
      "RATE_LIMITED",
      "WebUntis rate limited the request.",
      context,
    );
  if (effect === "write" && (status === 408 || status >= 500))
    return uncertain(context);
  return new WebUntisError(
    "UPSTREAM",
    "WebUntis returned an unexpected HTTP status.",
    context,
  );
}

export function protocol(context: ErrorContext, field: string): never {
  throw new WebUntisError(
    "PROTOCOL",
    `Unexpected WebUntis response at ${field}.`,
    context,
  );
}

export async function json(
  response: Response,
  context: ErrorContext,
): Promise<unknown> {
  const body = await response.text();
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return protocol(context, "JSON body");
  }
}

export class Transport {
  constructor(private readonly config: Configuration) {}

  async request<T>(call: Call, decode: Decoder<T>): Promise<Reply<T>> {
    for (let attempt = 1; ; attempt++) {
      checkCancelled(call.signal, call.operation);
      try {
        return await this.send(call, decode);
      } catch (error) {
        if (
          !(error instanceof WebUntisError) ||
          call.effect !== "read" ||
          attempt >= maxAttempts
        )
          throw error;
        if (
          error.code !== "NETWORK" &&
          !retryable.has(error.context.status ?? 0)
        )
          throw error;

        const waitMs = error.context.retryAfterMs ?? 100 * 2 ** (attempt - 1);
        if (waitMs > maxRetryDelayMs) throw error;
        try {
          await delay(waitMs, undefined, { signal: call.signal });
        } catch {
          throw cancelled(call.operation);
        }
      }
    }
  }

  private async send<T>(call: Call, decode: Decoder<T>): Promise<Reply<T>> {
    const url = new URL(this.config.origin);
    url.pathname = call.path;
    url.search = new URLSearchParams(call.query).toString();

    const headers = new Headers(call.headers);
    if (!headers.has("accept")) headers.set("accept", "application/json");
    if (call.body !== undefined)
      headers.set("content-type", "application/json");

    const timeout = AbortSignal.timeout(this.config.timeoutMs);
    const signal = AbortSignal.any([
      timeout,
      ...(call.signal ? [call.signal] : []),
    ]);
    let context: ErrorContext = { operation: call.operation };
    const fetchResponse = async () => {
      const response = await this.config.fetch(url, {
        method: call.method ?? "GET",
        headers,
        body: JSON.stringify(call.body),
        redirect: "manual",
        signal,
      });

      context = responseContext(response, call.operation);
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw httpError(response.status, context, call.effect);
      }
      return {
        data: await decode(response, context),
        headers: response.headers,
        context,
      };
    };

    try {
      return await untilAborted(fetchResponse(), signal);
    } catch (error) {
      if (error instanceof WebUntisError) {
        if (error.code === "PROTOCOL" && call.effect === "write")
          throw uncertain(context);
        throw error;
      }
      if (call.effect === "write") throw uncertain(context);
      checkCancelled(call.signal, call.operation);
      if (timeout.aborted)
        throw new WebUntisError(
          "TIMEOUT",
          "WebUntis request timed out.",
          context,
        );
      throw new WebUntisError(
        "NETWORK",
        "Could not complete the WebUntis request.",
        context,
      );
    }
  }
}
