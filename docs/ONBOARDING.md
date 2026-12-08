# Bringing a chapter on board

For maintainers running a shared instance, and for chapters joining one.

## 1. The chapter asks

A chapter organizer opens an issue or emails the maintainers with:

- the chapter's id, lowercase with dashes (for example `gdg-galle`),
- who the contact for data requests is,
- confirmation that they have read [PRIVACY.md](PRIVACY.md) and will add the registration notice to their forms.

Do not put keys, attendee data or personal email addresses in the issue.

## 2. The maintainer creates a key

```bash
npm run keygen -- gdg-galle
```

It prints the key once and a `sha256:<hex>:gdg-galle` entry. Only the entry goes on the server.

1. Add the entry to the `showup-api-keys` secret, comma-separated after the existing ones:
   ```bash
   firebase apphosting:secrets:set showup-api-keys
   ```
2. Roll out a new version so the server reads it: push to `main`, or `firebase apphosting:rollouts:create <backend-id>`.
3. Send the key to the organizer privately (a password manager share or an encrypted message). Never by issue, chat channel or plain email.
4. Sign the short processor agreement described in [PRIVACY.md](PRIVACY.md#1-who-is-responsible-s22).

## 3. Rotating or revoking a key

Rotate whenever a key was pasted into a chat, ticket, sheet cell, log or commit, or when an organizer leaves.

1. `npm run keygen -- gdg-galle` for a new key.
2. Replace the chapter's old entry in `showup-api-keys` with the new one (to revoke, just remove it), and roll out.
3. Give the new key to the organizer and update it in their Sheets settings, automations and shell.

History stays: it belongs to the community id, not the key.

## 4. Chapter checklist

Before importing real data:

- [ ] Registration notice added, with the chapter name, contact and region filled in.
- [ ] Lawful basis chosen and written down.
- [ ] Under-16s left out of forms or imports.
- [ ] A person makes every seat decision; the tier only sorts.
- [ ] Someone owns access and deletion requests and answers within 21 working days (`/api/v1/export`, `/api/v1/forget`).
- [ ] The key is stored only in a password manager, Apps Script user properties or an automation tool's secret store.

## 5. Self-hosting instead

A chapter can run its own instance with its own Firebase project or the Docker image (see the README). It then holds its own `SHOWUP_HASH_SECRET`, keys and data, and is both controller and processor. History does not move between instances, because each instance hashes identifiers with its own secret.
