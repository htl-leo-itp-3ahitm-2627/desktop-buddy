import type { Connection } from "../connection.js";
import {
  compactDay,
  compactRange,
  compactTime,
  type DateRange,
  type LocalDateTime,
  numericId,
} from "../dates.js";
import { bool, id, optional, record, text } from "../decode.js";
import { type ErrorContext, WebUntisError } from "../errors.js";
import { type OperationOptions, protocol } from "../transport.js";
import { list, optionalList } from "./view.js";

export interface Homework {
  id: string;
  lessonId: string;
  assignedDate: string;
  dueDate: string;
  text: string;
  remark?: string;
  completed?: boolean;
}

export interface Exam {
  id: string;
  name: string;
  type?: string;
  start: LocalDateTime;
  end: LocalDateTime;
  subject?: string;
  description?: string;
  teachers?: string[];
  rooms?: string[];
  grade?: string;
}

export interface Absence {
  id: string;
  start: LocalDateTime;
  end: LocalDateTime;
  reasonId?: string;
  reason?: string;
  description?: string;
  excuseStatus?: string;
  excused?: boolean;
  editable?: boolean;
}

export interface Attendance {
  absences: Absence[];
  canReportAbsence?: boolean;
}

export interface Download {
  data: Uint8Array;
  contentType: string;
  contentDisposition?: string;
}

function attendanceStudent(
  connection: Connection,
  operation: string,
  requested?: string,
) {
  const { personId, role } = connection.identity(operation);
  const studentId = requested ?? (role === "STUDENT" ? personId : undefined);
  if (!studentId) {
    throw new WebUntisError(
      "UNAVAILABLE",
      "Provide the ID of a student whose attendance you can view.",
      { operation },
    );
  }
  return numericId(studentId, operation);
}

function responseData(value: unknown, context: ErrorContext) {
  return record(record(value, context, "response").data, context, "data");
}

function homework(value: unknown, context: ErrorContext): Homework {
  const item = record(value, context, "homework");
  return {
    id: id(item.id, context, "homework.id"),
    lessonId: id(item.lessonId, context, "homework.lessonId"),
    assignedDate: compactDay(item.date, context, "homework.date"),
    dueDate: compactDay(item.dueDate, context, "homework.dueDate"),
    text: text(item.text, context, "homework.text"),
    remark: optional(item.remark, context, "homework.remark", text),
    completed: optional(item.completed, context, "homework.completed", bool),
  };
}

export function homeworkClient(connection: Connection) {
  return {
    async list(range: DateRange, options?: OperationOptions) {
      const operation = "homework.list";
      return connection.run(
        {
          operation,
          path: "/WebUntis/api/homeworks/lessons",
          effect: "read",
          requiresCookie: true,
          query: compactRange(range, operation),
        },
        (value, context) =>
          list(
            responseData(value, context).homeworks,
            context,
            "homeworks",
            homework,
          ),
        options,
      );
    },
  };
}

export function examsClient(connection: Connection, timeZone?: string) {
  return {
    async list(
      range: DateRange & { classId?: string; withGrades?: boolean },
      options?: OperationOptions,
    ) {
      const operation = "exams.list";
      return connection.run(
        {
          operation,
          path: "/WebUntis/api/exams",
          effect: "read",
          requiresCookie: true,
          query: {
            ...compactRange(range, operation),
            klasseId:
              range.classId === undefined
                ? "-1"
                : numericId(range.classId, operation),
            withGrades: String(range.withGrades ?? false),
          },
        },
        (value, context): Exam[] =>
          list(
            responseData(value, context).exams,
            context,
            "exams",
            (entry) => {
              const item = record(entry, context, "exam");
              const date = compactDay(item.examDate, context, "exam.examDate");
              return {
                id: id(item.id, context, "exam.id"),
                name: text(item.name, context, "exam.name"),
                type: optional(item.examType, context, "exam.examType", text),
                start: {
                  date,
                  time: compactTime(item.startTime, context, "exam.startTime"),
                  timeZone,
                },
                end: {
                  date,
                  time: compactTime(item.endTime, context, "exam.endTime"),
                  timeZone,
                },
                subject: optional(item.subject, context, "exam.subject", text),
                description: optional(item.text, context, "exam.text", text),
                teachers: optionalList(
                  item.teachers,
                  context,
                  "exam.teachers",
                  (value) => text(value, context, "teacher"),
                ),
                rooms: optionalList(
                  item.rooms,
                  context,
                  "exam.rooms",
                  (value) => text(value, context, "room"),
                ),
                grade: optional(item.grade, context, "exam.grade", text),
              };
            },
          ),
        options,
      );
    },
  };
}

