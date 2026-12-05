import { describe, expect, it } from "vitest";
import { WebUntisClient } from "../src/index.js";
import { mockFetch, password, responseHeaders, school } from "./fixtures.js";

const range = { start: "2028-02-29", end: "2028-03-04" };
const timeZone = "Europe/Vienna";
const timetableQuery = {
  ...range,
  resourceType: "STUDENT",
  resourceIds: ["5"],
  formatId: "3",
} as const;

async function signedIn({
  cookie = true,
  role = "STUDENT",
  cacheTtlMs = 0,
} = {}) {
  const { fetch } = mockFetch();
  const headers = new Headers({ "set-cookie": "Tenant-Id=4321" });
  if (cookie)
    headers.append("set-cookie", "JSESSIONID=student-cookie; Path=/WebUntis");
  fetch
    .mockResolvedValueOnce(Response.json({ jwt: "sample-token" }, { headers }))
    .mockResolvedValueOnce(
      Response.json({
        schoolYear: { id: 17 },
        user: { role, person: { id: 5 } },
      }),
    );
  const client = new WebUntisClient({ ...school, fetch, timeZone, cacheTtlMs });
  await client.loginWithPassword(password);
  return { client, fetch };
}

describe("timetable", () => {
  it("lists school format IDs, classes and the current school calendar", async () => {
    const { client, fetch } = await signedIn();
    fetch
      .mockResolvedValueOnce(
        Response.json({
          studentFormat: 3,
          classFormat: "10",
          teacherFormat: null,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          classes: [{ class: { id: 20, shortName: "Class A" } }],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          currentSchoolYear: {
            id: 17,
            timeGrid: { units: [{ name: "1", startTime: 800, endTime: 2400 }] },
          },
          holidays: [
            {
              id: 1,
              name: "School closure",
              startDate: 20280229,
              endDate: 20280301,
            },
          ],
        }),
      )
      .mockResolvedValueOnce(Response.json({ currentSchoolYear: { id: 17 } }));

    await expect(client.timetable.formats()).resolves.toStrictEqual({
      data: { STUDENT: "3", CLASS: "10" },
    });
    await expect(client.timetable.classes(range)).resolves.toMatchObject({
      data: [{ id: "20", shortName: "Class A" }],
    });
    expect(fetch.mock.calls[3]?.[0].searchParams.get("resourceType")).toBe(
      "CLASS",
    );
    await expect(client.timetable.calendar()).resolves.toMatchObject({
      data: {
        schoolYearId: "17",
        holidays: [
          {
            id: "1",
            name: "School closure",
            start: "2028-02-29",
            end: "2028-03-01",
          },
        ],
        timeGrid: [{ name: "1", startTime: "08:00", endTime: "24:00" }],
      },
    });
    await expect(client.timetable.calendar()).resolves.toMatchObject({
      data: { schoolYearId: "17" },
    });
  });

  it("accepts date strings on the school calendar without converting the time zone", async () => {
    const { client, fetch } = await signedIn();
    fetch.mockResolvedValueOnce(
      Response.json({
        currentSchoolYear: { id: 17 },
        holidays: [
          { shortName: "School closure", start: "2028-02-29", end: "20280301" },
        ],
      }),
    );
    await expect(client.timetable.calendar()).resolves.toMatchObject({
      data: {
        schoolYearId: "17",
        holidays: [
          { name: "School closure", start: "2028-02-29", end: "2028-03-01" },
        ],
      },
    });
  });

  it("preserves school-local times, multiple IDs, cancellations and room substitutions", async () => {
    const { client, fetch } = await signedIn();
    const data = {
      days: [
        {
          date: range.start,
          resourceType: "STUDENT",
          resource: { id: 5 },
          status: "REGULAR",
          gridEntries: [
            {
              ids: [9, 11],
              duration: {
                start: "2028-02-29T08:00",
                end: "2028-02-29T08:45:00+01:00",
              },
              status: "SUBSTITUTION",
              statusDetail: "MOVED",
              type: "NORMAL_TEACHING_PERIOD",
              position2: [
                {
                  current: {
                    type: "ROOM",
                    shortName: "B1",
                    longName: "Room B1",
                    displayName: "Lab B",
                    status: "ADDED",
                  },
                  removed: { type: "ROOM", shortName: "A1" },
                },
              ],
              texts: [{ type: "LESSON_INFO", text: "Visit the lab." }],
              substitutionText: "Room changed.",
            },
            {
              ids: [10],
              duration: { start: "2028-02-29T10:00", end: "2028-02-29T10:45" },
              status: "CANCEL",
              type: "NORMAL_TEACHING_PERIOD",
            },
          ],
        },
      ],
      addedField: "retained",
    };
    fetch
      .mockResolvedValueOnce(Response.json(data))
      .mockResolvedValueOnce(Response.json({ days: [] }));
    const result = await client.timetable.personal(
      { ...range, formatId: "3" },
      { raw: true },
    );
    expect(result.raw).toEqual(data);
    expect(result.data[0]?.periods).toMatchObject([
      {
        ids: ["9", "11"],
        status: "SUBSTITUTION",
        start: {
          date: range.start,
          time: "08:00",
          timeZone,
          instant: undefined,
        },
        end: {
          date: range.start,
          time: "08:45:00",
          timeZone,
          instant: "2028-02-29T07:45:00.000Z",
        },
        positions: [
          [],
          [{ current: { shortName: "B1" }, removed: { shortName: "A1" } }],
          [],
          [],
        ],
        texts: [{ type: "LESSON_INFO", text: "Visit the lab." }],
      },
      { ids: ["10"], status: "CANCEL" },
    ]);
    expect(fetch.mock.calls[2]?.[0].searchParams.get("resources")).toBe("5");
    await expect(
      client.timetable.entries({
        ...timetableQuery,
        end: range.start,
        periodTypes: ["EXAM", "EVENT"],
      }),
    ).resolves.toEqual({ data: [] });
    expect(fetch.mock.calls[3]?.[0].searchParams.get("periodTypes")).toBe(
      "EXAM,EVENT",
    );
    expect(responseHeaders(fetch, 3).get("x-webuntis-api-school-year-id")).toBe(
      "17",
    );
  });

  it("uses the v2 calendar detail contract", async () => {
    const { client, fetch } = await signedIn();
    fetch.mockResolvedValueOnce(
      Response.json({
        calendarEntries: [
          {
            id: 6,
            lesson: { id: 9 },
            startDateTime: "2028-02-29T08:00:45.001Z",
            endDateTime: "2028-02-29T09:00:00Z",
            subject: { id: 2, shortName: "Math" },
            teachers: [{ id: 3, shortName: "Teacher A" }],
          },
          {
            id: 7,
            startDateTime: "2028-02-29T10:00",
            endDateTime: "2028-02-29T11:00",
          },
        ],
      }),
    );
    await expect(
      client.timetable.details({
        resourceType: "STUDENT",
        resourceId: "5",
        startDateTime: "2028-02-29T00:00",
        endDateTime: "2028-02-29T23:59",
      }),
    ).resolves.toMatchObject({
      data: [
        {
          id: "6",
          lessonId: "9",
          subject: { id: "2" },
          teachers: [{ id: "3" }],
        },
        { id: "7", lessonId: undefined },
      ],
    });
    expect(fetch.mock.calls[2]?.[0].pathname).toBe(
      "/WebUntis/api/rest/view/v2/calendar-entry/detail",
    );
    expect(fetch.mock.calls[2]?.[0].searchParams.get("elementType")).toBe("5");
  });

  it.each([
    { start: "02/29/2028" },
    { start: "2027-02-29" },
    { start: "2028-13-01" },
    { end: "invalid" },
    { end: "2028-01-01" },
    { resourceIds: [] },
    { resourceIds: ["../profile"] },
    { formatId: "0" },
    { resourceType: "not-a-type" as "STUDENT" },
  ])(
    "rejects invalid timetable input %# without dispatch",
    async (overrides) => {
      const { client, fetch } = await signedIn();
      await expect(
        client.timetable.entries({ ...timetableQuery, ...overrides }),
      ).rejects.toMatchObject({ code: "VALIDATION" });
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );

  it("rejects invalid detail times and unsupported account roles", async () => {
    const { client, fetch } = await signedIn({ role: "PARENT" });
    await expect(
      client.timetable.personal({ ...range, formatId: "3" }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
    for (const query of [
      { resourceType: "invalid" as "STUDENT" },
      { startDateTime: "2028-02-29T24:50" },
    ]) {
      await expect(
        client.timetable.details({
          resourceType: "STUDENT",
          resourceId: "5",
          startDateTime: "2028-02-29T00:00",
          endDateTime: "2028-02-29T23:59",
          ...query,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION" });
    }
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("reports a malformed timetable array with request diagnostics", async () => {
    const { client, fetch } = await signedIn();
    fetch.mockResolvedValueOnce(
      Response.json({ days: {} }, { headers: { requestid: "response-id" } }),
    );
    await expect(
      client.timetable.entries(timetableQuery),
    ).rejects.toMatchObject({
      code: "PROTOCOL",
      context: {
        operation: "timetable.entries",
        status: 200,
        requestId: "response-id",
      },
    });
  });

  it("handles an account without person metadata", async () => {
    const { fetch, login } = mockFetch();
    login();
    const client = new WebUntisClient({ ...school, fetch });
    await client.loginWithPassword(password);
    await expect(
      client.timetable.personal({ ...range, formatId: "3" }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
});

describe("attendance, homework and exams", () => {
  it("normalizes the companion reads and keeps the response available on request", async () => {
    const { client, fetch } = await signedIn();
    const attendance = {
      data: {
        showCreateAbsence: true,
        absences: [
          {
            id: 2,
            startDate: 20280229,
            startTime: 800,
            endDate: 20280301,
            endTime: 900,
            reasonId: 3,
            reason: "Medical",
            text: "Reported",
            isExcused: true,
            canEdit: false,
            excuseStatus: "EXCUSED",
            newField: null,
          },
        ],
      },
    };
    fetch
      .mockResolvedValueOnce(Response.json(attendance))
      .mockResolvedValueOnce(
        Response.json({
          data: {
            homeworks: [
              {
                id: 30,
                lessonId: 40,
                date: 20280229,
                dueDate: 20280301,
                text: "Read chapter 3",
                remark: null,
                completed: false,
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: {
            exams: [
              {
                id: 50,
                name: "Test",
                examType: "WRITTEN",
                examDate: 20280229,
                startTime: 830,
                endTime: 915,
                subject: "Math",
                text: "Algebra",
                teachers: ["Teacher A"],
                rooms: ["Room B"],
                grade: "A",
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ data: { exams: [] } }))
      .mockResolvedValueOnce(Response.json({ data: { absences: [] } }));
    await expect(
      client.absences.list(range, { raw: true }),
    ).resolves.toMatchObject({
      data: {
        canReportAbsence: true,
        absences: [
          {
            id: "2",
            start: { date: range.start, time: "08:00", timeZone },
            end: { date: "2028-03-01", time: "09:00" },
            reasonId: "3",
            reason: "Medical",
            excused: true,
            editable: false,
          },
        ],
      },
      raw: attendance,
    });
    expect(fetch.mock.calls[2]?.[0].searchParams.get("studentId")).toBe("5");
    await expect(client.homework.list(range)).resolves.toMatchObject({
      data: [
        {
          id: "30",
          lessonId: "40",
          assignedDate: range.start,
          dueDate: "2028-03-01",
          completed: false,
        },
      ],
    });
    expect(fetch.mock.calls[3]?.[0].searchParams.get("startDate")).toBe(
      "20280229",
    );
    await expect(
      client.exams.list({ ...range, classId: "1", withGrades: true }),
    ).resolves.toMatchObject({
      data: [
        {
          id: "50",
          start: { date: range.start, time: "08:30", timeZone },
          grade: "A",
          teachers: ["Teacher A"],
        },
      ],
    });
    expect(fetch.mock.calls[4]?.[0].searchParams.get("withGrades")).toBe(
      "true",
    );
    await expect(client.exams.list(range)).resolves.toEqual({ data: [] });
    await expect(
      client.absences.list({ ...range, studentId: "7", excuseStatusId: "1" }),
    ).resolves.toMatchObject({ data: { absences: [] } });
    expect(fetch.mock.calls[6]?.[0].searchParams.get("excuseStatusId")).toBe(
      "1",
    );
  });

  it("requires a student selection and an authenticated session cookie", async () => {
    const { client, fetch } = await signedIn({ role: "PARENT", cookie: false });
    await expect(client.absences.list(range)).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
    await expect(
      client.absences.list({ ...range, studentId: "5" }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await expect(client.homework.list(range)).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([-1, 2461, 1260, 2401])(
    "rejects invalid compact time %i",
    async (startTime) => {
      const { client, fetch } = await signedIn();
      fetch.mockResolvedValueOnce(
        Response.json({
          data: {
            exams: [
              {
                id: 1,
                name: "Exam",
                examDate: 20280229,
                startTime,
                endTime: 1200,
              },
            ],
          },
        }),
      );
      await expect(client.exams.list(range)).rejects.toMatchObject({
        code: "PROTOCOL",
      });
    },
  );
});

describe("messages and profile", () => {
  const draft = { id: 5, subject: "Draft" };
  const msg = {
    id: 2,
    subject: "Timetable",
    contentPreview: "Starts Monday",
    content: "See attachment.",
    sender: { userId: 6, displayName: "Teacher A" },
    recipients: [
      { id: 4, groupId: 12, personId: 5, role: "STUDENT", type: "RECIPIENT" },
    ],
    isMessageRead: true,
    sentDateTime: "2028-02-29T07:30:00+01:00",
    isReplyAllowed: true,
    requestConfirmation: { allowSendRequestConfirmation: true },
    attachments: [
      {
        id: "file-1",
        fileName: "Planner.pdf",
        attachmentType: "STORAGE_ATTACHMENT",
        downloadable: true,
        downloadUrl: "/file",
      },
    ],
  };

  it("reads supported message folders, permissions, recipients and individual messages", async () => {
    const { client, fetch } = await signedIn({ cacheTtlMs: 1000 });
    fetch
      .mockResolvedValueOnce(
        Response.json({
          incomingMessages: [msg],
          readConfirmationMessages: [draft],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          sentMessages: [
            {
              id: 4,
              storageAttachments: [{ name: "Notes" }],
              recipientPersons: [{ personId: 5 }],
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          draftMessages: [{ ...draft, blobAttachment: { id: "blob-1" } }],
        }),
      )
      .mockResolvedValueOnce(Response.json({ unreadMessagesCount: 3 }))
      .mockResolvedValueOnce(
        Response.json({
          recipientOptions: "TEACHER",
          allowRequestReadConfirmation: false,
          showDraftsTab: true,
          showSentTab: true,
          maxFileCount: 3,
          maxFileSize: 1000,
        }),
      )
      .mockResolvedValueOnce(
        Response.json([
          {
            type: "CLASS_TEACHERS",
            persons: [{ userId: 6, displayName: "Teacher A" }],
          },
        ]),
      )
      .mockResolvedValueOnce(Response.json(msg))
      .mockResolvedValueOnce(Response.json({ unreadMessagesCount: 2 }));

    await expect(client.messages.inbox()).resolves.toMatchObject({
      data: {
        messages: [
          {
            id: "2",
            sender: { userId: "6" },
            recipients: [{ id: "4" }],
            attachments: [{ id: "file-1", name: "Planner.pdf" }],
            sentAt: { instant: "2028-02-29T06:30:00.000Z" },
            canSendReadConfirmation: true,
          },
        ],
        readConfirmations: [{ id: "5" }],
      },
    });
    await expect(client.messages.sent()).resolves.toMatchObject({
      data: [{ id: "4", attachments: [{ name: "Notes" }] }],
    });
    await expect(client.messages.drafts()).resolves.toMatchObject({
      data: [{ id: "5", attachments: [{ id: "blob-1" }] }],
    });
    await expect(client.messages.status()).resolves.toEqual({
      data: { unread: 3 },
    });
    await expect(client.messages.status()).resolves.toEqual({
      data: { unread: 3 },
    });
    await expect(client.messages.permissions()).resolves.toMatchObject({
      data: { recipientOptions: "TEACHER", maxFileCount: 3 },
    });
    await expect(client.messages.recipientGroups()).resolves.toMatchObject({
      data: [{ type: "CLASS_TEACHERS", persons: [{ userId: "6" }] }],
    });
    await expect(client.messages.open("2")).resolves.toMatchObject({
      data: { isRead: true, content: msg.content },
    });
    expect(fetch.mock.calls[8]?.[0].pathname).toBe(
      "/WebUntis/api/rest/view/v1/messages/2",
    );
    await expect(client.messages.status()).resolves.toEqual({
      data: { unread: 2 },
    });
    expect(fetch).toHaveBeenCalledTimes(10);
  });

  it("validates unread count and never retries opening a message", async () => {
    const { client, fetch } = await signedIn();
    fetch
      .mockResolvedValueOnce(Response.json({ unreadMessagesCount: -1 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(client.messages.status()).rejects.toMatchObject({
      code: "PROTOCOL",
    });
    await expect(client.messages.open("1")).rejects.toMatchObject({
      code: "UNCERTAIN_WRITE",
    });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("reads profile metadata and updates only writable contact fields", async () => {
    const { client, fetch } = await signedIn();
    const update = {
      email: "student@example.invalid",
      telephoneNumber: null,
      mobileNumber: "123",
      street: null,
      postCode: "1234",
      city: null,
    };
    fetch
      .mockResolvedValueOnce(
        Response.json({
          user: {
            id: 12,
            username: "student",
            person: { id: 5, displayName: "Student A" },
            role: "STUDENT",
            locale: "de-AT",
            permissions: ["MESSAGES"],
          },
          tenant: { id: 4321, displayName: "Sample School" },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          schoolname: "Sample School",
          sections: [
            {
              cells: [
                { type: "CONTACT_HOURS", badge: { count: 2 } },
                { type: "MY_EVENTS", badge: null },
              ],
            },
          ],
          integrationsSection: [
            {
              id: 1,
              name: "Library",
              url: "https://library.example",
              type: "WEB",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          email: "old@example.invalid",
          telephoneNumber: null,
          areContactDetailsWriteable: true,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          ...update,
          areContactDetailsWriteable: true,
          userEmailMissingOrDifferentToMasterData: false,
        }),
      );

    await expect(client.profile.account()).resolves.toMatchObject({
      data: { tenantId: "4321", personId: "5", permissions: ["MESSAGES"] },
    });
    await expect(client.profile.dashboard()).resolves.toMatchObject({
      data: {
        schoolName: "Sample School",
        integrations: [{ id: "1" }],
        sections: [
          {
            cells: [{ type: "CONTACT_HOURS", count: 2 }, { type: "MY_EVENTS" }],
          },
        ],
      },
    });
    await expect(client.profile.contact()).resolves.toMatchObject({
      data: {
        email: "old@example.invalid",
        telephoneNumber: null,
        writable: true,
      },
    });
    const input = { ...update, areContactDetailsWriteable: true };
    await expect(client.profile.updateContact(input)).resolves.toMatchObject({
      data: { ...update, emailMissingOrDifferent: false },
    });
    expect(fetch.mock.calls[5]?.[1].method).toBe("PUT");
    expect(JSON.parse(String(fetch.mock.calls[5]?.[1].body))).toEqual(update);
  });
});

describe("companion resources", () => {
  it("reads school announcements in both documented envelopes", async () => {
    const { client, fetch } = await signedIn();
    const messages = [
      { id: 1, subject: "School event", text: "Starts at noon" },
    ];
    fetch
      .mockResolvedValueOnce(
        Response.json({ data: { messagesOfDay: messages } }),
      )
      .mockResolvedValueOnce(Response.json({ messagesOfDay: [] }));
    await expect(client.messages.announcements(range.start)).resolves.toEqual({
      data: [{ id: "1", subject: "School event", content: "Starts at noon" }],
    });
    expect(fetch.mock.calls[2]?.[0].searchParams.get("date")).toBe("20280229");
    await expect(client.messages.announcements(range.end)).resolves.toEqual({
      data: [],
    });
  });

  it("maps known permission envelopes and rejects ambiguous success responses", async () => {
    const { client, fetch } = await signedIn();
    fetch
      .mockResolvedValueOnce(
        Response.json({
          data: {
            error: { data: { messageKey: "ERR_TTVIEW_NOTALLOWED_ONDATE" } },
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ data: { error: { data: {} } } }))
      .mockResolvedValueOnce(Response.json({ errorMessage: "sensitive" }))
      .mockResolvedValueOnce(Response.json(null));
    await expect(
      client.timetable.entries(timetableQuery),
    ).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    await expect(client.homework.list(range)).rejects.toMatchObject({
      code: "PROTOCOL",
    });
    await expect(client.profile.contact()).rejects.toMatchObject({
      code: "PROTOCOL",
    });
    await expect(client.messages.inbox()).rejects.toMatchObject({
      code: "PROTOCOL",
    });
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("rejects an invalid but correctly formatted source day", async () => {
    const { client, fetch } = await signedIn();
    fetch.mockResolvedValueOnce(
      Response.json({ days: [{ date: "2027-02-29", gridEntries: [] }] }),
    );
    await expect(
      client.timetable.entries(timetableQuery),
    ).rejects.toMatchObject({ code: "PROTOCOL" });
  });

  const report = () =>
    Response.json({
      data: {
        messageId: "report-123",
        reportParams: "msgId=ignored&format=pdf",
      },
    });

  it("generates an excuse report once and returns binary PDF and its metadata", async () => {
    const { client, fetch } = await signedIn();
    const bytes = new TextEncoder().encode("%PDF-1.4");
    fetch.mockResolvedValueOnce(report()).mockResolvedValueOnce(
      new Response(bytes, {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": 'attachment; filename="excuse.pdf"',
        },
      }),
    );
    const result = await client.absences.downloadExcuseReport(range, {
      signal: new AbortController().signal,
    });
    expect(result).toEqual({
      data: bytes,
      contentType: "application/pdf",
      contentDisposition: 'attachment; filename="excuse.pdf"',
    });
    expect(fetch.mock.calls[2]?.[0].searchParams.get("studentId")).toBe("5");
    expect(fetch.mock.calls[3]?.[0].searchParams.get("msgId")).toBe(
      "report-123",
    );
    expect(fetch.mock.calls[3]?.[0].origin).toBe(school.host);
  });

  it("validates PDF content and fills in the media type when the header is absent", async () => {
    const { client, fetch } = await signedIn();
    const bytes = new TextEncoder().encode("%PDF-1.4");
    fetch
      .mockResolvedValueOnce(report())
      .mockResolvedValueOnce(new Response("<html>Sign in</html>"))
      .mockResolvedValueOnce(report())
      .mockResolvedValueOnce(new Response(bytes));
    await expect(
      client.absences.downloadExcuseReport(range),
    ).rejects.toMatchObject({ code: "PROTOCOL" });
    await expect(client.absences.downloadExcuseReport(range)).resolves.toEqual({
      data: bytes,
      contentType: "application/pdf",
      contentDisposition: undefined,
    });
  });
});

describe("appointments", () => {
  const qr =
    "untis://setschool?url=sample.webuntis.com&school=test-campus&user=student&key=gezdgnbvgy3tqojqgezdgnbvgy3tqojq";
  const rpc = (envelope: Record<string, unknown>) =>
    Response.json({ id: "webuntis-client", jsonrpc: "2.0", ...envelope });

  function enqueueEnrollment(fetch: ReturnType<typeof mockFetch>["fetch"]) {
    fetch
      .mockResolvedValueOnce(
        Response.json(
          {
            id: "webuntis-client",
            jsonrpc: "2.0",
            result: { userData: { tenantId: 4321 } },
          },
          { headers: { "set-cookie": "JSESSIONID=qr-session" } },
        ),
      )
      .mockResolvedValueOnce(new Response("qr-token"))
      .mockResolvedValueOnce(Response.json({ tenant: { id: 4321 } }));
  }

  it("reads office hours with app authentication and preserves local dates", async () => {
    const { fetch } = mockFetch();
    enqueueEnrollment(fetch);
    const client = new WebUntisClient({ ...school, fetch, timeZone });
    await client.loginWithQr(qr);
    fetch.mockResolvedValueOnce(
      rpc({
        result: {
          officeHours: [
            {
              id: 1,
              startDateTime: "2028-02-29T08:00",
              endDateTime: "2028-02-29T09:00",
              teacherId: 2,
              displayNameRooms: "Lab",
              displayNameTeacher: "Teacher A",
              email: null,
              phone: "123",
              registrationPossible: true,
              registered: false,
            },
          ],
        },
      }),
    );
    await expect(
      client.appointments.officeHours({ start: range.start, classId: "5" }),
    ).resolves.toMatchObject({
      data: [
        {
          id: "1",
          start: { date: range.start, timeZone },
          teacherId: "2",
          registered: false,
          registrationPossible: true,
        },
      ],
    });
    expect(fetch.mock.calls[3]?.[0].searchParams.get("m")).toBe(
      "getOfficeHours2017",
    );
    expect(JSON.parse(String(fetch.mock.calls[3]?.[1].body))).toMatchObject({
      method: "getOfficeHours2017",
      params: [
        {
          klasseId: 5,
          startDate: 20280229,
          auth: { user: "student", otp: expect.any(Number) },
        },
      ],
    });
  });

  it("requires QR and preserves protocol and permission failures", async () => {
    const { client, fetch } = await signedIn();
    await expect(
      client.appointments.officeHours({ start: range.start }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
    enqueueEnrollment(fetch);
    await client.loginWithQr(qr);

    fetch
      .mockResolvedValueOnce(rpc({ id: "wrong" }))
      .mockResolvedValueOnce(rpc({ jsonrpc: "1.0" }))
      .mockResolvedValueOnce(rpc({ error: { code: -8520 } }))
      .mockResolvedValueOnce(rpc({ error: { code: -1 } }));
    for (const code of [
      "PROTOCOL",
      "PROTOCOL",
      "PERMISSION_DENIED",
      "UPSTREAM",
    ]) {
      await expect(
        client.appointments.officeHours({ start: range.start }),
      ).rejects.toMatchObject({ code });
    }

    fetch.mockResolvedValueOnce(rpc({ error: { code: -8509 } }));
    enqueueEnrollment(fetch);
    fetch.mockResolvedValueOnce(rpc({ result: { officeHours: [] } }));
    await expect(
      client.appointments.officeHours({ start: range.start }),
    ).resolves.toEqual({ data: [] });
  });
});
