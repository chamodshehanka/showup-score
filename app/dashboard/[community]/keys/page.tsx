import { parseApiKeys } from "@/lib/auth";
import { requireCommunity } from "../../session";

export default async function Keys({ params }: { params: Promise<{ community: string }> }) {
  const { community } = await params;
  await requireCommunity(community);
  let keyIds: string[] = [];
  try {
    keyIds = parseApiKeys(process.env.SHOWUP_API_KEYS).filter((k) => k.community === community).map((k) => k.keyId);
  } catch {
    keyIds = [];
  }
  return (
    <>
      <h1>API keys</h1>
      <p className="intro">Keys let scripts, the Google Sheets menu, automations and agents use the API for <strong>{community}</strong>. The server only stores a digest of each key; the ids below are the first characters of that digest and appear in audit logs.</p>
      {keyIds.length === 0 ? <p>No keys for this community yet.</p> : (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Key id</th></tr></thead>
            <tbody>{keyIds.map((k) => <tr key={k}><td><code>{k}</code></td></tr>)}</tbody>
          </table>
        </div>
      )}
      <h2>New key or rotation</h2>
      <p>Keys are created by the maintainer who runs this server. Ask them for a new key when you start, when someone leaves, or straight away if a key was pasted into a chat, ticket, sheet cell or commit. The steps are in <a href="https://github.com/chamodshehanka/showup-score/blob/main/docs/ONBOARDING.md">docs/ONBOARDING.md</a>.</p>
    </>
  );
}
