import { integer, text } from "./decode.js";
import { type ErrorContext, WebUntisError } from "./errors.js";
import { protocol } from "./transport.js";

export interface DateRange {
  /** Inclusive school-local date in YYYY-MM-DD format. */
  start: string;
  /** Inclusive school-local date in YYYY-MM-DD format. */
  end: string;
}

export interface LocalDateTime {
  date: string;
  time: string;
  timeZone?: string;
  /** UTC ISO timestamp when WebUntis supplied an offset. */
  instant?: string;
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const dateTime =
  /^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?)(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/;

function validDate(value: string): boolean {
  if (!isoDate.test(value)) return false;
  const parsed = new Date(value);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function invalidInput(operation: string, message: string): never {
  throw new WebUntisError("VALIDATION", message, { operation });
}

export function dateRange(range: DateRange, operation: string) {
  if (
    !validDate(range.start) ||
    !validDate(range.end) ||
    range.start > range.end
  ) {
    return invalidInput(
      operation,
      "Provide an ordered date range in YYYY-MM-DD format.",
    );
  }
  return { start: range.start, end: range.end };
}

export function isoDay(
  value: unknown,
  context: ErrorContext,
  field: string,
): string {
  const day = text(value, context, field);
  if (!validDate(day)) return protocol(context, field);
  return day;
}

export function localDateTime(
  value: unknown,
  context: ErrorContext,
  field: string,
  timeZone?: string,
): LocalDateTime {
  const source = text(value, context, field);
  const match = dateTime.exec(source);
  if (!match?.[1] || !match[2]) return protocol(context, field);
  const date = isoDay(match[1], context, field);
  return {
    date,
    time: match[2],
    timeZone,
    instant: match[3] ? new Date(source).toISOString() : undefined,
  };
}

export function localDateTimeInput(value: string, operation: string) {
  try {
    localDateTime(value, { operation }, "date-time");
    return value;
  } catch {
    return invalidInput(
      operation,
      "Provide an ISO date and time in school-local time or with an offset.",
    );
  }
}

export function compactDay(
  value: unknown,
  context: ErrorContext,
  field: string,
): string {
  const day = String(integer(value, context, field)).replace(
    /^(\d{4})(\d{2})(\d{2})$/,
    "$1-$2-$3",
  );
  return isoDay(day, context, field);
}

export function compactTime(
  value: unknown,
  context: ErrorContext,
  field: string,
): string {
  const time = integer(value, context, field);
  const hours = Math.floor(time / 100);
  const minutes = time % 100;
  if (
    time < 0 ||
    hours > 24 ||
    minutes >= 60 ||
    (hours === 24 && minutes !== 0)
  ) {
    return protocol(context, field);
  }
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function compactRange(range: DateRange, operation: string) {
  const { start, end } = dateRange(range, operation);
  return {
    startDate: start.replaceAll("-", ""),
    endDate: end.replaceAll("-", ""),
  };
}

export function numericId(value: string, operation: string): string {
  if (!/^[1-9]\d*$/.test(value))
    return invalidInput(operation, "Provide an ID returned by WebUntis.");
  return value;
}
