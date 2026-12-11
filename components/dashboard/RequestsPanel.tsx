"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Result } from "@/lib/dashboard";
import type { DataRequest } from "@/lib/store/types";
import { downloadJson } from "./csv-download";

// Access, correction and deletion requests (PDPA ss.13 to 17). The log holds
// only the type, dates, status and the organizer's own note. Identifiers typed
// into the lookup form are sent once for that action and then cleared.

interface Actions {
  log: (input: unknown) => Promise<Result<DataRequest>>;
  setStatus: (id: unknown, status: unknown) => Promise<Result<DataRequest>>;
  exportPerson: (input: unknown) => Promise<Result<unknown>>;
  forget: (input: unknown) => Promise<Result<{ deleted: boolean }>>;
}

const KIND_LABEL = { access: "Access (copy of record)", correction: "Correction", deletion: "Deletion / withdraw consent" };

export default function RequestsPanel({ requests, actions, today }: { requests: DataRequest[]; actions: Actions; today: string }) {
  const router = useRouter();
  const [kind, setKind] = useState("access");
  const [receivedOn, setReceivedOn] = useState(today);
  const [note, setNote] = useState("");
  const [ids, setIds] = useState({ email: "", phone: "", nic: "" });
  const [linked, setLinked] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const say = (r: Result<unknown>, ok: string) => setMessage(r.ok ? { kind: "ok", text: ok } : { kind: "error", text: r.message ?? r.error.replace(/_/g, " ") });

  async function log(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await actions.log({ kind, receivedOn, note });
    setBusy(false);
    say(r, "Request logged.");
    if (r.ok) {
      setNote("");
      router.refresh();
    }
  }

  async function status(id: string, s: string) {
    const r = await actions.setStatus(id, s);
    say(r, `Marked ${s}.`);
    if (r.ok) router.refresh();
  }

  const person = () => Object.fromEntries(Object.entries(ids).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
  const clear = () => { setIds({ email: "", phone: "", nic: "" }); setConfirmDelete(false); };

  async function closeLinked() {
    if (!linked) return;
    await actions.setStatus(linked, "done");
    setLinked("");
    router.refresh();
  }

  async function runExport() {
    setBusy(true);
    const r = await actions.exportPerson(person());
    setBusy(false);
    say(r, "Record downloaded. Send it to the requester after checking they control that email or phone.");
    if (r.ok) {
      downloadJson(`showup-record-${today}.json`, r.data);
      clear();
      await closeLinked();
    }
  }

  async function runForget() {
    setBusy(true);
    const r = await actions.forget(person());
    setBusy(false);
    say(r, r.ok && r.data.deleted ? "Deleted." : "No record found for those details. Nothing to delete.");
    if (r.ok) {
      clear();
      await closeLinked();
    }
  }

  const open = requests.filter((r) => r.status === "open");
  const hasId = Object.values(ids).some((v) => v.trim());

  return (
    <div className="dash-tool">
      {message && <p className={message.kind === "ok" ? "dash-ok" : "dash-error"} role="status">{message.text}</p>}

      <h2>Requests</h2>
      {requests.length === 0 ? <p>No requests logged.</p> : (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Type</th><th>Received</th><th>Due</th><th>Status</th><th>Note</th><th /></tr></thead>
            <tbody>
              {requests.map((r) => {
                const overdue = r.status === "open" && r.dueOn < today;
                return (
                  <tr key={r.id}>
                    <td>{KIND_LABEL[r.kind]}</td>
                    <td>{r.receivedOn}</td>
                    <td className={overdue ? "dash-overdue" : undefined}>{r.dueOn}{overdue ? " (overdue)" : ""}</td>
                    <td>{r.status}{r.closedOn ? ` ${r.closedOn}` : ""}</td>
                    <td>{r.note}</td>
                    <td className="dash-actions">
                      {r.status === "open" ? (
                        <>
                          <button className="btn ghost" onClick={() => status(r.id, "done")}>Done</button>
                          <button className="btn ghost" onClick={() => status(r.id, "refused")}>Refused</button>
                        </>
                      ) : <button className="btn ghost" onClick={() => status(r.id, "open")}>Reopen</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="dash-cols">
        <form className="panel dash-form" onSubmit={log}>
          <h3>Log a request</h3>
          <label>Type
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label>Received<input type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} required /></label>
          <label>Your note<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Ticket or thread reference" /></label>
          <p className="dash-note">Don&apos;t put the person&apos;s email, phone or NIC in the note. The due date is 21 working days after it was received.</p>
          <button className="btn primary" disabled={busy}>Log request</button>
        </form>

        <div className="panel dash-form">
          <h3>Find a person</h3>
          <p className="dash-note">Check the requester controls the email or phone first (reply to that address, or send a code).</p>
          <label>Email<input type="email" autoComplete="off" value={ids.email} onChange={(e) => setIds({ ...ids, email: e.target.value })} /></label>
          <label>Phone<input autoComplete="off" value={ids.phone} onChange={(e) => setIds({ ...ids, phone: e.target.value })} /></label>
          <label>NIC<input autoComplete="off" value={ids.nic} onChange={(e) => setIds({ ...ids, nic: e.target.value })} /></label>
          {open.length > 0 && (
            <label>Mark this request done afterwards
              <select value={linked} onChange={(e) => setLinked(e.target.value)}>
                <option value="">None</option>
                {open.map((r) => <option key={r.id} value={r.id}>{r.kind}, received {r.receivedOn}{r.note ? `, ${r.note}` : ""}</option>)}
              </select>
            </label>
          )}
          <div className="dash-row">
            <button className="btn ghost" onClick={runExport} disabled={busy || !hasId}>Download their record</button>
          </div>
          <label className="dash-check"><input type="checkbox" checked={confirmDelete} onChange={(e) => setConfirmDelete(e.target.checked)} /> I understand deletion is permanent</label>
          <button className="btn dash-danger" onClick={runForget} disabled={busy || !hasId || !confirmDelete}>Delete their record</button>
          <p className="dash-note">For a correction, record the right outcome again for that event on the &quot;Record an event&quot; page; the same event id overwrites the old one.</p>
        </div>
      </div>
    </div>
  );
}
