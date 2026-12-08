import CodeBox from "@/components/CodeBox";
import CodeTabs from "@/components/CodeTabs";
import CopyButton from "@/components/CopyButton";
import FormulaDemo from "@/components/FormulaDemo";
import SeatMap from "@/components/SeatMap";
import ThemeToggle from "@/components/ThemeToggle";
import { hl } from "@/components/highlight";
import { retentionDays } from "@/lib/retention";
import { computeScore, DEFAULT_HALF_LIFE_DAYS, type HistoryEntry } from "@/lib/score";

const BASE = (process.env.NEXT_PUBLIC_SITE_URL || "https://showup.example.org").replace(/\/$/, "");
const REPO = "https://github.com/chamodshehanka/showup-score";
// The dashboard lives on the API host. The GitHub Pages copy links there only once it is known.
const DASHBOARD = process.env.NEXT_PUBLIC_SITE_URL ? `${BASE}/dashboard` : process.env.GITHUB_PAGES === "1" ? null : "/dashboard";
const HALF_LIFE = Number(process.env.SHOWUP_HALF_LIFE_DAYS) || DEFAULT_HALF_LIFE_DAYS;

// The example shown in the hero stub and the API docs is computed, not typed,
// so it always matches the formula: attended a year ago, ghosted a year ago
// and two years ago.
const EX_NOW = new Date("2026-12-01T00:00:00Z");
const yearsAgo = (y: number) => new Date(EX_NOW.getTime() - y * 365 * 86_400_000);
const EXAMPLE_HISTORY: HistoryEntry[] = [
  { outcome: "attended", eventDate: yearsAgo(1) },
  { outcome: "no_show", eventDate: yearsAgo(1) },
  { outcome: "no_show", eventDate: yearsAgo(2) },
];
const ex = computeScore(EXAMPLE_HISTORY, EX_NOW);

const RETENTION_YEARS = Math.round(retentionDays() / 365);
const RETENTION_TEXT = RETENTION_YEARS === 1 ? "1 year" : `${RETENTION_YEARS} years`;

// PDPA s.11: who is responsible, why, what is kept, how long, where, and the
// person's rights. Organizers fill in the bracketed parts.
const CONSENT = `[Chapter name] records whether people selected for our events check in. When seats are limited, we use this attendance history to give priority to people who attend or release their seat in advance. A person always makes the final decision, and first-time applicants are not disadvantaged. We keep your email, phone and NIC only as keyed hashes rather than readable text (they still count as personal data), together with each event's date and outcome. Records are deleted after ${RETENTION_TEXT}. The data is stored with Google Cloud in [region], outside Sri Lanka. You can ask for a copy of your record, a correction or its deletion at any time by contacting [contact email]. We reply within 21 working days.`;

const SCORE_REQ = `curl -X POST ${BASE}/api/v1/score \\
  -H "Authorization: Bearer $SHOWUP_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"nic": "853400937V", "email": "nimal@example.com"}'`;

const SCORE_RES = `{
  "matched": true,
  "score": ${ex.score},
  "tier": "${ex.tier}",          // new | reliable | ok | risky
  "selected": ${ex.selected}, "attended": ${ex.attended}, "no_shows": ${ex.no_shows}, "released": ${ex.released},
  "confidence": "${ex.confidence}",    // low <2, medium 2-4, high 5+ selections
  "summary": "${ex.summary}"
}`;

const BATCH_REQ = `{
  "applicants": [
    { "ref": "row-2", "email": "nimal.perera@gmail.com" },
    { "ref": "row-3", "nic": "198534000937", "phone": "077 123 4567" },
    { "ref": "row-4", "phone": "not a number" }
  ]
}`;

const BATCH_RES = `{
  "results": [
    { "ref": "row-2", "score": 0.602, "tier": "ok", ... },
    { "ref": "row-3", "score": ${ex.score}, "tier": "${ex.tier}", ... },
    { "ref": "row-4", "error": "no_valid_identifier" }
  ],
  "counts": { "ok": 1, "risky": 1, "error": 1 }
}`;