export function absencesClient(connection: Connection, timeZone?: string) {
  return {
    async list(
      range: DateRange & { studentId?: string; excuseStatusId?: string },
      options?: OperationOptions,
    ) {
      const operation = "absences.list";
      const studentId = attendanceStudent(
        connection,
        operation,
        range.studentId,
      );
      return connection.run(
        {
          operation,
          path: "/WebUntis/api/classreg/absences/students",
          effect: "read",
          requiresCookie: true,
          query: {
            ...compactRange(range, operation),
            studentId,
            excuseStatusId:
              range.excuseStatusId === undefined
                ? "-1"
                : numericId(range.excuseStatusId, operation),
          },
        },
        (value, context): Attendance => {
          const data = responseData(value, context);
          return {
            canReportAbsence: optional(
              data.showCreateAbsence,
              context,
              "showCreateAbsence",
              bool,
            ),
            absences: list(data.absences, context, "absences", (value) => {
              const item = record(value, context, "absence");
              return {
                id: id(item.id, context, "absence.id"),
                start: {
                  date: compactDay(
                    item.startDate,
                    context,
                    "absence.startDate",
                  ),
                  time: compactTime(
                    item.startTime,
                    context,
                    "absence.startTime",
                  ),
                  timeZone,
                },
                end: {
                  date: compactDay(item.endDate, context, "absence.endDate"),
                  time: compactTime(item.endTime, context, "absence.endTime"),
                  timeZone,
                },
                reasonId: optional(
                  item.reasonId,
                  context,
                  "absence.reasonId",
                  id,
                ),
                reason: optional(item.reason, context, "absence.reason", text),
                description: optional(item.text, context, "absence.text", text),
                excuseStatus: optional(
                  item.excuseStatus,
                  context,
                  "absence.excuseStatus",
                  text,
                ),
                excused: optional(
                  item.isExcused,
                  context,
                  "absence.isExcused",
                  bool,
                ),
                editable: optional(
                  item.canEdit,
                  context,
                  "absence.canEdit",
                  bool,
                ),
              };
            }),
          };
        },
        options,
      );
    },

    async downloadExcuseReport(
      range: DateRange & { studentId?: string },
      options?: Pick<OperationOptions, "signal">,
    ): Promise<Download> {
      const operation = "absences.downloadExcuseReport";
      const studentId = attendanceStudent(
        connection,
        operation,
        range.studentId,
      );
      const signal = connection.scope(operation, options?.signal);
      const { startDate, endDate } = compactRange(range, operation);
      const path = "/WebUntis/reports.do";
      const generated = await connection.run(
        {
          operation,
          path,
          effect: "write",
          requiresCookie: true,
          query: {
            name: "Excuse",
            format: "pdf",
            rpt_sd: startDate,
            rpt_ed: endDate,
            studentId,
            excuseStatusId: "-1",
            withLateness: "true",
            withAbsences: "true",
            execuseGroup: "2",
          },
        },
        (value, context) => {
          const meta = responseData(value, context);
          const messageId = id(meta.messageId, context, "messageId");
          const query = new URLSearchParams(
            text(meta.reportParams, context, "reportParams"),
          );
          query.set("msgId", messageId);
          return Object.fromEntries(query);
        },
        { signal },
      );

      return connection.download(
        {
          operation,
          path,
          effect: "read",
          requiresCookie: true,
          query: generated.data,
        },
        async (response, context) => {
          const data = new Uint8Array(await response.arrayBuffer());
          if (Buffer.from(data.subarray(0, 5)).toString("ascii") !== "%PDF-")
            return protocol(context, "PDF download");
          return {
            data,
            contentType:
              response.headers.get("content-type") ?? "application/pdf",
            contentDisposition:
              response.headers.get("content-disposition") ?? undefined,
          };
        },
        signal,
      );
    },
  };
}
