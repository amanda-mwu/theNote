# Website

Eight static pages, one stylesheet and one script. No trackers or outside requests.

`invite.html` is where an invitation leads: `invite.html#CODE`. Browsers never send the part after the `#`, so the host does not learn the
code; only `invite.js` reads it, on the phone. The app uses this page once `EXPO_PUBLIC_SITE_URL` is a public https address. No other page
needs a script.

Open `index.html` to preview; upload the folder to any static host to publish.

## Only the owner can supply
Search for `OWNER TO CONFIRM`. Do not publish while any remain.

| Item | Where |
|---|---|
| Legal name | privacy, terms |
| Postal address | privacy, terms |
| Phone number (COPPA notices ask for one) | privacy |
| Contact email, monitored | privacy, terms, support, delete-account, child-safety |
| Child safety contact: a named person and email | child-safety |
| Effective date | privacy, terms |
| Governing law | terms |
| Liability and dispute wording, after legal review | terms |
| Email provider | privacy |
| Consent provider (or remove the line while age 12 is off) | privacy |
| Days to complete an emailed deletion request | delete-account |

## Before publishing
- Have a lawyer read privacy, terms and child-safety.
- The daily clean-up must be running (`docs/DEPLOYMENT.md`). Without it the times on privacy and delete-account are not true.
- The times must match `docs/PRIVACY.md`, which follows the server's `purge_expired()`.
- Keep the version in `terms.html` equal to `TERMS_VERSION` in `src/domain/limits.ts`.
- Steps that name Settings or Report must match the finished app.
- The stores need the addresses of `privacy.html`, `support.html`, `delete-account.html` and, if asked, `child-safety.html`.
