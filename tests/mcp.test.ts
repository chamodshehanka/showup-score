import { describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/mcp/route";

// JSON-RPC against the MCP route with the memory store. Identifiers are synthetic.

const COLOMBO = "k_test_colombo_0123456789";
const KANDY = "k_test_kandy_0123456789";
const uid = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `mcp.${uid}.${n}@example.org`;

let id = 0;
async function rpc(method: string, params: unknown = {}, key: string | null = COLOMBO) {
  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (key) headers.authorization = `Bearer ${key}`;
  const res = await POST(new Request("http://test/api/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) }));
  return { status: res.status, body: await res.json() };
}

async function call(name: string, args: unknown, key = COLOMBO) {
  const r = await rpc("tools/call", { name, arguments: args }, key);
  const result = r.body.result;
  return { isError: !!result.isError, data: JSON.parse(result.content[0].text) };
}

describe("MCP", () => {
  it("401s without a valid key", async () => {
    expect((await rpc("tools/list", {}, null)).status).toBe(401);
    expect((await rpc("tools/list", {}, "k_wrong_key_0123456789")).status).toBe(401);
  });

  it("only accepts POST", async () => {
    expect((await GET()).status).toBe(405);
  });

  it("initializes and lists the tools", async () => {
    const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(init.body.result.serverInfo.name).toBe("showupscore");
    const r = await rpc("tools/list");
    const tools = r.body.result.tools as { name: string; annotations: { readOnlyHint?: boolean; destructiveHint?: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["export_person", "forget_person", "get_showup_score", "record_attendance", "score_applicants"]);
    expect(tools.find((t) => t.name === "forget_person")!.annotations.destructiveHint).toBe(true);
    expect(tools.find((t) => t.name === "score_applicants")!.annotations.readOnlyHint).toBe(true);
  });

  it("records, scores, exports and forgets", async () => {
    const rec = await call("record_attendance", {
      records: [
        { ref: "r1", email: email("a"), event_id: "m1", event_date: "2026-10-01", outcome: "attended" },
        { ref: "r2", email: email("a"), event_id: "m2", event_date: "2026-10-02", outcome: "no_show" },
      ],
    });
    expect(rec).toMatchObject({ isError: false, data: { counts: { recorded: 2, failed: 0 } } });

    expect((await call("get_showup_score", { email: email("a") })).data).toMatchObject({ matched: true, selected: 2, attended: 1 });

    const batch = await call("score_applicants", { applicants: [{ ref: "x", email: email("a") }, { ref: "y", email: email("nobody") }] });
    expect(batch.data.results.map((r: { ref: string; matched: boolean }) => [r.ref, r.matched])).toEqual([["x", true], ["y", false]]);
    expect(JSON.stringify(batch.data)).not.toContain("example.org");

    expect((await call("export_person", { email: email("a") })).data.events.map((e: { event_id: string }) => e.event_id)).toEqual(["m1", "m2"]);
    expect((await call("get_showup_score", { email: email("a") }, KANDY)).data.matched).toBe(false);

    expect((await call("forget_person", { email: email("a") })).data).toEqual({ deleted: true });
    expect((await call("get_showup_score", { email: email("a") })).data.matched).toBe(false);
  });

  it("returns tool errors without echoing input", async () => {
    const r = await call("get_showup_score", { phone: "not-a-phone" });
    expect(r).toMatchObject({ isError: true, data: { error: "no_valid_identifier" } });
    expect(JSON.stringify(r)).not.toContain("not-a-phone");
    const old = await call("record_attendance", { records: [{ email: email("b"), event_id: "o", event_date: "2001-01-01", outcome: "no_show" }] });
    expect(old.data.results[0]).toMatchObject({ error: "outside_retention" });
  });

  it("rejects arguments that fail validation", async () => {
    const r = await rpc("tools/call", { name: "get_showup_score", arguments: { email: email("c"), extra: "x" } });
    expect(r.body.result?.isError ?? !!r.body.error).toBe(true);
  });
});
