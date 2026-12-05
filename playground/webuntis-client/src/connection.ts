import type { OpenSession, Session, SessionInfo } from "./auth.js";
import type { Configuration } from "./config.js";
import { type Decode, record } from "./decode.js";
import { type ErrorContext, WebUntisError } from "./errors.js";
import {
  type Call,
  cancelled,
  checkCancelled,
  json,
  type OperationOptions,
  protocol,
  type Result,
  Transport,
  uncertain,
  untilAborted,
} from "./transport.js";

type ResourceCall = Omit<Call, "signal" | "headers" | "effect"> & {
  effect: "read" | "write";
  requiresCookie?: boolean;
  qrMethod?: "getOfficeHours2017";
};

interface Lifetime {
  controller: AbortController;
  open: OpenSession;
  active?: ActiveSession;
}

interface ActiveSession {
  session: Session;
  renewal?: Promise<Session>;
}

function checkRestError(value: unknown, context: ErrorContext): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const body = value as {
    errorMessage?: unknown;
    data?: { error?: { data?: { messageKey?: unknown } } };
  };
  if (body.data?.error?.data?.messageKey === "ERR_TTVIEW_NOTALLOWED_ONDATE") {
    throw new WebUntisError(
      "PERMISSION_DENIED",
      "WebUntis denied access to this timetable date.",
      context,
    );
  }
  if (body.data?.error || body.errorMessage)
    protocol(context, "error envelope");
}

export class Connection {
  readonly transport: Transport;
  #current?: Lifetime;
  #cache = new Map<string, { expiresAt: number; result: Result<unknown> }>();
  #cacheVersion = 0;

  constructor(private readonly config: Configuration) {
    this.transport = new Transport(config);
  }

