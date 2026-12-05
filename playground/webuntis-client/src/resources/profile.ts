import type { Connection } from "../connection.js";
import { bool, id, integer, optional, record, text } from "../decode.js";
import type { ErrorContext } from "../errors.js";
import type { OperationOptions } from "../transport.js";
import { list, optionalList, view } from "./view.js";

export interface ContactUpdate {
  email: string;
  telephoneNumber: string | null;
  mobileNumber: string | null;
  street: string | null;
  postCode: string | null;
  city: string | null;
}

export interface ContactData {
  email?: string;
  telephoneNumber?: string | null;
  mobileNumber?: string | null;
  street?: string | null;
  postCode?: string | null;
  city?: string | null;
  writable?: boolean;
  emailMissingOrDifferent?: boolean;
}

export interface Dashboard {
  schoolName?: string;
  sections: { cells: { type: string; count?: number }[] }[];
  integrations?: { id?: string; name?: string; url?: string; type?: string }[];
}

export interface AccountProfile {
  accountId?: string;
  personId?: string;
  displayName?: string;
  role?: string;
  username?: string;
  locale?: string;
  permissions?: string[];
  tenantId?: string;
  schoolName?: string;
}

function nullableText(
  value: unknown,
  context: ErrorContext,
  field: string,
): string | null | undefined {
  return value === null ? null : optional(value, context, field, text);
}

function contact(value: unknown, context: ErrorContext): ContactData {
  const body = record(value, context, "contact data");
  return {
    email: optional(body.email, context, "email", text),
    telephoneNumber: nullableText(
      body.telephoneNumber,
      context,
      "telephoneNumber",
    ),
    mobileNumber: nullableText(body.mobileNumber, context, "mobileNumber"),
    street: nullableText(body.street, context, "street"),
    postCode: nullableText(body.postCode, context, "postCode"),
    city: nullableText(body.city, context, "city"),
    writable: optional(
      body.areContactDetailsWriteable,
      context,
      "areContactDetailsWriteable",
      bool,
    ),
    emailMissingOrDifferent: optional(
      body.userEmailMissingOrDifferentToMasterData,
      context,
      "userEmailMissingOrDifferentToMasterData",
      bool,
    ),
  };
}

function dashboard(value: unknown, context: ErrorContext): Dashboard {
  const body = record(value, context, "home");
  return {
    schoolName: optional(body.schoolname, context, "schoolname", text),
    sections: list(body.sections, context, "sections", (value) => {
      const section = record(value, context, "section");
      return {
        cells: list(section.cells, context, "cells", (value) => {
          const cell = record(value, context, "cell");
          const badge = optional(cell.badge, context, "badge", record);
          return {
            type: text(cell.type, context, "cell.type"),
            count: optional(badge?.count, context, "badge.count", integer),
          };
        }),
      };
    }),
    integrations: optionalList(
      body.integrationsSection,
      context,
      "integrationsSection",
      (value) => {
        const item = record(value, context, "integration");
        return {
          id: optional(item.id, context, "integration.id", id),
          name: optional(item.name, context, "integration.name", text),
          url: optional(item.url, context, "integration.url", text),
          type: optional(item.type, context, "integration.type", text),
        };
      },
    ),
  };
}

function account(value: unknown, context: ErrorContext): AccountProfile {
  const body = record(value, context, "mobile data");
  const user = optional(body.user, context, "user", record);
  const person = optional(user?.person, context, "user.person", record);
  const tenant = optional(body.tenant, context, "tenant", record);
  return {
    accountId: optional(user?.id, context, "user.id", id),
    personId: optional(person?.id, context, "person.id", id),
    displayName: optional(
      person?.displayName,
      context,
      "user.person.displayName",
      text,
    ),
    role: optional(user?.role, context, "user.role", text),
    username: optional(user?.username, context, "user.username", text),
    locale: optional(user?.locale, context, "user.locale", text),
    permissions: optionalList(
      user?.permissions,
      context,
      "user.permissions",
      (value) => text(value, context, "permission"),
    ),
    tenantId: optional(tenant?.id, context, "tenant.id", id),
    schoolName: optional(
      tenant?.displayName,
      context,
      "tenant.displayName",
      text,
    ),
  };
}

const contactPath = view(1, "profile/user-contact-data");

export function profileClient(connection: Connection) {
  return {
    contact(options?: OperationOptions) {
      return connection.run(
        { operation: "profile.contact", path: contactPath, effect: "read" },
        contact,
        options,
      );
    },

    updateContact(data: ContactUpdate, options?: OperationOptions) {
      const { email, telephoneNumber, mobileNumber, street, postCode, city } =
        data;
      return connection.run(
        {
          operation: "profile.updateContact",
          path: contactPath,
          method: "PUT",
          effect: "write",
          body: {
            email,
            telephoneNumber,
            mobileNumber,
            street,
            postCode,
            city,
          },
        },
        contact,
        options,
      );
    },

    dashboard(options?: OperationOptions) {
      return connection.run(
        {
          operation: "profile.dashboard",
          path: view(1, "home"),
          effect: "read",
        },
        dashboard,
        options,
      );
    },

    account(options?: OperationOptions) {
      return connection.run(
        {
          operation: "profile.account",
          path: view(1, "mobile/data"),
          effect: "read",
        },
        account,
        options,
      );
    },
  };
}
