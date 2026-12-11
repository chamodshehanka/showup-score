import { COMMUNITY_RE } from "@/lib/store/types";

// Who may use the dashboard. SHOWUP_ADMINS is a comma-separated list of
// email:community entries; an email may appear once per community it runs.
//   SHOWUP_ADMINS=lead@gdgcolombo.org:gdg-colombo,lead@gdgcolombo.org:gdg-kandy
// Emails are compared lowercased, after Google has verified them.

let cache: { raw: string; map: Map<string, string[]> } | null = null;

export function parseAdmins(raw: string | undefined): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const pair of (raw ?? "").split(",").map((p) => p.trim()).filter(Boolean)) {
    const i = pair.lastIndexOf(":");
    const email = pair.slice(0, i).trim().toLowerCase();
    const community = pair.slice(i + 1).trim();
    // never include the email in errors: config errors end up in logs
    if (i <= 0 || !email.includes("@") || !COMMUNITY_RE.test(community)) {
      throw new Error("SHOWUP_ADMINS has an invalid entry (expected email:community, community [a-z0-9-])");
    }
    const list = map.get(email) ?? [];
    if (!list.includes(community)) list.push(community);
    map.set(email, list);
  }
  return map;
}

export function communitiesFor(email: string): string[] {
  const raw = process.env.SHOWUP_ADMINS ?? "";
  if (!cache || cache.raw !== raw) cache = { raw, map: parseAdmins(raw) };
  return cache.map.get(email.trim().toLowerCase()) ?? [];
}
