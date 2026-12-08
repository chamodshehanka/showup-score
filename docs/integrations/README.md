# Integration recipes

Everything goes through the same REST API (or the MCP server), so any tool that can send an HTTP request works. Each recipe says where the community key lives and what personal data moves where.

| Recipe | Use it when |
|---|---|
| [Bevy](bevy.md) | Your chapter runs events on gdg.community.dev. |
| [Google Forms and Sheets](google-forms.md) | Applications come in through a Google Form. |
| [Zapier, Make and n8n](zapier-make-n8n.md) | You want scoring or check-ins to happen automatically. |
| [Release my seat](release-seat.md) | You want people to give seats back instead of not turning up. |

Rules for every integration:

- Send only email, phone or NIC, plus a `ref` you choose (a row or ticket number). Never names.
- Keep the key in the tool's secret store, never in a sheet cell, a form, a URL or a chat.
- Only record attendance for people who were **selected**, and leave out under-16s.
- The score helps a person decide. It never rejects anyone on its own.
