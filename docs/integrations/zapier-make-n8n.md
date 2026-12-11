# Zapier, Make and n8n

Use an HTTP step to call the API when something happens in another tool.

## Score each new registration

Trigger: new form response, new Bevy RSVP email, new row in a sheet.

HTTP step:

- **Method:** `POST`
- **URL:** `https://your-host/api/v1/score`
- **Headers:** `Authorization: Bearer <community key>`, `Content-Type: application/json`
- **Body:**

```json
{ "email": "{{email from the trigger}}" }
```

Write `tier`, `score` and `summary` from the response back to your sheet or CRM. For many rows at once, use `/api/v1/score/batch` with `{"applicants": [{"ref": "...", "email": "..."}]}`.

## Record a check-in

Trigger: a check-in app marks someone present, or a row's "Checked in" cell changes to yes.

- **URL:** `https://your-host/api/v1/attendance`
- **Body:**

```json
{ "email": "{{email}}", "event_id": "devfest-2026", "event_date": "2026-11-28", "outcome": "attended" }
```

No-shows still need recording after the event: run the [Bevy](bevy.md) or [Google Forms](google-forms.md) import with the full selected list, or send `"outcome": "no_show"` for everyone selected who did not check in.

## Where the key lives

- **Zapier:** a Storage by Zapier secret or the connection's auth field, not a plain text step.
- **Make:** a connection or a data store, not a scenario note.
- **n8n:** a credential of type "Header Auth" with name `Authorization` and value `Bearer <key>`.

## What data moves

Email (and phone or NIC if you map them) passes through the automation tool's servers, which are usually outside Sri Lanka. Name the tool in your privacy notice, and turn off logging of request bodies where the tool allows it.
