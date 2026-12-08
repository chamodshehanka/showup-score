import { createHash, timingSafeEqual } from "node:crypto";
import { audit } from "@/lib/audit";
import { json, unauthorized } from "@/lib/http";
import { cutoffDate, retentionDays } from "@/lib/retention";
import { getStore } from "@/lib/store";

// Daily retention job (PDPA s.9), called by .github/workflows/retention.yml or
// Cloud Scheduler with "Authorization: Bearer $SHOWUP_CRON_SECRET". The secret
// is separate from community keys: no community key can trigger it.

const MIN_SECRET_LENGTH = 32;
const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(header: string | null): boolean {
  const secret = process.env.SHOWUP_CRON_SECRET ?? "";
  if (secret.length < MIN_SECRET_LENGTH) return false;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  return !!m && timingSafeEqual(digest(m[1]), digest(secret));
}

export async function POST(req: Request): Promise<Response> {
  const started = Date.now();
  const route = "internal/retention";
  if (!authorized(req.headers.get("authorization"))) {
    audit({ route, status: 401, ms: Date.now() - started });
    return unauthorized();
  }
  try {
    const cutoff = cutoffDate();
    const store = await getStore();
    const purged = await store.purgeBefore(cutoff);
    audit({ route, status: 200, rows: purged.events, ms: Date.now() - started });
    return json({ cutoff, retention_days: retentionDays(), deleted_events: purged.events, deleted_people: purged.people });
  } catch (err) {
    console.error(`[${route}] ${(err as Error)?.name ?? "Error"}`);
    audit({ route, status: 500, ms: Date.now() - started });
    return json({ error: "internal_error" }, 500);
  }
}
