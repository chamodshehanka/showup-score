# Roadmap

Each stage is a GitHub milestone. Stages run in order: no real attendee data goes in until PDPA readiness is done.

## [v0.2 Launch](https://github.com/chamodshehanka/showup-score/milestone/1)

Run the API in production and point the website at it.

- #6 Deploy the API to Firebase App Hosting
- #7 Point the website examples at the deployed API
- #8 Website links to /admin/import, which does not exist

## [v0.3 PDPA readiness](https://github.com/chamodshehanka/showup-score/milestone/2)

Close the privacy gaps before chapters load real data.

- #9 Retention: delete attendance records after a set period (s.9)
- #10 Access requests: let a person get a copy of their history (s.13, s.17)
- #11 Update the registration notice (s.11)
- #12 Privacy docs: roles, lawful basis, under-16s, DPIA, data map

## [v0.4 Imports and integrations](https://github.com/chamodshehanka/showup-score/milestone/3)

Get history in, and let organizers use the score from tools they already have.

- #13 `npm run import` with Bevy and Google Forms presets
- #14 MCP server at `/api/mcp`
- #15 Google Sheets add-on
- #16 Integration recipes: Bevy, Google Forms, Zapier, Make, n8n
- #17 Community onboarding guide

## [v0.5 Dashboard](https://github.com/chamodshehanka/showup-score/milestone/4)

Built once several chapters are using the API.

- #18 Organizer web dashboard