  async login(
    open: OpenSession,
    options: Pick<OperationOptions, "signal">,
  ): Promise<SessionInfo> {
    checkCancelled(options.signal, "login");
    this.logout();
    const lifetime = { controller: new AbortController(), open };
    this.#current = lifetime;
    const signal = this.signal(lifetime, options.signal);

    try {
      const session = await open(signal);
      checkCancelled(signal, "login");
      this.#current.active = { session };
      return { ...session.info };
    } catch (error) {
      if (this.#current === lifetime) this.logout();
      throw error;
    }
  }

  logout(): void {
    this.#current?.controller.abort();
    this.#current = undefined;
    this.invalidateCache();
  }

  private invalidateCache() {
    this.#cache.clear();
    this.#cacheVersion++;
  }

  private signal(lifetime: Lifetime, external?: AbortSignal) {
    const signal = lifetime.controller.signal;
    return external ? AbortSignal.any([signal, external]) : signal;
  }

  private async renew(
    lifetime: Lifetime,
    active: ActiveSession,
    session: Session,
    signal: AbortSignal,
    operation: string,
  ): Promise<Session> {
    checkCancelled(signal, operation);
    if (active.session !== session) return active.session;
    active.renewal ??= lifetime
      .open(lifetime.controller.signal)
      .then((renewed) => {
        checkCancelled(lifetime.controller.signal, operation);
        if (renewed.info.tenantId !== session.info.tenantId) {
          throw new WebUntisError(
            "AUTHENTICATION",
            "The renewed session belongs to a different school.",
            { operation },
          );
        }
        active.session = renewed;
        this.invalidateCache();
        return renewed;
      })
      .finally(() => {
        active.renewal = undefined;
      });
    try {
      return await untilAborted(active.renewal, signal);
    } catch (error) {
      checkCancelled(signal, operation);
      throw error;
    }
  }

  identity(operation: string): SessionInfo {
    const session = this.#current?.active?.session;
    if (!session) throw this.signInRequired(operation);
    return session.info;
  }

  private signInRequired(operation: string) {
    return new WebUntisError(
      "AUTHENTICATION",
      "Sign in to WebUntis before requesting data.",
      { operation },
    );
  }

  scope(operation: string, signal?: AbortSignal): AbortSignal {
    const lifetime = this.#current;
    if (!lifetime?.active) throw this.signInRequired(operation);
    return this.signal(lifetime, signal);
  }

  run<T>(
    call: ResourceCall,
    decode: Decode<T>,
    options: OperationOptions = {},
  ): Promise<Result<T>> {
    return this.execute(
      call,
      async (response, context) => {
        const raw = await json(response, context);
        let value = raw;
        if (call.qrMethod) {
          const envelope = record(raw, context, "RPC response");
          if (envelope.id !== "webuntis-client" || envelope.jsonrpc !== "2.0") {
            return protocol(context, "RPC response");
          }
          if (envelope.error !== undefined) {
            const error = record(envelope.error, context, "RPC error");
            if (error.code === -8520)
              throw new WebUntisError(
                "PERMISSION_DENIED",
                "WebUntis denied this action.",
                context,
              );
            if (error.code === -8509)
              throw new WebUntisError(
                "AUTHENTICATION",
                "WebUntis rejected the session.",
                context,
              );
            throw new WebUntisError(
              "UPSTREAM",
              "WebUntis rejected the mobile request.",
              context,
            );
          }
          value = envelope.result;
        } else {
          checkRestError(raw, context);
        }
        return { data: decode(value, context), raw };
      },
      options,
    );
  }

  async download<T>(
    call: ResourceCall,
    decode: (response: Response, context: ErrorContext) => Promise<T>,
    signal: AbortSignal,
  ): Promise<T> {
    const result = await this.execute(
      call,
      async (response, context) => ({ data: await decode(response, context) }),
      { signal },
    );
    return result.data;
  }

  private async execute<T>(
    call: ResourceCall,
    decode: (response: Response, context: ErrorContext) => Promise<Result<T>>,
    options: OperationOptions,
  ): Promise<Result<T>> {
    const lifetime = this.#current;
    const active = lifetime?.active;
    if (!lifetime || !active) {
      throw this.signInRequired(call.operation);
    }

    const signal = this.signal(lifetime, options.signal);
    checkCancelled(signal, call.operation);
    let session = active.session;
    const canCache = call.effect === "read" && this.config.cacheTtlMs > 0;
    const cacheKey = JSON.stringify([
      call.operation,
      call.path,
      call.query,
      call.body,
    ]);
    const send = async (active: Session) => {
      if (
        call.requiresCookie &&
        !active.headers.cookie?.startsWith("JSESSIONID=")
      ) {
        throw new WebUntisError(
          "UNAVAILABLE",
          "This operation requires a WebUntis session cookie. Try QR enrollment if your school offers it.",
          { operation: call.operation },
        );
      }
      if (call.qrMethod) {
        if (!active.qrAuth) {
          throw new WebUntisError(
            "UNAVAILABLE",
            "This mobile operation requires QR sign-in.",
            { operation: call.operation },
          );
        }
        return this.transport.request(
          {
            ...call,
            headers: active.headers,
            method: "POST",
            query: { m: call.qrMethod, school: this.config.school, v: "i2.2" },
            body: {
              jsonrpc: "2.0",
              id: "webuntis-client",
              method: call.qrMethod,
              params: [
                {
                  ...(call.body as Record<string, unknown>),
                  auth: active.qrAuth(),
                },
              ],
            },
            signal,
          },
          decode,
        );
      }
      return this.transport.request(
        { ...call, headers: active.headers, signal },
        decode,
      );
    };

    if (call.effect === "write") this.invalidateCache();
    const previous = session;
    if (
      call.effect === "read" &&
      session.expiresAt !== undefined &&
      session.expiresAt <= Date.now()
    ) {
      session = await this.renew(
        lifetime,
        active,
        session,
        signal,
        call.operation,
      );
    }
    if (canCache) {
      const cached = this.#cache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now())
        return this.result(cached.result as Result<T>, options);
      this.#cache.delete(cacheKey);
    }

    let cacheVersion = this.#cacheVersion;
    try {
      const reply = await send(session).catch(async (error: unknown) => {
        if (
          call.effect !== "read" ||
          !(error instanceof WebUntisError) ||
          error.code !== "AUTHENTICATION" ||
          session !== previous
        )
          throw error;
        const renewed = await this.renew(
          lifetime,
          active,
          session,
          signal,
          call.operation,
        );
        cacheVersion = this.#cacheVersion;
        return send(renewed);
      });
      if (signal.aborted) {
        if (call.effect === "write") {
          throw uncertain(reply.context);
        }
        throw cancelled(call.operation);
      }
      if (canCache && cacheVersion === this.#cacheVersion) {
        this.#cache.set(cacheKey, {
          expiresAt: Date.now() + this.config.cacheTtlMs,
          result: reply.data,
        });
      }
      return this.result(reply.data, options);
    } finally {
      if (call.effect === "write") this.invalidateCache();
    }
  }

  private result<T>(result: Result<T>, options: OperationOptions): Result<T> {
    return structuredClone(options.raw ? result : { data: result.data });
  }
}
