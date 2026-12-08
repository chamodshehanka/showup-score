# Privacy guide for chapters

ShowUp Score processes personal data about people in Sri Lanka, so Sri Lanka's Personal Data Protection Act, No. 9 of 2022 (PDPA) applies. This guide covers the decisions that code cannot make for you. Section numbers refer to the Act as certified in 2022.

> Engineering guidance, not legal advice. Some points are unsettled: the dates when Parts I to IV come into force, the changes made by the amendment Act, and the breach-notification deadline. The [PDPA skill](https://github.com/Thulaa123/sri-lanka-pdpa-skill) in `.agents/skills/sri-lanka-pdpa/references/legal-status.md` tracks them. Have someone qualified review your notice and decisions before you use real data.

## 1. Who is responsible (s.22)

| Role | Who | What it means |
|---|---|---|
| Controller | Each chapter (for example GDG Colombo) | Decides to score its attendees, answers their requests, owns its notice. |
| Processor | Whoever runs the instance the chapter uses | Processes only on the chapter's instructions, keeps the data secure, helps with requests. |

If a chapter runs its own instance, it is both. If several chapters share one instance, the operator needs a short written agreement with each chapter covering: purpose, security measures, help with requests and breaches, deletion when the chapter leaves, and no other use of the data.

## 2. Lawful basis (s.5, Schedule I)

Pick one per chapter and write it down.

- **Consent.** The default notice on the website assumes this. Consent must be a clear action on the registration form (an unticked checkbox, not a pre-ticked one), and withdrawing it must be as easy as giving it: `POST /api/v1/forget`.
- **Legitimate interests.** Fairly allocating limited seats can be a legitimate interest, but you must balance it against attendees' rights and record that balance. Choose this only with advice.

## 3. Under-16s (s.5, Schedule II)

Personal data of a child (under 16) is a special category and needs a parent or guardian's consent. ShowUp Score's recommendation: **do not score or record under-16s**. For school or student events, either leave the age-restricted list out of imports entirely, or add an age question to the form and drop those rows before importing.

## 4. Automated decisions (s.18)

The score must never decide on its own who gets a seat. Use the tier to sort a list, to pick who gets a reminder call, or to break ties, and have an organizer make every final decision. If someone asks why they were not selected, an organizer reviews the decision and can explain it with `POST /api/v1/export`.

## 5. Data map (s.12)

| Data | Stored as | Where | Who can access | Kept for |
|---|---|---|---|---|
| Email, phone, NIC | HMAC-SHA256 hashes keyed by `SHOWUP_HASH_SECRET` (pseudonymised, still personal data) | Firestore, `communities/{chapter}/ids` | The server only (Firestore rules deny all clients) | Until the person has no events left |
| Event id, date, outcome | Plain values | Firestore, `communities/{chapter}/people` | The server only | `SHOWUP_RETENTION_DAYS`, default 3 years |
| Audit log | Key id, route, row count, status. No identifiers | Cloud Logging | Project owners | Cloud Logging retention (default 30 days) |
| Organizer emails | Plain, in the `showup-admins` secret; Google account in Firebase Auth | Secret Manager, Firebase Auth | Maintainers | Until the organizer is removed |
| Request log | Type, dates, status, organizer's note, organizer digest. No identifiers | Firestore, `communities/{chapter}/requests` | The server only | Until deleted by the chapter |
| Raw CSVs and sheets | Readable personal data | The organizer's own computer or Google Drive | The chapter | The chapter's own policy. Delete exports after importing |

**Cross-border transfer (s.26).** There is no Google Cloud region in Sri Lanka, so data stored in Firestore leaves the country. Choose a nearby region (`asia-south1` Mumbai or `asia-southeast1` Singapore), name it in the notice, and record your transfer basis (consent, or contractual safeguards through Google Cloud's data processing terms).

## 6. Retention (s.9)

Events older than `SHOWUP_RETENTION_DAYS` (default 1095 days) are ignored when scoring, refused by the API and deleted by the daily `Retention` workflow. With the default 365-day half-life, a three-year-old event already counts for less than 12.5%, so a shorter period is reasonable too. State the period in your notice.

## 7. Requests from attendees (ss.13 to 17)

| Request | How | Deadline |
|---|---|---|
| Access (s.13) | `POST /api/v1/export` with their email, phone or NIC | 21 working days |
| Correction (s.15) | Re-send the right outcome with `POST /api/v1/attendance` and the same `event_id` | 21 working days |
| Deletion or withdrawal of consent (ss.14, 16) | `POST /api/v1/forget` | 21 working days |

Before answering, check the requester controls the email or phone (reply to that address, or send a code). Log each request with the date received and the date answered, and never paste identifiers into issues, chats or tickets. If you refuse a request, give reasons and say they can appeal to the Data Protection Authority (s.19).

## 8. Impact assessment (s.24)

Scoring people is profiling, so do a short DPIA before going live. A page is enough:

1. **What and why.** Attendance outcomes for selected applicants, used to allocate limited seats fairly.
2. **Necessity.** Email alone usually identifies people well enough. Collect phone or NIC only if you already need them.
3. **Risks.** Unfair exclusion (mitigated by human review, newcomers scoring as `new`, released seats never counting against anyone); re-identification if the hash secret leaks (mitigated by Secret Manager and rotation guidance in SECURITY.md); a leaked community key used to probe whether someone attended (mitigated by rate limits and audit logs); data kept too long (mitigated by retention).
4. **Residual risk and sign-off.** Who reviewed it, when, and when to review again (yearly, or when you add a new data source).

If the residual risk is high, s.25 may require consulting the Authority first.

## 9. Breaches (s.23)

If the hash secret, a community key or Firestore access leaks:

1. Rotate the secret or key (see SECURITY.md).
2. Use the audit log to work out which communities and time range were affected.
3. Notify the Data Protection Authority, and affected people where required, within the deadline set by the Authority's rules. Until that is confirmed, plan to notify within 72 hours of discovery.

## 10. GDG program rules

GDG chapters also follow Google's community guidelines and program terms for handling member data. Check them before using Bevy exports for anything beyond running the event, and keep attendee data out of public repositories and shared drives.
