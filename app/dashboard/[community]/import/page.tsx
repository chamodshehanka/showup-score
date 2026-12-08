import ImportTool from "@/components/dashboard/ImportTool";
import { todayInColombo } from "@/lib/workdays";
import { importAction } from "../actions";
import { requireCommunity } from "../../session";

export default async function ImportPage({ params }: { params: Promise<{ community: string }> }) {
  const { community } = await params;
  await requireCommunity(community);
  return (
    <>
      <h1>Record an event</h1>
      <p className="intro">After each event, record who was selected and who turned up. Files are read in your browser; only email, phone, NIC and the outcome are sent. Names and other columns stay on your computer.</p>
      <ImportTool action={importAction.bind(null, community)} today={todayInColombo()} />
    </>
  );
}
