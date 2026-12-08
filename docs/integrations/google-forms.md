# Google Forms and Sheets

## Collect

Add to your registration form:

- An email question (or turn on **Collect email addresses**). Add phone or NIC only if you already need them.
- The registration notice from the website, with an unticked checkbox to agree.
- An age question if under-16s might apply, so you can leave them out.

Link the form to a response sheet.

## Score applications

Install the [Google Sheets script](../../integrations/google-sheets/README.md) in the response sheet, then either:

- select the rows and choose **ShowUp Score > Score selected rows**, or
- choose **Score new form responses automatically** so each response is scored as it arrives.

Sort by tier to decide who gets a seat, who gets a reminder call, or who goes on the waiting list. A person makes the final call.

## Record attendance

Add a **Checked in** column to the sheet of selected people and fill it in at the door (yes/no). After the event, select those rows and choose **ShowUp Score > Record attendance for selected rows**.

Or, without the script:

```bash
SHOWUP_API_KEY=k_... npm run import -- --url https://your-host --preset google-forms \
  --file selected.csv --event-id io-extended-2026 --event-date 2026-06-14
```

## What data moves

- **Sent:** email, phone and NIC from the identifier columns, plus the check-in value when recording. Names and other answers stay in the sheet.
- **Key:** in your Apps Script user properties (script) or your shell environment (import).
- **Afterwards:** delete the identifier columns or the whole response sheet once the event is recorded.
