// PDPA s.17: requests are answered within 21 working days. Weekends are
// skipped; public holidays are not known here, so the due date is a little
// early in holiday weeks, never late.

export const RESPONSE_WORKING_DAYS = 21;

export function addWorkingDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}

/** Today in Sri Lanka (UTC+5:30), YYYY-MM-DD. */
export function todayInColombo(now = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}
