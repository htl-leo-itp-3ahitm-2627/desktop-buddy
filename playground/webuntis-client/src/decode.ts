import type { ErrorContext } from "./errors.js";
import { protocol } from "./transport.js";

export type Decode<T> = (value: unknown, context: ErrorContext) => T;

export function record(
  value: unknown,
  context: ErrorContext,
  field: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return protocol(context, field);
  return value as Record<string, unknown>;
}

export function array(
  value: unknown,
  context: ErrorContext,
  field: string,
): unknown[] {
  if (!Array.isArray(value)) return protocol(context, field);
  return value;
}

export function text(
  value: unknown,
  context: ErrorContext,
  field: string,
): string {
  if (typeof value !== "string") return protocol(context, field);
  return value;
}

export function bool(
  value: unknown,
  context: ErrorContext,
  field: string,
): boolean {
  if (typeof value !== "boolean") return protocol(context, field);
  return value;
}

export function integer(
  value: unknown,
  context: ErrorContext,
  field: string,
): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value))
    return protocol(context, field);
  return value;
}

export function id(
  value: unknown,
  context: ErrorContext,
  field: string,
): string {
  if (typeof value === "string" && value.length > 0) return value;
  return String(integer(value, context, field));
}

export function optional<T>(
  value: unknown,
  context: ErrorContext,
  field: string,
  decode: (value: unknown, context: ErrorContext, field: string) => T,
): T | undefined {
  if (value === undefined || value === null) return undefined;
  return decode(value, context, field);
}
