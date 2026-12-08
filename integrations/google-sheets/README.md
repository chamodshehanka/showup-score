# ShowUp Score for Google Sheets

A small Apps Script that adds a **ShowUp Score** menu to a Google Sheet, so organizers can score applicants and record attendance without leaving the sheet.

## What it does

| Menu item | What happens |
|---|---|
| Score selected rows | Sends the email, phone and NIC of the selected rows to `/api/v1/score/batch` and writes **ShowUp tier**, **score**, **confidence** and **summary** columns. |
| Record attendance for selected rows | Asks for the event id and date, reads the check-in column (yes/no, true/false, x) and posts `attended` or `no_show` to `/api/v1/attendance/batch`. Writes a **ShowUp recorded** column. |
| Score new form responses automatically | For a sheet linked to a Google Form: each new response is scored as it arrives. |
| Settings | Saves the API URL and your community key in your **user properties**. They are not stored in the sheet, so people you share it with cannot see them. |

Columns are found by their header in row 1: `Email` or `Email Address`, `Phone` or `Mobile number`, `NIC`, and `Checked in` or `Attended`. Names and any other columns are never sent.

## Install

1. Open the sheet, then **Extensions > Apps Script**.
2. Replace the contents of `Code.gs` with [`Code.gs`](Code.gs).
3. Click the gear icon (**Project Settings**), tick **Show "appsscript.json" manifest file in editor**, and replace it with [`appsscript.json`](appsscript.json).
4. Save, reload the sheet, and open **ShowUp Score > Settings**.
5. The first run asks you to authorise the script. It needs access to the current spreadsheet only, to call external URLs (the API), to show prompts, and to manage its own form trigger.

## Good practice

- Use the tier to sort and prioritise. A person makes every final seat decision.
- Leave out under-16s and anyone who was not selected when recording attendance.
- Delete the sheet, or the identifier columns, once the event is over and attendance is recorded.
- If a key is ever pasted into the sheet, a chat or an email, ask the maintainer to rotate it.
