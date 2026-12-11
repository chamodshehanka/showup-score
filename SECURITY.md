# Security

ShowUp Score handles attendance history linked to email addresses, phone numbers and Sri Lankan NICs. We take reports seriously.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting (Security tab, "Report a vulnerability"). Do not open a public issue. We aim to reply within 7 days.

## How data is protected

- Only HMAC-SHA256 hashes of normalised identifiers are stored. Raw emails, phones and NICs are never stored or logged.
- `SHOWUP_HASH_SECRET` keys those hashes. Phone numbers and NICs have few possible values, so a leaked secret would let someone reverse the hashes by brute force. Keep it in Cloud Secret Manager only, generate it with `openssl rand -hex 32`, and use a different one per environment.
- API keys are stored as SHA-256 digests (`sha256:<hex>:community`, made with `npm run keygen`), compared in constant time, and each maps to exactly one community.
- Per-key rate limits (`SHOWUP_RATE_REQUESTS_PER_MIN`, `SHOWUP_RATE_ROWS_PER_HOUR`) limit what a leaked key can probe.
- Each API call writes one audit line with the key id (a short digest prefix, not the key), route, row count and status. Never identifiers.
- Firestore security rules deny all client access. Only the server, through the Admin SDK, reads or writes data.
- Responses never echo identifiers. Batch results are joined back by your own `ref`.

- Dashboard sign-in uses Google through Firebase Auth. The server accepts only ID tokens from the last 5 minutes with a verified email listed in `SHOWUP_ADMINS`, then issues a Firebase session cookie (`__session`, httpOnly, Secure, SameSite=Strict, 8 hours) that is verified, including revocation, on every request. Every page and server action re-checks the session and the community. Signing out revokes the session.
- Dashboard actions use the API's validation, row limits and audit log; audit lines carry a short digest of the organizer's id, never their email.
- Dashboard CSV files are parsed in the browser; only identifier columns are sent.

## Operating it safely

- Give the App Hosting service account only the `Cloud Datastore User` role and `Firebase Authentication Admin` (for session cookies), plus access to its own secrets.
- Remove an organizer by deleting their entry from `showup-admins`; their session stops working on the next request.
- Rotate a community's key if it is ever pasted into chat, a ticket or a log: create a new one with `npm run keygen`, replace the entry in `SHOWUP_API_KEYS`, redeploy.
- Changing `SHOWUP_HASH_SECRET` orphans all existing history. Only do it if the secret leaked, and then re-import.
- Honour access requests with `POST /api/v1/export` and deletion requests with `POST /api/v1/forget`, within 21 working days.
- Records older than `SHOWUP_RETENTION_DAYS` (default 3 years) are deleted daily by the `Retention` workflow, which calls `POST /api/internal/retention` with `SHOWUP_CRON_SECRET`. Keep that secret in Secret Manager and as a GitHub secret only, and rotate it like a key.
- See [docs/PRIVACY.md](docs/PRIVACY.md) for roles, lawful basis, the data map and breach steps.
