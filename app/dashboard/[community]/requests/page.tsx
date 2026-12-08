import RequestsPanel from "@/components/dashboard/RequestsPanel";
import { requestsFor } from "@/lib/dashboard";
import { getStore } from "@/lib/store";
import { todayInColombo } from "@/lib/workdays";
import { exportAction, forgetAction, logRequestAction, setRequestStatusAction } from "../actions";
import { requireCommunity } from "../../session";

export default async function RequestsPage({ params }: { params: Promise<{ community: string }> }) {
  const { community } = await params;
  const admin = await requireCommunity(community);
  const r = await requestsFor(await getStore(), admin, community);
  return (
    <>
      <h1>Access and deletion requests</h1>
      <p className="intro">People can ask for a copy of their record, a correction, or deletion. Answer within 21 working days (PDPA s.17). If you refuse, give your reasons and tell them they can appeal to the Data Protection Authority.</p>
      <RequestsPanel
        requests={r.ok ? r.data : []}
        today={todayInColombo()}
        actions={{
          log: logRequestAction.bind(null, community),
          setStatus: setRequestStatusAction.bind(null, community),
          exportPerson: exportAction.bind(null, community),
          forget: forgetAction.bind(null, community),
        }}
      />
    </>
  );
}
