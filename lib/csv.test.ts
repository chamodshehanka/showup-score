import { describe, expect, it } from "vitest";
import { applicantsFrom, chunk, detectColumns, parseCheckIn, parseCsv, parseOutcome, recordsFromPair, recordsFromSingle } from "./csv";

// Synthetic exports only. Shapes follow a Bevy member export and a Google Forms response sheet.

const EVENT = { eventId: "devfest-2026", eventDate: "2026-11-28" };

const BEVY_REGISTERED = `first_name,last_name,email,company,title,created_date,events_registered_count
Amal,Perera,amal.test@example.org,Acme,Engineer,2026-01-01,3
Nila,Silva,Nila.Test@Example.org,Beta,Student,2026-02-01,1
Kamal,Fernando,,Gamma,PM,2026-03-01,2
Ruwan,Jay,ruwan.test@gmail.com,,,2026-03-02,1`;

const BEVY_CHECKED_IN = `first_name,last_name,email,company,title,created_date,events_registered_count
Nila,Silva,nila.test@example.org,Beta,Student,2026-02-01,1
Walk,In,walkin.test@example.org,,,2026-11-28,1
Ruwan,Jay,ru.wan.test+devfest@googlemail.com,,,2026-03-02,1`;

const FORMS = `﻿Timestamp,Email Address,Full name,Mobile number,NIC,Checked in
2026/11/01 10:00:00,a.test@example.org,A Test,0770000001,,Yes
2026/11/01 10:01:00,b.test@example.org,B Test,,,no
2026/11/01 10:02:00,,C Test,0770000003,,TRUE
2026/11/01 10:03:00,d.test@example.org,D Test,,,maybe
2026/11/01 10:04:00,,E Test,,,yes`;

describe("parseCsv", () => {
  it("strips the BOM and trims headers", () => {
    const t = parseCsv(FORMS);
    expect(t.headers[0]).toBe("Timestamp");
    expect(t.rows).toHaveLength(5);
  });
});

describe("detectColumns", () => {
  it("finds Google Forms columns", () => {
    expect(detectColumns(parseCsv(FORMS).headers, "google-forms")).toEqual({
      email: "Email Address", phone: "Mobile number", nic: "NIC", checkedIn: "Checked in", outcome: undefined,
    });
  });
  it("reads only email from Bevy exports", () => {
    const map = detectColumns(parseCsv(BEVY_REGISTERED).headers, "bevy");
    expect(map.email).toBe("email");
    expect(map.phone).toBeUndefined();
  });
  it("lets overrides win and rejects unknown columns", () => {
    const h = parseCsv(FORMS).headers;
    expect(detectColumns(h, "auto", { checkedIn: "Timestamp" }).checkedIn).toBe("Timestamp");
    expect(() => detectColumns(h, "auto", { email: "nope" })).toThrow(/not in the file/);
  });
});

describe("value parsing", () => {
  it("understands common check-in values", () => {
    for (const v of ["Yes", "y", "TRUE", "1", "x", "Checked in", "attended"]) expect(parseCheckIn(v)).toBe(true);
    for (const v of ["No", "false", "0", "", "absent", "no-show"]) expect(parseCheckIn(v)).toBe(false);
    expect(parseCheckIn("maybe")).toBeNull();
  });
  it("understands outcomes", () => {
    expect(parseOutcome("No Show")).toBe("no_show");
    expect(parseOutcome("released_seat")).toBe("released_seat");
    expect(parseOutcome("Cancelled")).toBe("released_seat");
    expect(parseOutcome("?")).toBeNull();
  });
});

describe("recordsFromSingle", () => {
  it("builds records with row refs and reports problems by row number", () => {
    const t = parseCsv(FORMS);
    const r = recordsFromSingle(t, detectColumns(t.headers, "google-forms"), EVENT);
    expect(r.records).toEqual([
      { ref: "row-2", email: "a.test@example.org", phone: "0770000001", ...ev("attended") },
      { ref: "row-3", email: "b.test@example.org", ...ev("no_show") },
      { ref: "row-4", phone: "0770000003", ...ev("attended") },
    ]);
    expect(r.problems).toEqual([{ row: 5, reason: "unknown_check_in" }, { row: 6, reason: "no_identifier" }]);
    expect(r.counts).toMatchObject({ attended: 2, no_show: 1, skipped: 2 });
  });
  it("never copies other columns", () => {
    const t = parseCsv(FORMS);
    const r = recordsFromSingle(t, detectColumns(t.headers, "google-forms"), EVENT);
    expect(JSON.stringify(r)).not.toMatch(/A Test|Timestamp|2026\/11\/01/);
  });
  it("needs a check-in or outcome column", () => {
    const t = parseCsv(BEVY_REGISTERED);
    expect(() => recordsFromSingle(t, detectColumns(t.headers, "bevy"), EVENT)).toThrow(/check-in/);
  });
});

describe("recordsFromPair", () => {
  it("marks selected people who checked in as attended and the rest as no-shows", () => {
    const sel = parseCsv(BEVY_REGISTERED);
    const att = parseCsv(BEVY_CHECKED_IN);
    const r = recordsFromPair(sel, detectColumns(sel.headers, "bevy"), att, detectColumns(att.headers, "bevy"), EVENT);
    expect(r.records.map((x) => [x.ref, x.outcome])).toEqual([
      ["row-2", "no_show"],
      ["row-3", "attended"], // case differs
      ["row-5", "attended"], // Gmail dots, +tag and googlemail.com fold together
    ]);
    expect(r.problems).toEqual([{ row: 4, file: "selected", reason: "no_identifier" }]);
    expect(r.counts).toMatchObject({ attended: 2, no_show: 1, skipped: 1, attended_not_selected: 1 });
    expect(JSON.stringify(r)).not.toMatch(/Amal|Perera|Acme|Engineer/);
  });
});

describe("applicantsFrom", () => {
  it("keeps identifiers and a ref only", () => {
    const t = parseCsv(FORMS);
    const { applicants, problems } = applicantsFrom(t, detectColumns(t.headers, "google-forms"));
    expect(applicants[0]).toEqual({ ref: "row-2", email: "a.test@example.org", phone: "0770000001" });
    expect(problems).toEqual([{ row: 6, reason: "no_identifier" }]);
  });
});

it("chunks", () => {
  expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
});

function ev(outcome: string) {
  return { event_id: EVENT.eventId, event_date: EVENT.eventDate, outcome };
}
