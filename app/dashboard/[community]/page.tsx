import Link from "next/link";
import { summaryFor } from "@/lib/dashboard";
import { cutoffDate, retentionDays } from "@/lib/retention";
import { getStore } from "@/lib/store";
import { requireCommunity } from "../session";

export default async function Overview({ params }: { params: Promise<{ community: string }> }) {
  const { community } = await params;
  const admin = await requireCommunity(community);
  const r = await summaryFor(await getStore(), admin, community);
  if (!r.ok) return <p className="dash-error">Could not load the summary.</p>;
  const { people, events } = r.data;
  const totals = events.reduce((t, e) => ({ attended: t.attended + e.attended, no_show: t.no_show + e.no_show, released: t.released + e.released_seat }), { attended: 0, no_show: 0, released: 0 });
  const selected = totals.attended + totals.no_show;

  return (
    <>
      <h1>Overview</h1>
      <div className="dash-stats">
        <div className="panel"><span className="kicker">People</span><div className="dash-num">{people}</div></div>
        <div className="panel"><span className="kicker">Events</span><div className="dash-num">{events.length}</div></div>
        <div className="panel"><span className="kicker">Show-up rate</span><div className="dash-num">{selected ? `${Math.round((totals.attended / selected) * 100)}%` : "-"}</div></div>
        <div className="panel"><span className="kicker">Seats released</span><div className="dash-num">{totals.released}</div></div>
      </div>
      <p className="dash-note">Events before {cutoffDate()} are deleted automatically ({Math.round(retentionDays() / 365)}-year retention).</p>

      <h2>Events</h2>
      {events.length === 0 ? (
        <p>No events yet. <Link href={`/dashboard/${community}/import`}>Record your first event</Link>.</p>
      ) : (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Event</th><th>Date</th><th>Attended</th><th>No-show</th><th>Released</th><th>Show-up rate</th></tr></thead>
            <tbody>
              {events.map((e) => {
                const sel = e.attended + e.no_show;
                return (
                  <tr key={e.eventId}>
                    <td><code>{e.eventId}</code></td>
                    <td>{e.eventDate}</td>
                    <td>{e.attended}</td>
                    <td>{e.no_show}</td>
                    <td>{e.released_seat}</td>
                    <td>{sel ? `${Math.round((e.attended / sel) * 100)}%` : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
