# Bevy (gdg.community.dev)

Bevy has no API for chapter organizers, so use CSV exports with `npm run import`.

## What you need

- Node.js 22+, and a clone of this repository with `npm ci` run once.
- Your community key in the `SHOWUP_API_KEY` environment variable, and the API URL in `SHOWUP_API_URL`.

## After each event

Export two lists from the event's page in Bevy:

1. **Everyone who was selected** (registered, or approved if the event uses approval).
2. **Everyone who checked in.**

Then:

```bash
export SHOWUP_API_URL=https://your-host
export SHOWUP_API_KEY=k_...        # from your maintainer; never commit it

npm run import -- --preset bevy \
  --selected registrants.csv --attended checked-in.csv \
  --event-id devfest-2026 --event-date 2026-11-28 --dry-run
```

`--dry-run` prints the counts and any skipped rows without sending anything. Drop it to import. Selected people who checked in are recorded as `attended`; the rest as `no_show`. People who checked in without being selected are counted but not recorded.

If a single export already has a check-in column, use `--file export.csv` instead of the two files; the column is found automatically, or name it with `--checked-in-col`.

## Loading past events

Run the same command once per past event, oldest first, using each event's own `--event-id` and `--event-date`. Events older than the retention period (three years by default) are refused. Re-running an import is safe: the same `event_id` overwrites the earlier outcome.

## What data moves

- **Read from the CSV:** the `email` column and the check-in value. `first_name`, `last_name`, `company`, `title`, `created_date` and `events_registered_count` are never read.
- **Sent to the API:** email, event id, event date, outcome and a row reference, over HTTPS.
- **Stored:** a keyed hash of the email, and the event outcome.
- **Afterwards:** delete the CSV exports from your computer.
