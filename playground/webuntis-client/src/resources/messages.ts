import type { Connection } from "../connection.js";
import {
  compactRange,
  type LocalDateTime,
  localDateTime,
  numericId,
} from "../dates.js";
import { bool, id, integer, optional, record, text } from "../decode.js";
import type { ErrorContext } from "../errors.js";
import { type OperationOptions, protocol } from "../transport.js";
import { envelopeList, list, optionalList, view } from "./view.js";

export interface MessageParticipant {
  id?: string;
  userId?: string;
  personId?: string;
  groupId?: string;
  name?: string;
  role?: string;
  type?: string;
}

export interface MessageAttachment {
  id?: string;
  name?: string;
  type?: string;
  downloadable?: boolean;
  downloadUrl?: string;
}

export interface Message {
  id: string;
  subject?: string;
  preview?: string;
  content?: string;
  sender?: MessageParticipant;
  recipients?: MessageParticipant[];
  attachments?: MessageAttachment[];
  isRead?: boolean;
  sentAt?: LocalDateTime;
  replyAllowed?: boolean;
  canSendReadConfirmation?: boolean;
}

export interface Announcement {
  id?: string;
  subject: string;
  content: string;
}

export interface Inbox {
  messages: Message[];
  readConfirmations: Message[];
}

export interface MessagePermissions {
  recipientOptions?: string;
  allowRequestReadConfirmation?: boolean;
  showDraftsTab?: boolean;
  showSentTab?: boolean;
  maxFileSize?: number;
  maxFileCount?: number;
}

export interface RecipientGroup {
  type: string;
  persons: MessageParticipant[];
}

function participant(
  value: unknown,
  context: ErrorContext,
): MessageParticipant {
  const item = record(value, context, "recipient");
  return {
    id: optional(item.id, context, "recipient.id", id),
    userId: optional(item.userId, context, "recipient.userId", id),
    personId: optional(item.personId, context, "recipient.personId", id),
    groupId: optional(item.groupId, context, "recipient.groupId", id),
    name: optional(item.displayName, context, "recipient.displayName", text),
    role: optional(item.role, context, "recipient.role", text),
    type: optional(item.type, context, "recipient.type", text),
  };
}

function attachment(value: unknown, context: ErrorContext): MessageAttachment {
  const item = record(value, context, "attachment");
  return {
    id: optional(item.id, context, "attachment.id", id),
    name: optional(
      item.fileName ?? item.name,
      context,
      "attachment.name",
      text,
    ),
    type: optional(item.attachmentType, context, "attachment.type", text),
    downloadable: optional(
      item.downloadable,
      context,
      "attachment.downloadable",
      bool,
    ),
    downloadUrl: optional(
      item.downloadUrl,
      context,
      "attachment.downloadUrl",
      text,
    ),
  };
}

function message(value: unknown, context: ErrorContext): Message {
  const item = record(value, context, "message");
  const confirmation = optional(
    item.requestConfirmation,
    context,
    "requestConfirmation",
    record,
  );
  const attachments = optionalList(
    item.attachments,
    context,
    "attachments",
    attachment,
  );
  const storage = optionalList(
    item.storageAttachments,
    context,
    "storageAttachments",
    attachment,
  );
  const blob = optional(
    item.blobAttachment,
    context,
    "blobAttachment",
    attachment,
  );
  return {
    id: id(item.id, context, "message.id"),
    subject: optional(item.subject, context, "message.subject", text),
    preview: optional(
      item.contentPreview,
      context,
      "message.contentPreview",
      text,
    ),
    content: optional(item.content, context, "message.content", text),
    sender: optional(item.sender, context, "message.sender", participant),
    recipients: optionalList(
      item.recipients ?? item.recipientPersons,
      context,
      "recipients",
      participant,
    ),
    attachments: attachments ?? storage ?? (blob ? [blob] : undefined),
    isRead: optional(
      item.isMessageRead,
      context,
      "message.isMessageRead",
      bool,
    ),
    sentAt: optional(
      item.sentDateTime,
      context,
      "message.sentDateTime",
      localDateTime,
    ),
    replyAllowed: optional(
      item.isReplyAllowed,
      context,
      "message.isReplyAllowed",
      bool,
    ),
    canSendReadConfirmation: optional(
      confirmation?.allowSendRequestConfirmation,
      context,
      "allowSendRequestConfirmation",
      bool,
    ),
  };
}