const ATT_REQ = `{
  "email": "nimal@example.com",
  "phone": "+94771234567",
  "event_id": "devfest-2026",
  "event_date": "2026-11-29",
  "outcome": "attended"     // attended | no_show | released_seat
}`;

const EXPORT_RES = `{
  "matched": true,
  "events": [
    { "event_id": "devfest-2025", "event_date": "2025-11-29", "outcome": "attended" },
    { "event_id": "io-extended-2026", "event_date": "2026-06-14", "outcome": "no_show" }
  ],
  "score": { "score": 0.5, "tier": "ok", ... },
  "retention": { "kept_from": "2023-12-09" }   // older events are deleted
}`;

const MCP_CC = `claude mcp add --transport http showupscore ${BASE}/api/mcp \\
  --header "Authorization: Bearer $SHOWUP_API_KEY"`;

const MCP_CD = `// claude_desktop_config.json
{
  "mcpServers": {
    "showupscore": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "${BASE}/api/mcp",
               "--header", "Authorization: Bearer \${SHOWUP_API_KEY}"],
      "env": { "SHOWUP_API_KEY": "your-community-key" }
    }
  }
}`;

const MCP_CURSOR = `// .cursor/mcp.json or .vscode/mcp.json
{
  "mcpServers": {
    "showupscore": {
      "url": "${BASE}/api/mcp",
      "headers": { "Authorization": "Bearer your-community-key" }
    }
  }
}`;

const MCP_RAW = `curl -X POST ${BASE}/api/mcp \\
  -H "Authorization: Bearer $SHOWUP_API_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{
        "name":"get_showup_score","arguments":{"phone":"0771234567"}}}'`;

const APPHOSTING = `# one-time setup
firebase init apphosting
firebase apphosting:secrets:set showup-hash-secret     # paste: openssl rand -hex 32
npm run keygen -- gdg-colombo                          # prints the key once, plus its sha256 entry
firebase apphosting:secrets:set showup-api-keys        # sha256:<hex>:gdg-colombo,sha256:<hex>:gdg-kandy

# every push to main deploys; or deploy now
firebase deploy --only apphosting`;

const DOCKER = `docker build -t showupscore .
docker run -p 3000:3000 \\
  -e SHOWUP_HASH_SECRET="$(openssl rand -hex 32)" \\
  -e SHOWUP_API_KEYS="sha256:<hex>:gdg-colombo,sha256:<hex>:gdg-kandy" \\
  -e GOOGLE_APPLICATION_CREDENTIALS=/secrets/sa.json -v "$PWD/secrets:/secrets:ro" \\
  showupscore`;

const IMPORT = `# one file with email/phone/nic and a check-in (yes/no) or outcome column
SHOWUP_API_KEY=k_colombo_xxx npm run import -- --url ${BASE} \\
  --file devfest-2025-selected.csv --event-id devfest-2025 --event-date 2025-11-29

# or two Bevy exports: everyone selected, and everyone who checked in
SHOWUP_API_KEY=k_colombo_xxx npm run import -- --url ${BASE} --preset bevy \\
  --selected registrants.csv --attended checked-in.csv \\
  --event-id devfest-2025 --event-date 2025-11-29 --dry-run`;

