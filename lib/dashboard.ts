import { z } from "zod";
import { audit } from "@/lib/audit";
import { limitRows } from "@/lib/ratelimit";
import { attendanceBatchRequest, isoDate, personRequest, scoreBatchRequest } from "@/lib/schemas";
import { ExpiredEventError, exportPerson, forgetPerson, NoIdentifierError, recordAttendanceBatch, scoreBatch } from "@/lib/service";
import type { Admin } from "@/lib/session";
import { REQUEST_KINDS, REQUEST_STATUSES, type Store } from "@/lib/store/types";
import { addWorkingDays, RESPONSE_WORKING_DAYS, todayInColombo } from "@/lib/workdays";

// Dashboard operations. Each one checks that the organizer runs the community,
// validates input with the same schemas as the API, applies the same row
// limits, and writes one audit line with the organizer's short actor id.
// The server actions in app/dashboard are thin wrappers around these.

export type Result<T> = { ok: true; data: T } | { ok: false; error: string; message?: string };

class NotFoundError extends Error {}

const fail = (error: string, message?: string): Result<never> => ({ ok: false, error, message });

const logRequestInput = z.strictObject({
  kind: z.enum(REQUEST_KINDS as [string, ...string[]]),
  receivedOn: isoDate,
  note: z.string().max(200),
});
const requestId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
const statusInput = z.enum(REQUEST_STATUSES as [string, ...string[]]);

async function run<T>(route: string, admin: Admin, community: string, rows: number, fn: () => Promise<T>): Promise<Result<T>> {
  const started = Date.now();
  let status = 200;
  try {
    if (!admin.communities.includes(community)) {
      status = 403;
      return fail("forbidden");
    }
    if (rows > 0 && limitRows(`admin:${admin.actor}`, rows)) {
      status = 429;
      return fail("rate_limited", "Too many rows in the last hour. Try again later.");
    }
    return { ok: true, data: await fn() };
  } catch (err) {
    if (err instanceof NoIdentifierError) {
      status = 422;
      return fail("no_valid_identifier", "Enter at least one valid email, phone or NIC.");
    }
    if (err instanceof NotFoundError) {
      status = 404;
      return fail("not_found");
    }
    if (err instanceof ExpiredEventError) {
      status = 422;
      return fail("outside_retention", `The event date is older than the retention period (kept from ${err.keptFrom}).`);
    }
    status = 500;
    console.error(`[dashboard/${route}] ${(err as Error)?.name ?? "Error"}`);
    return fail("internal_error", "Something went wrong.");
  } finally {
    audit({ route: `dashboard/${route}`, status, keyId: `admin:${admin.actor}`, community, rows, ms: Date.now() - started });
  }
}

export function scoreRows(store: Store, admin: Admin, community: string, input: unknown) {
  const p = scoreBatchRequest.safeParse(input);
  if (!p.success) return Promise.resolve(fail("invalid_request", "The list could not be read. At most 1,000 rows per batch."));
  return run("score", admin, community, p.data.applicants.length, () => scoreBatch(store, community, p.data.applicants));
}

export function importRows(store: Store, admin: Admin, community: string, input: unknown) {
  const p = attendanceBatchRequest.safeParse(input);
  if (!p.success) return Promise.resolve(fail("invalid_request", "Check the event id and date. At most 1,000 rows per batch."));
  return run("import", admin, community, p.data.records.length, () => recordAttendanceBatch(store, community, p.data.records));
}

export function exportFor(store: Store, admin: Admin, community: string, input: unknown) {
  const p = personRequest.safeParse(input);
  if (!p.success) return Promise.resolve(fail("invalid_request"));
  return run("export", admin, community, 1, () => exportPerson(store, community, p.data));
}

export function forgetFor(store: Store, admin: Admin, community: string, input: unknown) {
  const p = personRequest.safeParse(input);
  if (!p.success) return Promise.resolve(fail("invalid_request"));
  return run("forget", admin, community, 1, () => forgetPerson(store, community, p.data));
}

export function summaryFor(store: Store, admin: Admin, community: string) {
  return run("summary", admin, community, 0, () => store.summary(community));
}

export function requestsFor(store: Store, admin: Admin, community: string) {
  return run("requests", admin, community, 0, () => store.listRequests(community));
}

export function logRequest(store: Store, admin: Admin, community: string, input: unknown) {
  const p = logRequestInput.safeParse(input);
  if (!p.success) return Promise.resolve(fail("invalid_request", "Choose a type and a received date. Notes are 200 characters at most."));
  const { kind, receivedOn, note } = p.data;
  return run("request/log", admin, community, 0, () => store.addRequest(community, {
    kind: kind as "access",
    receivedOn,
    dueOn: addWorkingDays(receivedOn, RESPONSE_WORKING_DAYS),
    note: note.trim(),
    createdBy: admin.actor,
  }));
}

export function setRequestStatus(store: Store, admin: Admin, community: string, id: unknown, status: unknown, now = new Date()) {
  const i = requestId.safeParse(id);
  const s = statusInput.safeParse(status);
  if (!i.success || !s.success) return Promise.resolve(fail("invalid_request"));
  return run("request/status", admin, community, 0, async () => {
    const closedOn = s.data === "open" ? undefined : todayInColombo(now);
    const r = await store.updateRequest(community, i.data, { status: s.data as "open", closedOn });
    if (!r) throw new NotFoundError();
    return r;
  });
}
