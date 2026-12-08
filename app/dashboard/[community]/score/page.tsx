import ScoreTool from "@/components/dashboard/ScoreTool";
import { scoreAction } from "../actions";
import { requireCommunity } from "../../session";

export default async function ScorePage({ params }: { params: Promise<{ community: string }> }) {
  const { community } = await params;
  await requireCommunity(community);
  return (
    <>
      <h1>Score a list</h1>
      <p className="intro">Upload applicants as CSV (a Bevy export, a Google Forms response sheet or any sheet with an email, phone or NIC column). The file is read in your browser; only those columns are sent.</p>
      <ScoreTool action={scoreAction.bind(null, community)} />
    </>
  );
}
