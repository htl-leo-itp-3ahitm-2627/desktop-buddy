import {
  type PasswordCredentials,
  type PasswordLoginOptions,
  passwordLogin,
  qrLogin,
} from "./auth.js";
import { type ClientOptions, type Configuration, configure } from "./config.js";
import { Connection } from "./connection.js";
import { appointmentsClient } from "./resources/appointments.js";
import {
  absencesClient,
  examsClient,
  homeworkClient,
} from "./resources/class-register.js";
import { messagesClient } from "./resources/messages.js";
import { profileClient } from "./resources/profile.js";
import { timetableClient } from "./resources/timetable.js";
import type { OperationOptions } from "./transport.js";

export type {
  PasswordCredentials,
  PasswordLoginOptions,
  SessionInfo,
} from "./auth.js";
export type { ClientOptions, Fetch } from "./config.js";
export type { DateRange, LocalDateTime } from "./dates.js";
export { type ErrorCode, type ErrorContext, WebUntisError } from "./errors.js";
export type {
  Absence,
  Attendance,
  Exam,
  Homework,
} from "./resources/class-register.js";
export type {
  Announcement,
  Inbox,
  Message,
  MessageAttachment,
  MessageParticipant,
  MessagePermissions,
  RecipientGroup,
} from "./resources/messages.js";
export type {
  AccountProfile,
  ContactData,
  ContactUpdate,
  Dashboard,
} from "./resources/profile.js";
export type {
  CalendarEntry,
  CalendarEntryQuery,
  ResourceName,
  SchoolCalendar,
  TimetableDay,
  TimetablePeriod,
  TimetablePosition,
  TimetableQuery,
  TimetableResourceType,
} from "./resources/timetable.js";
export type { OperationOptions, Result } from "./transport.js";

export class WebUntisClient {
  readonly #config: Configuration;
  readonly #connection: Connection;
  readonly timetable: ReturnType<typeof timetableClient>;
  readonly absences: ReturnType<typeof absencesClient>;
  readonly exams: ReturnType<typeof examsClient>;
  readonly homework: ReturnType<typeof homeworkClient>;
  readonly messages: ReturnType<typeof messagesClient>;
  readonly profile: ReturnType<typeof profileClient>;
  readonly appointments: ReturnType<typeof appointmentsClient>;

  constructor(options: ClientOptions) {
    this.#config = configure(options);
    this.#connection = new Connection(this.#config);
    this.timetable = timetableClient(this.#connection, this.#config.timeZone);
    this.absences = absencesClient(this.#connection, this.#config.timeZone);
    this.exams = examsClient(this.#connection, this.#config.timeZone);
    this.homework = homeworkClient(this.#connection);
    this.messages = messagesClient(this.#connection);
    this.profile = profileClient(this.#connection);
    this.appointments = appointmentsClient(
      this.#connection,
      this.#config.timeZone,
    );
  }

  async loginWithPassword(
    credentials: PasswordCredentials,
    options: PasswordLoginOptions = {},
  ) {
    return this.#connection.login(
      passwordLogin(
        this.#config,
        this.#connection.transport,
        credentials,
        options.session,
      ),
      options,
    );
  }

  async loginWithQr(
    payload: string,
    options: Pick<OperationOptions, "signal"> = {},
  ) {
    return this.#connection.login(
      qrLogin(this.#config, this.#connection.transport, payload),
      options,
    );
  }

  logout(): void {
    this.#connection.logout();
  }
}