export function messagesClient(connection: Connection) {
  return {
    async announcements(date: string, options?: OperationOptions) {
      const operation = "messages.announcements";
      const { startDate } = compactRange({ start: date, end: date }, operation);
      return connection.run(
        {
          operation,
          path: "/WebUntis/api/public/news/newsWidgetData",
          query: { date: startDate },
          effect: "read",
        },
        (value, context): Announcement[] => {
          const body = record(value, context, "news widget");
          const data =
            optional(body.data, context, "news data", record) ?? body;
          return list(data.messagesOfDay, context, "messagesOfDay", (entry) => {
            const item = record(entry, context, "announcement");
            return {
              id: optional(item.id, context, "announcement.id", id),
              subject: text(item.subject, context, "announcement.subject"),
              content: text(item.text, context, "announcement.text"),
            };
          });
        },
        options,
      );
    },

    inbox(options?: OperationOptions) {
      return connection.run(
        {
          operation: "messages.inbox",
          path: view(1, "messages"),
          effect: "read",
        },
        (value, context): Inbox => {
          const body = record(value, context, "inbox");
          return {
            messages: list(
              body.incomingMessages,
              context,
              "incomingMessages",
              message,
            ),
            readConfirmations: list(
              body.readConfirmationMessages,
              context,
              "readConfirmationMessages",
              message,
            ),
          };
        },
        options,
      );
    },

    sent(options?: OperationOptions) {
      return connection.run(
        {
          operation: "messages.sent",
          path: view(1, "messages/sent"),
          effect: "read",
        },
        envelopeList("sentMessages", message),
        options,
      );
    },

    drafts(options?: OperationOptions) {
      return connection.run(
        {
          operation: "messages.drafts",
          path: view(1, "messages/drafts"),
          effect: "read",
        },
        envelopeList("draftMessages", message),
        options,
      );
    },

    async open(messageId: string, options?: OperationOptions) {
      const operation = "messages.open";
      // Opening a message may change its read state.
      return connection.run(
        {
          operation,
          path: view(1, `messages/${numericId(messageId, operation)}`),
          effect: "write",
        },
        message,
        options,
      );
    },

    status(options?: OperationOptions) {
      return connection.run(
        {
          operation: "messages.status",
          path: view(1, "messages/status"),
          effect: "read",
        },
        (value, context) => {
          const body = record(value, context, "message status");
          const unread = integer(
            body.unreadMessagesCount,
            context,
            "unreadMessagesCount",
          );
          if (unread < 0) return protocol(context, "unreadMessagesCount");
          return { unread };
        },
        options,
      );
    },

    permissions(options?: OperationOptions) {
      return connection.run(
        {
          operation: "messages.permissions",
          path: view(1, "messages/permissions"),
          effect: "read",
        },
        (value, context): MessagePermissions => {
          const body = record(value, context, "message permissions");
          return {
            recipientOptions: optional(
              body.recipientOptions,
              context,
              "recipientOptions",
              text,
            ),
            allowRequestReadConfirmation: optional(
              body.allowRequestReadConfirmation,
              context,
              "allowRequestReadConfirmation",
              bool,
            ),
            showDraftsTab: optional(
              body.showDraftsTab,
              context,
              "showDraftsTab",
              bool,
            ),
            showSentTab: optional(
              body.showSentTab,
              context,
              "showSentTab",
              bool,
            ),
            maxFileSize: optional(
              body.maxFileSize,
              context,
              "maxFileSize",
              integer,
            ),
            maxFileCount: optional(
              body.maxFileCount,
              context,
              "maxFileCount",
              integer,
            ),
          };
        },
        options,
      );
    },

    recipientGroups(options?: OperationOptions) {
      return connection.run(
        {
          operation: "messages.recipientGroups",
          path: view(1, "messages/recipients/static/persons"),
          effect: "read",
        },
        (value, context): RecipientGroup[] =>
          list(value, context, "recipient groups", (entry) => {
            const group = record(entry, context, "recipient group");
            return {
              type: text(group.type, context, "recipient group.type"),
              persons: list(group.persons, context, "persons", participant),
            };
          }),
        options,
      );
    },
  };
}
