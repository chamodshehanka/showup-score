// One structured line per API call, picked up by Cloud Logging. It records who
// (key id, never the key), what (route, row count) and the outcome. Never
// identifiers or request bodies.

export interface AuditEntry {
  route: string;
  status: number;
  keyId?: string;
  community?: string;
  rows?: number;
  ms: number;
}

export function audit(entry: AuditEntry): void {
  if (process.env.SHOWUP_AUDIT_LOG === "off") return;
  console.info(JSON.stringify({ type: "audit", time: new Date().toISOString(), ...entry }));
}
