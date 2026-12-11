import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { audit } from "@/lib/audit";
import type { Principal } from "@/lib/auth";
import { guard, MAX_BODY_BYTES } from "@/lib/http";
import { limitRows } from "@/lib/ratelimit";
import { attendanceBatchRequest, personRequest, scoreBatchRequest, scoreRequest } from "@/lib/schemas";
import { ExpiredEventError, exportPerson, forgetPerson, NoIdentifierError, recordAttendanceBatch, scoreBatch, scoreOne } from "@/lib/service";
import { getStore } from "@/lib/store";

// MCP over streamable HTTP, stateless: a fresh server per request, scoped to
// the community of the bearer key. Tools call the same service functions as
// the REST routes, with the same rate limits and one audit line per tool call.
// Arguments are never logged or echoed.

const HUMAN_IN_THE_LOOP =
  "Use the tier to sort and prioritise. Never reject or exclude anyone on the score alone: an organizer makes every final decision.";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (body: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(body) }] });
const err = (error: string, message: string): ToolResult => ({ content: [{ type: "text", text: JSON.stringify({ error, message }) }], isError: true });

function buildServer(who: Principal): McpServer {
  const server = new McpServer({ name: "showupscore", version: "0.1.0" });

  /** Rate limit by rows, run, map known errors, audit. */
  const run = async (tool: string, rows: number, fn: () => Promise<unknown>): Promise<ToolResult> => {
    const started = Date.now();
    let status = 200;
    try {
      if (limitRows(who.keyId, rows)) {
        status = 429;
        return err("rate_limited", "Too many people scored or recorded with this key in the last hour. Try again later.");
      }
      return ok(await fn());
    } catch (e) {
      if (e instanceof NoIdentifierError) {
        status = 422;
        return err("no_valid_identifier", `Send at least one valid email, phone or nic. Unparseable: ${e.invalid.join(", ") || "none given"}.`);
      }
      if (e instanceof ExpiredEventError) {
        status = 422;
        return err("outside_retention", `event_date is older than the retention period (kept from ${e.keptFrom}).`);
      }
      status = 500;
      console.error(`[mcp/${tool}] ${(e as Error)?.name ?? "Error"}`);
      return err("internal_error", "Something went wrong.");
    } finally {
      audit({ route: `mcp/${tool}`, status, keyId: who.keyId, community: who.community, rows, ms: Date.now() - started });
    }
  };

  server.registerTool("get_showup_score", {
    title: "Get one applicant's ShowUp Score",
    description: `Score one applicant by email, phone or Sri Lankan NIC (any combination). Returns probability of showing up, tier (new, reliable, ok, risky), confidence and a history summary. ${HUMAN_IN_THE_LOOP}`,
    inputSchema: scoreRequest,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => run("get_showup_score", 1, async () => scoreOne(await getStore(), who.community, args)));

  server.registerTool("score_applicants", {
    title: "Score a list of applicants",
    description: `Score up to 1000 applicants at once. Give each a ref (row or ticket number) to join results back; results never echo identifiers. Returns per-row results and counts per tier. ${HUMAN_IN_THE_LOOP}`,
    inputSchema: scoreBatchRequest,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => run("score_applicants", args.applicants.length, async () => scoreBatch(await getStore(), who.community, args.applicants)));

  server.registerTool("record_attendance", {
    title: "Record attendance after an event",
    description: "Record what happened for up to 1000 selected people: attended, no_show, or released_seat (gave the seat back in advance, never counted against them). Sending the same event_id again for a person overwrites the earlier outcome, so retrying is safe. Only record people who were selected for the event.",
    inputSchema: attendanceBatchRequest,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => run("record_attendance", args.records.length, async () => recordAttendanceBatch(await getStore(), who.community, args.records)));

  server.registerTool("export_person", {
    title: "Export one person's record",
    description: "For access requests: everything stored about one person in this community (each event's id, date and outcome) plus their current score. Verify the requester controls the email or phone before sharing the result with them.",
    inputSchema: personRequest,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => run("export_person", 1, async () => exportPerson(await getStore(), who.community, args)));

  server.registerTool("forget_person", {
    title: "Delete a person",
    description: "Permanently erase a person and every identifier linked to them in this community, for deletion requests. This cannot be undone: confirm with the organizer before calling it.",
    inputSchema: personRequest,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, async (args) => run("forget_person", 1, async () => forgetPerson(await getStore(), who.community, args)));

  return server;
}

export async function POST(req: Request): Promise<Response> {
  const started = Date.now();
  const g = guard(req);
  if (g instanceof Response) {
    audit({ route: "mcp", status: g.status, ms: Date.now() - started });
    return g;
  }
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY_BYTES) return Response.json({ error: "body_too_large" }, { status: 413 });

  const server = buildServer(g);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_BODY_BYTES,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(req);
  } catch (e) {
    console.error(`[mcp] ${(e as Error)?.name ?? "Error"}`);
    return Response.json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null }, { status: 500 });
  } finally {
    // stateless: nothing to keep once the response is built
    void server.close().catch(() => {});
  }
}

// Stateless server: no SSE stream to resume and no session to end.
const notAllowed = () => Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null }, { status: 405, headers: { Allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