export default function Home() {
  return (
    <>
      <div className="wrap">
        <nav className="nav" aria-label="Main">
          <a className="mark" href="#top" id="top">
            <span className="tick" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#15181e" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 12.5l5 5L20 6.5" />
              </svg>
            </span>
            ShowUp Score
          </a>
          <div className="nav-right">
            <ul>
              <li><a href="#how">How it works</a></li>
              <li><a href="#try">Try it</a></li>
              <li><a href="#api">API</a></li>
              <li><a href="#mcp">MCP</a></li>
              <li><a href="#communities">Communities</a></li>
              {DASHBOARD && <li><a href={DASHBOARD}>Dashboard</a></li>}
            </ul>
            <ThemeToggle />
          </div>
        </nav>

        <header className="hero">
          <div>
            <h1>
              Save the seats for people who <span className="hl">show up.</span>
            </h1>
            <p className="lede">
              An open-source attendance score for community events. During selection, organizers see how likely each applicant is to actually come, based on their past check-ins. One small Next.js app with a REST API and an MCP server for your agents.
            </p>
            <div className="ctas">
              <a className="btn primary" href="#mcp">Connect an agent</a>
              <a className="btn ghost" href="#api">Read the API</a>
            </div>
          </div>
          <figure className="venue" style={{ margin: 0 }}>
            <div className="stage" aria-hidden="true" />
            <div className="stage-label">Stage</div>
            <SeatMap />
            <div className="legend">
              <span><i style={{ background: "var(--ink)" }} />Checked in</span>
              <span><i style={{ border: "2px dashed var(--bad)" }} />Ghosted</span>
              <span><i style={{ background: "repeating-linear-gradient(45deg,var(--muted) 0 2px,transparent 2px 5px)", border: "1px solid var(--muted)" }} />Released seat</span>
            </div>
            <figcaption className="fig">Illustration. Every dashed seat is someone on the waitlist who could have come.</figcaption>
            <div className="stubcard" aria-label="Example score result">
              <div className="big">{ex.score.toFixed(2)}</div>
              <div className="meta">
                ROW-3 · {ex.tier.toUpperCase()}
                <br />
                {ex.summary}
                <br />
                confidence: {ex.confidence}
              </div>
            </div>
          </figure>
        </header>
      </div>

      <section id="how">
        <div className="wrap">
          <span className="kicker">How it works</span>
          <h2>Three steps, no black box</h2>
          <p className="intro">No AI model decides who gets a seat. The score is a plain formula over your own check-in history, so you can always explain why someone ranked where they did.</p>
          <div className="steps">
            <div className="step">
              <span className="n">01</span>
              <h3>Import past check-ins</h3>
              <p>Load the registration and check-in exports from previous events with <code>npm run import</code> or the admin page, or post outcomes to <code>/api/v1/attendance</code> as each event closes.</p>
            </div>
            <div className="step">
              <span className="n">02</span>
              <h3>Match people, keep no raw IDs</h3>
              <p>Email, phone and NIC are normalized (old and new NIC formats, local and +94 numbers, Gmail aliases), then stored as keyed HMAC hashes. Any one match links the records.</p>
            </div>
            <div className="step">
              <span className="n">03</span>
              <h3>Score during selection</h3>
              <p>Send your applicant list to the batch endpoint, or ask your agent. Each person gets a probability, a tier and a plain summary like &quot;attended 2 of 5&quot;.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="try">
        <div className="wrap">
          <span className="kicker">Try the formula</span>
          <h2>Move the sliders</h2>
          <p className="intro">
            This runs the same code the API uses. A newcomer starts at 0.50, and older events count for less ({HALF_LIFE === 365 ? "one-year" : `${HALF_LIFE}-day`} half-life).
          </p>
          <FormulaDemo halfLifeDays={HALF_LIFE} />
        </div>
      </section>

      <section id="principles">
        <div className="wrap">
          <span className="kicker">Ground rules</span>
          <h2>A score, not a blacklist</h2>
          <div className="rules">
            <div className="rule"><h3>Newcomers are welcome</h3><p>No history means a neutral 0.50 and the tier <code>new</code>. Nobody is marked risky before they have been selected at least twice.</p></div>
            <div className="rule"><h3>Honesty is rewarded</h3><p>A released seat is recorded but never counted as a no-show, so people have a reason to tell you they cannot make it.</p></div>
            <div className="rule"><h3>People can recover</h3><p>Old events fade. A no-show from two years ago weighs a quarter as much as one from last week.</p></div>
            <div className="rule"><h3>Your data stays yours</h3><p>Each API key belongs to one community. Kandy never sees Colombo&apos;s history, and the other way round.</p></div>
            <div className="rule"><h3>No raw identifiers</h3><p>Only HMAC hashes are stored. The secret lives outside the database, and request bodies are never logged.</p></div>
            <div className="rule"><h3>Humans decide</h3><p>The score informs an organizer. The MCP server tells agents the same thing, and to confirm before changing data.</p></div>
          </div>
        </div>
      </section>

      <section id="api">
        <div className="wrap">
          <span className="kicker">Reference</span>
          <h2>REST API</h2>
          <p className="intro">
            JSON over HTTPS. Authenticate with your community&apos;s key: <code>Authorization: Bearer &lt;key&gt;</code>. Every request accepts any combination of <code>email</code>, <code>phone</code> and <code>nic</code>.
          </p>
          <div className="docs">
            <nav className="rail" aria-label="API sections">
              <span className="grp">Endpoints</span>
              <a href="#ep-score">POST /api/v1/score</a>
              <a href="#ep-batch">POST /api/v1/score/batch</a>
              <a href="#ep-att">POST /api/v1/attendance</a>
              <a href="#ep-export">POST /api/v1/export</a>
              <a href="#ep-forget">POST /api/v1/forget</a>
              <span className="grp">Agents</span>
              <a href="#mcp">MCP server</a>
              <span className="grp">Run it</span>
              <a href="#selfhost">Self-host</a>
              <a href="#import">Import history</a>
            </nav>
            <div>
              <div className="endpoint" id="ep-score">
                <div className="ep-head"><span className="verb">POST</span><span className="path">/api/v1/score</span><span className="desc">Score one applicant.</span></div>
                <div className="ep-body">
                  <CodeBox label="Request">{hl(SCORE_REQ)}</CodeBox>
                  <CodeBox label="Response">{hl(SCORE_RES)}</CodeBox>
                </div>
              </div>

              <div className="endpoint" id="ep-batch">
                <div className="ep-head">
                  <span className="verb">POST</span><span className="path">/api/v1/score/batch</span>
                  <span className="desc">Score up to 1,000 applicants. Use <code>ref</code> (a row or ticket number) to join results back to your sheet without echoing personal data. Bad rows are reported inline instead of failing the batch.</span>
                </div>
                <div className="ep-body">
                  <CodeBox label="Request">{hl(BATCH_REQ)}</CodeBox>
                  <CodeBox label="Response">{hl(BATCH_RES)}</CodeBox>
                </div>
              </div>

              <div className="endpoint" id="ep-att">
                <div className="ep-head">
                  <span className="verb">POST</span><span className="path">/api/v1/attendance</span>
                  <span className="desc">Record what happened for one selected person. Sending the same <code>event_id</code> again overwrites the earlier outcome, so re-importing is safe. If the identifiers link two people stored separately, their records are merged.</span>
                </div>
                <div className="ep-body">
                  <CodeBox label="Request">{hl(ATT_REQ)}</CodeBox>
                </div>
              </div>

              <div className="endpoint" id="ep-export">
                <div className="ep-head">
                  <span className="verb">POST</span><span className="path">/api/v1/export</span>
                  <span className="desc">Everything stored about one person in your community, for access requests: each event&apos;s id, date and outcome, plus their current score. Identifiers are never returned.</span>
                </div>
                <div className="ep-body">
                  <CodeBox label="Response">{hl(EXPORT_RES)}</CodeBox>
                </div>
              </div>

              <div className="endpoint" id="ep-forget">
                <div className="ep-head">
                  <span className="verb">POST</span><span className="path">/api/v1/forget</span>
                  <span className="desc">Erase a person and every identifier linked to them, for data-subject deletion requests. Returns <code>{'{"deleted": true}'}</code> when someone was found.</span>
                </div>
              </div>

              <div className="tablewrap">
                <table>
                  <thead><tr><th>Status</th><th>Meaning</th></tr></thead>
                  <tbody>
                    <tr><td><code>200</code></td><td>OK. Unparseable identifiers are listed in <code>invalid_identifiers</code> while valid ones still count.</td></tr>
                    <tr><td><code>400</code></td><td>Malformed JSON, unknown fields, bad date or outcome, or more than 1,000 applicants.</td></tr>
                    <tr><td><code>401</code></td><td>Missing or unknown API key.</td></tr>
                    <tr><td><code>422</code></td><td>No usable email, phone or NIC in the request, or an <code>event_date</code> older than the retention period (<code>outside_retention</code>).</td></tr>
                    <tr><td><code>429</code></td><td>Rate limit for this key reached. Wait for <code>Retry-After</code> seconds.</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="mcp">
        <div className="wrap">
          <span className="kicker">For agents</span>
          <h2>MCP server built in</h2>
          <p className="intro">
            The same app speaks the Model Context Protocol at <code>/api/mcp</code> over streamable HTTP, stateless, with the same bearer key. Point Claude or any MCP client at it and ask in plain language: &quot;score the applicants in this sheet and flag anyone risky&quot;.
          </p>
          <div className="tools">
            <div className="tool"><code>score_applicants</code><span className="tag">read only</span><p>Batch scoring for a selection list, with counts per tier and a readable summary per row.</p></div>
            <div className="tool"><code>get_showup_score</code><span className="tag">read only</span><p>One applicant&apos;s probability, tier, confidence and history summary.</p></div>
            <div className="tool"><code>record_attendance</code><span className="tag write">writes, idempotent</span><p>Record attended, no_show or released_seat for up to 1,000 people after an event.</p></div>
            <div className="tool"><code>export_person</code><span className="tag">read only</span><p>Everything stored about one person, for access requests.</p></div>
            <div className="tool"><code>forget_person</code><span className="tag danger">destructive</span><p>Erase a person and their linked identifiers. Agents are instructed to confirm first.</p></div>
          </div>
          <CodeTabs
            label="MCP client setup"
            tabs={[
              { id: "cc", title: "Claude Code", code: hl(MCP_CC) },
              { id: "cd", title: "Claude Desktop", code: hl(MCP_CD) },
              { id: "json", title: "Cursor / VS Code", code: hl(MCP_CURSOR) },
              { id: "raw", title: "Raw JSON-RPC", code: hl(MCP_RAW) },
            ]}
          />
        </div>
      </section>

      <section id="selfhost">
        <div className="wrap">
          <span className="kicker">Run it</span>
          <h2>One app, one container</h2>
          <p className="intro">
            Next.js with Firestore for storage, deployed on Firebase App Hosting. Or build the Docker image and run it anywhere that can reach Firestore. The store sits behind an interface, so swapping it later is a small change.
          </p>
          <div className="docs" style={{ marginTop: 32 }}>
            <div />
            <div>
              <CodeBox label="Firebase App Hosting">{hl(APPHOSTING)}</CodeBox>
              <div style={{ height: 16 }} />
              <CodeBox label="Docker">{hl(DOCKER)}</CodeBox>
              <div className="tablewrap" style={{ marginTop: 22 }}>
                <table>
                  <thead><tr><th>Variable</th><th>Purpose</th></tr></thead>
                  <tbody>
                    <tr><td><code>SHOWUP_HASH_SECRET</code></td><td>Required, 16+ characters. Keys the identifier hashes. Keep it in a secret manager, never in the database. Changing it orphans existing history.</td></tr>
                    <tr><td><code>SHOWUP_API_KEYS</code></td><td>Required. Comma-separated entries, one per community. Use hashed <code>sha256:&lt;hex&gt;:community</code> entries from <code>npm run keygen</code> so the server never holds a usable key. Raw <code>key:community</code> works for local development.</td></tr>
                    <tr><td><code>SHOWUP_STORE</code></td><td>Optional, default <code>firestore</code>. Use <code>memory</code> for local development.</td></tr>
                    <tr><td><code>SHOWUP_HALF_LIFE_DAYS</code></td><td>Optional, default 365. How quickly old events fade.</td></tr>
                    <tr><td><code>SHOWUP_RETENTION_DAYS</code></td><td>Optional, default 1095 (three years). Older events are ignored when scoring, refused on import and deleted by the daily retention job.</td></tr>
                    <tr><td><code>SHOWUP_CRON_SECRET</code></td><td>Required for the retention job. 32+ random characters, separate from community keys. Set the same value as the <code>SHOWUP_CRON_SECRET</code> GitHub secret.</td></tr>
                    <tr><td><code>SHOWUP_RATE_REQUESTS_PER_MIN</code></td><td>Optional, default 120. Requests per key per minute, then <code>429</code>.</td></tr>
                    <tr><td><code>SHOWUP_RATE_ROWS_PER_HOUR</code></td><td>Optional, default 20000. People scored or recorded per key per hour. Limits what a leaked key can probe.</td></tr>
                    <tr><td><code>NEXT_PUBLIC_SITE_URL</code></td><td>Optional. Base URL shown in these docs.</td></tr>
                  </tbody>
                </table>
              </div>
              <h3 id="import" style={{ marginTop: 44 }}>Import past events</h3>
              <p className="note">
                Export registrations from Bevy, your form or ticketing tool, then load each event with the script below. It reads only the email, phone and NIC columns and the check-in value; names and other columns never leave your machine. Only people who were selected belong here. Recipes for Bevy, Google Sheets, Zapier, Make and n8n are in <a href={`${REPO}/tree/main/docs/integrations`}>docs/integrations</a>.
              </p>
              <CodeBox>{hl(IMPORT)}</CodeBox>
            </div>
          </div>
        </div>
      </section>

      <section id="communities">
        <div className="wrap">
          <span className="kicker">Sister communities</span>
          <h2>Bring it to your chapter</h2>
          <div className="join">
            <div>
              <p className="intro" style={{ marginTop: 0, marginBottom: 28 }}>
                Run your own instance, or ask the maintainers for a community key on a shared one. Either way your attendance history stays separate. Before you switch it on:
              </p>
              <ul className="check">
                <li><span><strong>Tell attendees.</strong> Fill in the bracketed parts of the notice on the right and add it to your registration form.</span></li>
                <li><span><strong>Collect only what you need.</strong> Email and phone are usually enough. Ask for NIC only if your venue already requires it.</span></li>
                <li><span><strong>Add a &quot;release my seat&quot; link</strong> to reminder emails, and record those as <code>released_seat</code>.</span></li>
                <li><span><strong>Keep a person in the loop.</strong> Use the tier to sort and to choose who gets a reminder call, not to reject automatically.</span></li>
                <li><span><strong>Answer requests within 21 working days.</strong> Use <code>/api/v1/export</code> for a copy of someone&apos;s record and <code>/api/v1/forget</code> to delete it. Old events are deleted automatically after {RETENTION_TEXT}.</span></li>
                <li><span><strong>Don&apos;t score under-16s.</strong> Leave them out of imports and scoring. See the privacy guide in the repository.</span></li>
              </ul>
            </div>
            <div className="consent">
              <span className="kicker">Registration form notice</span>
              <blockquote>{CONSENT}</blockquote>
              <CopyButton className="btn ghost" label="Copy notice" text={CONSENT} />
            </div>
          </div>
        </div>
      </section>

      <div className="wrap">
        <footer>
          <span>ShowUp Score · open source, made in Colombo for community organizers</span>
          <span>
            <a href="#api">API</a> · <a href="#mcp">MCP</a> · <a href="#selfhost">Self-host</a> · <a href={REPO}>GitHub</a>
          </span>
        </footer>
      </div>
    </>
  );
}
