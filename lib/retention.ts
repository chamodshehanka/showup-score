// Storage limitation (PDPA s.9). Events older than the retention period are
// ignored when scoring and deleted by the daily retention job.
//
//   SHOWUP_RETENTION_DAYS  default 1095 (three years)
//
// With the default 365-day half-life a three-year-old event already weighs
// under 12.5%, so dropping it barely changes anyone's score.

export const DEFAULT_RETENTION_DAYS = 1095;

const DAY_MS = 86_400_000;

export function retentionDays(): number {
  const n = Number(process.env.SHOWUP_RETENTION_DAYS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_RETENTION_DAYS;
}

/** First event date (YYYY-MM-DD) that is still kept. Anything earlier is expired. */
export function cutoffDate(now = new Date(), days = retentionDays()): string {
  return new Date(now.getTime() - days * DAY_MS).toISOString().slice(0, 10);
}
