import type { Connection } from "../connection.js";
import {
  compactRange,
  type LocalDateTime,
  localDateTime,
  numericId,
} from "../dates.js";
import { bool, id, optional, record, text } from "../decode.js";
import type { OperationOptions } from "../transport.js";
import { envelopeList } from "./view.js";

export interface OfficeHour {
  id: string;
  start: LocalDateTime;
  end: LocalDateTime;
  teacherId: string;
  teacherName: string;
  rooms?: string;
  email?: string;
  phone?: string;
  registrationPossible: boolean;
  registered: boolean;
}

export function appointmentsClient(connection: Connection, timeZone?: string) {
  return {
    /** Reads office hours through the QR-enrolled mobile session. */
    async officeHours(
      query: { start: string; classId?: string },
      options?: OperationOptions,
    ) {
      const operation = "appointments.officeHours";
      const { startDate } = compactRange(
        { start: query.start, end: query.start },
        operation,
      );
      const klasseId =
        query.classId === undefined
          ? -1
          : Number(numericId(query.classId, operation));
      return connection.run(
        {
          operation,
          path: "/WebUntis/jsonrpc_intern.do",
          qrMethod: "getOfficeHours2017",
          effect: "read",
          body: { klasseId, startDate: Number(startDate) },
        },
        envelopeList("officeHours", (value, context): OfficeHour => {
          const item = record(value, context, "office hour");
          return {
            id: id(item.id, context, "officeHour.id"),
            start: localDateTime(
              item.startDateTime,
              context,
              "officeHour.startDateTime",
              timeZone,
            ),
            end: localDateTime(
              item.endDateTime,
              context,
              "officeHour.endDateTime",
              timeZone,
            ),
            teacherId: id(item.teacherId, context, "officeHour.teacherId"),
            teacherName: text(
              item.displayNameTeacher,
              context,
              "officeHour.displayNameTeacher",
            ),
            rooms: optional(
              item.displayNameRooms,
              context,
              "officeHour.displayNameRooms",
              text,
            ),
            email: optional(item.email, context, "officeHour.email", text),
            phone: optional(item.phone, context, "officeHour.phone", text),
            registrationPossible: bool(
              item.registrationPossible,
              context,
              "registrationPossible",
            ),
            registered: bool(item.registered, context, "registered"),
          };
        }),
        options,
      );
    },
  };
}
