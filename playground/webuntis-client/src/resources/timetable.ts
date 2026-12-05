import type { Connection } from "../connection.js";
import {
  compactDay,
  compactTime,
  type DateRange,
  dateRange,
  invalidInput,
  isoDay,
  type LocalDateTime,
  localDateTime,
  localDateTimeInput,
  numericId,
} from "../dates.js";
import { id, optional, record, text } from "../decode.js";
import { type ErrorContext, WebUntisError } from "../errors.js";
import type { OperationOptions } from "../transport.js";
import { list, optionalList, view } from "./view.js";

const formatFields = {
  CLASS: "classFormat",
  TEACHER: "teacherFormat",
  SUBJECT: "subjectFormat",
  ROOM: "roomFormat",
  STUDENT: "studentFormat",
} as const;

export type TimetableResourceType = keyof typeof formatFields;

export interface TimetableQuery extends DateRange {
  resourceType: TimetableResourceType;
  resourceIds: readonly string[];
  formatId: string;
  periodTypes?: readonly string[];
}

export interface ResourceName {
  id?: string;
  type?: string;
  shortName?: string;
  longName?: string;
  displayName?: string;
  status?: string;
}

export interface TimetablePosition {
  current?: ResourceName;
  removed?: ResourceName;
}

export interface TimetablePeriod {
  /** A grid entry can represent multiple source periods. */
  ids: string[];
  start: LocalDateTime;
  end: LocalDateTime;
  status: string;
  statusDetail?: string;
  type: string;
  positions: TimetablePosition[][];
  lessonInfo?: string;
  substitutionText?: string;
  texts?: { type: string; text: string }[];
}

export interface TimetableDay {
  date: string;
  resourceType?: string;
  resource?: ResourceName;
  status?: string;
  periods: TimetablePeriod[];
}

export interface CalendarEntryQuery {
  resourceType: TimetableResourceType;
  resourceId: string;
  startDateTime: string;
  endDateTime: string;
}

export interface CalendarEntry {
  id: string;
  lessonId?: string;
  start: LocalDateTime;
  end: LocalDateTime;
  subject?: ResourceName;
  teachers?: ResourceName[];
}

export interface SchoolCalendar {
  schoolYearId: string;
  holidays?: { id?: string; name?: string; start: string; end: string }[];
  timeGrid?: { name?: string; startTime: string; endTime: string }[];
}

const elementTypes: Record<TimetableResourceType, string> = {
  CLASS: "1",
  TEACHER: "2",
  SUBJECT: "3",
  ROOM: "4",
  STUDENT: "5",
};

function namedResource(value: unknown, context: ErrorContext): ResourceName {
  const item = record(value, context, "resource");
  return {
    id: optional(item.id, context, "resource.id", id),
    type: optional(item.type, context, "resource.type", text),
    shortName: optional(item.shortName, context, "resource.shortName", text),
    longName: optional(item.longName, context, "resource.longName", text),
    displayName: optional(
      item.displayName,
      context,
      "resource.displayName",
      text,
    ),
    status: optional(item.status, context, "resource.status", text),
  };
}

function formats(
  value: unknown,
  context: ErrorContext,
): Partial<Record<TimetableResourceType, string>> {
  const grid = record(value, context, "timetable grid");
  const result: Partial<Record<TimetableResourceType, string>> = {};
  for (const type of Object.keys(formatFields) as TimetableResourceType[]) {
    const field = formatFields[type];
    const format = optional(grid[field], context, field, id);
    if (format !== undefined) result[type] = format;
  }
  return result;
}

function position(value: unknown, context: ErrorContext): TimetablePosition {
  const item = record(value, context, "position");
  return {
    current: optional(item.current, context, "position.current", namedResource),
    removed: optional(item.removed, context, "position.removed", namedResource),
  };
}

function decodeDays(
  value: unknown,
  context: ErrorContext,
  timeZone?: string,
): TimetableDay[] {
  const body = record(value, context, "timetable entries");
  return list(body.days, context, "days", (entry) => {
    const day = record(entry, context, "day");
    return {
      date: isoDay(day.date, context, "day.date"),
      resourceType: optional(day.resourceType, context, "resourceType", text),
      resource: optional(day.resource, context, "day.resource", namedResource),
      status: optional(day.status, context, "day.status", text),
      periods: list(day.gridEntries, context, "gridEntries", (item) => {
        const period = record(item, context, "period");
        const duration = record(period.duration, context, "duration");
        const positions = [
          "position1",
          "position2",
          "position3",
          "position4",
        ].map((key) => optionalList(period[key], context, key, position) ?? []);
        return {
          ids: list(period.ids, context, "period.ids", (source) =>
            id(source, context, "period.id"),
          ),
          start: localDateTime(
            duration.start,
            context,
            "duration.start",
            timeZone,
          ),
          end: localDateTime(duration.end, context, "duration.end", timeZone),
          status: text(period.status, context, "period.status"),
          statusDetail: optional(
            period.statusDetail,
            context,
            "period.statusDetail",
            text,
          ),
          type: text(period.type, context, "period.type"),
          positions,
          lessonInfo: optional(period.lessonInfo, context, "lessonInfo", text),
          substitutionText: optional(
            period.substitutionText,
            context,
            "substitutionText",
            text,
          ),
          texts: optionalList(period.texts, context, "texts", (value) => {
            const item = record(value, context, "period text");
            return {
              type: text(item.type, context, "text.type"),
              text: text(item.text, context, "text.text"),
            };
          }),
        };
      }),
    };
  });
}

function calendarDay(value: unknown, context: ErrorContext, field: string) {
  if (typeof value === "string") {
    return /^\d{8}$/.test(value)
      ? compactDay(Number(value), context, field)
      : isoDay(value, context, field);
  }
  return compactDay(value, context, field);
}

