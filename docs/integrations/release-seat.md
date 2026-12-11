# "Release my seat" links

People who give their seat back in advance should never be treated like no-shows. Record them as `released_seat`: it is counted in their history but never lowers their score.

## Simple version

1. In reminder emails, add: "Can't make it? Reply RELEASE and we'll give your seat to someone on the waiting list."
2. When someone replies, record it:

```bash
curl -X POST https://your-host/api/v1/attendance \
  -H "Authorization: Bearer $SHOWUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email": "<their email>", "event_id": "devfest-2026", "event_date": "2026-11-28", "outcome": "released_seat"}'
```

Or mark them `released_seat` in the outcome column of your import file.

## Automated version

Use a Google Form ("I can't attend", with the email question) linked in the reminder, and a [Zapier, Make or n8n](zapier-make-n8n.md) step that posts `released_seat` for each response. Offer the seat to the next person on the waiting list in the same flow.

## Timing

Record a release only if it came before the event started. If someone tells you afterwards, they did not release their seat; record `no_show`.
