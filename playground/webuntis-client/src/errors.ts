export type ErrorCode =
  | "CONFIGURATION"
  | "AUTHENTICATION"
  | "PERMISSION_DENIED"
  | "UNAVAILABLE"
  | "VALIDATION"
  | "PROTOCOL"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "CANCELLED"
  | "NETWORK"
  | "UPSTREAM"
  | "UNCERTAIN_WRITE";

export interface ErrorContext {
  operation: string;
  status?: number;
  requestId?: string;
  retryAfterMs?: number;
}

export class WebUntisError extends Error {
  override readonly name = "WebUntisError";

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly context: ErrorContext,
  ) {
    super(message);
  }
}
