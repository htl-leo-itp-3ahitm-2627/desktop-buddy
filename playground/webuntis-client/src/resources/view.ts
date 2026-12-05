import { array, type Decode, optional, record } from "../decode.js";
import type { ErrorContext } from "../errors.js";

export function view(version: number, path: string) {
  return `/WebUntis/api/rest/view/v${version}/${path}`;
}

export function list<T>(
  value: unknown,
  context: ErrorContext,
  field: string,
  decode: Decode<T>,
): T[] {
  return array(value, context, field).map((entry) => decode(entry, context));
}

export function optionalList<T>(
  value: unknown,
  context: ErrorContext,
  field: string,
  decode: Decode<T>,
): T[] | undefined {
  return optional(value, context, field, (entries) =>
    list(entries, context, field, decode),
  );
}

export function envelopeList<T>(key: string, decode: Decode<T>): Decode<T[]> {
  return (value, context) =>
    list(record(value, context, "response")[key], context, key, decode);
}
