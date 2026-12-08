import { z } from "zod";
import { OUTCOMES } from "@/lib/score";
import { EVENT_ID_RE } from "@/lib/store/types";

// Request schemas. All objects are strict: unknown fields are a 400.

export const MAX_BATCH = 1000;

const identifierFields = {
  email: z.string().max(320).optional(),
  phone: z.string().max(40).optional(),
  nic: z.string().max(20).optional(),
};

const ref = z.string().min(1).max(100).optional();

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD").refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}, "not a real date");

const attendanceFields = {
  ...identifierFields,
  event_id: z.string().regex(EVENT_ID_RE, "1-100 chars of letters, digits, '.', '_' or '-'"),
  event_date: isoDate,
  outcome: z.enum(OUTCOMES as [string, ...string[]]),
};

export const scoreRequest = z.strictObject(identifierFields);
/** One person, for access (export) and deletion (forget) requests. */
export const personRequest = z.strictObject(identifierFields);
export const forgetRequest = personRequest;
export const attendanceRequest = z.strictObject(attendanceFields);

export const scoreBatchRequest = z.strictObject({
  applicants: z.array(z.strictObject({ ref, ...identifierFields })).min(1).max(MAX_BATCH),
});

export const attendanceBatchRequest = z.strictObject({
  records: z.array(z.strictObject({ ref, ...attendanceFields })).min(1).max(MAX_BATCH),
});

export type Identifiers = z.infer<typeof scoreRequest>;
export type AttendanceInput = z.infer<typeof attendanceRequest>;