function decodeCalendar(value: unknown, context: ErrorContext): SchoolCalendar {
  const body = record(value, context, "app data");
  const year = record(body.currentSchoolYear, context, "currentSchoolYear");
  const grid = optional(year.timeGrid, context, "timeGrid", record);
  return {
    schoolYearId: id(year.id, context, "currentSchoolYear.id"),
    holidays: optionalList(body.holidays, context, "holidays", (value) => {
      const item = record(value, context, "holiday");
      return {
        id: optional(item.id, context, "holiday.id", id),
        name: optional(
          item.name ?? item.shortName,
          context,
          "holiday.name",
          text,
        ),
        start: calendarDay(
          item.startDate ?? item.start,
          context,
          "holiday.startDate",
        ),
        end: calendarDay(item.endDate ?? item.end, context, "holiday.endDate"),
      };
    }),
    timeGrid: optionalList(grid?.units, context, "timeGrid.units", (value) => {
      const item = record(value, context, "time grid unit");
      return {
        name: optional(item.name, context, "timeGrid.name", text),
        startTime: compactTime(item.startTime, context, "timeGrid.startTime"),
        endTime: compactTime(item.endTime, context, "timeGrid.endTime"),
      };
    }),
  };
}

function timetableEntries(
  connection: Connection,
  timeZone: string | undefined,
  query: TimetableQuery,
  options?: OperationOptions,
) {
  const operation = "timetable.entries";
  const range = dateRange(query, operation);
  if (
    !Object.hasOwn(formatFields, query.resourceType) ||
    query.resourceIds.length === 0
  ) {
    return invalidInput(
      operation,
      "Choose a timetable resource type and at least one resource ID.",
    );
  }
  return connection.run(
    {
      operation,
      path: view(1, "timetable/entries"),
      effect: "read",
      query: {
        ...range,
        format: numericId(query.formatId, operation),
        resourceType: query.resourceType,
        resources: query.resourceIds
          .map((value) => numericId(value, operation))
          .join(","),
        periodTypes: (query.periodTypes ?? []).join(","),
        timetableType: "STANDARD",
        layout: "START_TIME",
      },
    },
    (value, context) => decodeDays(value, context, timeZone),
    options,
  );
}

export function timetableClient(connection: Connection, timeZone?: string) {
  return {
    formats(options?: OperationOptions) {
      return connection.run(
        {
          operation: "timetable.formats",
          path: view(1, "timetable/grid"),
          effect: "read",
          query: { timetableType: "STANDARD" },
        },
        formats,
        options,
      );
    },

    async entries(query: TimetableQuery, options?: OperationOptions) {
      return timetableEntries(connection, timeZone, query, options);
    },

    async personal(
      query: DateRange & { formatId: string },
      options?: OperationOptions,
    ) {
      const operation = "timetable.personal";
      const { personId, role } = connection.identity(operation);
      if (!personId || (role !== "STUDENT" && role !== "TEACHER")) {
        throw new WebUntisError(
          "UNAVAILABLE",
          "This account does not expose a personal student or teacher timetable.",
          { operation },
        );
      }
      return timetableEntries(
        connection,
        timeZone,
        { ...query, resourceType: role, resourceIds: [personId] },
        options,
      );
    },

    async classes(range: DateRange, options?: OperationOptions) {
      const operation = "timetable.classes";
      return connection.run(
        {
          operation,
          path: view(1, "timetable/filter"),
          effect: "read",
          query: {
            ...dateRange(range, operation),
            resourceType: "CLASS",
            timetableType: "STANDARD",
          },
        },
        (value, context) =>
          list(
            record(value, context, "timetable filter").classes,
            context,
            "classes",
            (entry) =>
              namedResource(
                record(entry, context, "class result").class,
                context,
              ),
          ),
        options,
      );
    },

    async details(query: CalendarEntryQuery, options?: OperationOptions) {
      const operation = "timetable.details";
      if (!Object.hasOwn(elementTypes, query.resourceType))
        return invalidInput(operation, "Choose a timetable resource type.");
      return connection.run(
        {
          operation,
          path: view(2, "calendar-entry/detail"),
          effect: "read",
          query: {
            elementId: numericId(query.resourceId, operation),
            elementType: elementTypes[query.resourceType],
            startDateTime: localDateTimeInput(query.startDateTime, operation),
            endDateTime: localDateTimeInput(query.endDateTime, operation),
            homeworkOption: "DUE",
          },
        },
        (value, context): CalendarEntry[] =>
          list(
            record(value, context, "calendar detail").calendarEntries,
            context,
            "calendarEntries",
            (entry) => {
              const item = record(entry, context, "calendar entry");
              const lesson = optional(item.lesson, context, "lesson", record);
              return {
                id: id(item.id, context, "entry.id"),
                lessonId: optional(lesson?.id, context, "lesson.id", id),
                start: localDateTime(
                  item.startDateTime,
                  context,
                  "startDateTime",
                  timeZone,
                ),
                end: localDateTime(
                  item.endDateTime,
                  context,
                  "endDateTime",
                  timeZone,
                ),
                subject: optional(
                  item.subject,
                  context,
                  "subject",
                  namedResource,
                ),
                teachers: optionalList(
                  item.teachers,
                  context,
                  "teachers",
                  namedResource,
                ),
              };
            },
          ),
        options,
      );
    },

    calendar(options?: OperationOptions) {
      return connection.run(
        {
          operation: "timetable.calendar",
          path: view(1, "app/data"),
          effect: "read",
        },
        decodeCalendar,
        options,
      );
    },
  };
}
