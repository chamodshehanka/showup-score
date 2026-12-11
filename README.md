# ShowUp Score

An open-source attendance score for community events. When seats are limited, organizers can see who reliably shows up, who releases their seat in advance, and who tends not to come, then decide with a person in the loop.

Website and API docs: https://chamodshehanka.github.io/showup-score/

[![CI](https://github.com/chamodshehanka/showup-score/actions/workflows/ci.yml/badge.svg)](https://github.com/chamodshehanka/showup-score/actions/workflows/ci.yml)
[![PDPA](https://github.com/chamodshehanka/showup-score/actions/workflows/pdpa.yml/badge.svg)](https://github.com/chamodshehanka/showup-score/actions/workflows/pdpa.yml)

## How the score works

Every past event where a person was selected counts as either `attended` or `no_show`, weighted by age so old events fade:

```
w     = 0.5 ^ (age_days / half_life)            # half_life defaults to 365 days
score = (sum attended*w + 1) / (sum selected*w + 2)
```

- New people start at 0.5 and get the `new` tier, so first-time applicants are not disadvantaged.
- `released_seat` (giving a seat back in advance) is recorded but never counts against anyone.
- Tiers: `reliable` at 0.75 and above, `ok` at 0.5 and above, `risky` below that, but only after 2 or more selections.
- Confidence: `low` under 2 selections, `medium` 2 to 4, `high` 5 or more.

The formula lives in [`lib/score.ts`](lib/score.ts) and is shared by the API and the website demo.

## API

All endpoints take JSON over `POST` with `Authorization: Bearer <community key>`. Identify a person with any of `email`, `phone` or `nic` (Sri Lankan NIC, old or new format).

| Endpoint | Purpose |
|---|---|
| `POST /api/v1/score` | Score one applicant. |
| `POST /api/v1/score/batch` | Score up to 1000 applicants, joined back by your own `ref`. |
| `POST /api/v1/attendance` | Record one outcome: `attended`, `no_show` or `released_seat`. |
| `POST /api/v1/attendance/batch` | Record up to 1000 outcomes. |
| `POST /api/v1/export` | Everything stored about one person, for access requests. |
| `POST /api/v1/forget` | Delete a person and every linked identifier. |
| `GET /api/healthz` | Health check. |

```bash
curl -X POST https://your-host/api/v1/score \
  -H "Authorization: Bearer $SHOWUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email": "nimal@example.com"}'
```

Each community key sees only its own community's history. Full request and response examples are on the website.

### MCP

The same key works with the MCP server at `/api/mcp` (streamable HTTP, stateless). Tools: `get_showup_score`, `score_applicants`, `record_attendance`, `export_person`, `forget_person`.

```bash
claude mcp add --transport http showupscore https://your-host/api/mcp \
  --header "Authorization: Bearer $SHOWUP_API_KEY"
```

### Organizer dashboard

`/dashboard` on the API host. Organizers sign in with Google; only accounts listed in `SHOWUP_ADMINS` get in, and only to their own communities. It can:

- show each event's attended, no-show and released counts,
- score an applicant CSV and download it with tiers,
- record an event from one or two CSV exports (Bevy or Google Forms),
- log access, correction and deletion requests with their 21-working-day due date, and export or delete a person's record,
- list the community's key ids.

CSV files are parsed in the browser; only email, phone, NIC and outcomes reach the server.

### Integrations

- [Google Sheets script](integrations/google-sheets/README.md): score and record attendance from a sheet menu.
- [Recipes](docs/integrations/README.md) for Bevy, Google Forms, Zapier, Make, n8n and "release my seat" links.
- [Onboarding a chapter](docs/ONBOARDING.md): keys, rotation and the chapter checklist.

## Privacy

- Emails, phones and NICs are normalised and stored only as HMAC-SHA256 hashes keyed by `SHOWUP_HASH_SECRET`. These are pseudonymised, so they are still personal data.
- Logs record the key id, route, row count and status, never identifiers.
- Firestore rules deny all client access. Only the server reads or writes.
- Events older than `SHOWUP_RETENTION_DAYS` (default 3 years) are ignored, refused and deleted daily by the `Retention` workflow.
- The project follows Sri Lanka's Personal Data Protection Act No. 9 of 2022 as engineering guidance: the [PDPA skill](https://github.com/Thulaa123/sri-lanka-pdpa-skill) is installed in `.agents/skills/`, and every push and pull request is checked by a pre-push hook and the `PDPA` workflow.

Organizers running it are responsible for telling attendees (a ready-made registration notice is on the website), keeping a person in the loop for seat decisions, and answering access and deletion requests within 21 working days. [docs/PRIVACY.md](docs/PRIVACY.md) covers roles, lawful basis, under-16s, the data map and a short DPIA. See [SECURITY.md](SECURITY.md) for how data is protected and how to report a vulnerability.

## Run locally

Requires Node.js 22 or later.

```bash
npm ci
cp .env.example .env.local   # uses the in-memory store
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Unit and API tests. |
| `npm run typecheck` | TypeScript check. |
| `npm run dev:emulators` | Auth and Firestore emulators for trying the dashboard locally (see `.env.example`). |
| `npm run test:emulator` | Store tests against the Firestore emulator (needs the Firebase CLI and Java). |
| `npm run keygen -- <community>` | Create a community API key and its hashed entry for `SHOWUP_API_KEYS`. |
| `npm run import -- --help` | Import an event's attendance from CSV (Bevy, Google Forms or any sheet). See [docs/integrations/bevy.md](docs/integrations/bevy.md). |

### Configuration

| Variable | Purpose |
|---|---|
| `SHOWUP_HASH_SECRET` | Required, 16+ characters. Keys the identifier hashes. Changing it orphans existing history. |
| `SHOWUP_API_KEYS` | Required. Comma-separated `sha256:<hex>:community` entries from `npm run keygen`. |
| `SHOWUP_STORE` | `firestore` (default) or `memory`. |
| `SHOWUP_HALF_LIFE_DAYS` | Default 365. |
| `SHOWUP_RETENTION_DAYS` | Default 1095 (three years). |
| `SHOWUP_CRON_SECRET` | Required for the retention job. 32+ random characters, also set as a GitHub secret. |
| `SHOWUP_RATE_REQUESTS_PER_MIN` | Default 120 per key. |
| `SHOWUP_RATE_ROWS_PER_HOUR` | Default 20000 per key. |
| `SHOWUP_AUDIT_LOG` | `off` disables the audit log. |
| `NEXT_PUBLIC_SITE_URL` | Base URL shown in the docs. |
| `SHOWUP_ADMINS` | Dashboard organizers: `email:community` pairs, comma-separated. |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Firebase web app config for Google sign-in. Public by design. |

## Deploy

- **API:** Firebase App Hosting with [`apphosting.yaml`](apphosting.yaml), or the [`Dockerfile`](Dockerfile) anywhere that runs containers. Choose a region close to your users and note that storing data outside Sri Lanka is a cross-border transfer under the PDPA.
- **Dashboard:** in the Firebase console enable **Authentication > Google**, add your API host to the authorised domains, register a web app and put its config in `apphosting.yaml`, then set the `showup-admins` secret.
- **Retention:** set the `SHOWUP_CRON_SECRET` repository secret (same value as the server's) and the `SHOWUP_API_URL` variable; the `Retention` workflow then runs daily.
- **Website:** GitHub Pages builds a static export on every push to `main` ([`pages.yml`](.github/workflows/pages.yml)). Set the `SHOWUP_API_URL` repository variable so the examples point at your API.

## Roadmap

Planned work is tracked as GitHub milestones. See [ROADMAP.md](ROADMAP.md).

## License

[MIT](LICENSE)
