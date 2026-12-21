# NetWorker tap prototype

The app attendees use (https://networker-badges.vercel.app), plus the host tools for the Communitech demo.
Plain HTML pages and one Node function (`api/nw.js`). No build step.

## Pages

| Page | Who it's for | What it does |
|---|---|---|
| `/s/<CODE>` | Attendees | Badge page: set up, connect, note. |
| `/list`, `/me` | Attendees | My contacts, edit my profile. |
| `/live?goal=300&host=Communitech` | The screen in the room | Live connection count, goal bar, connections every 15 minutes, a "Goal reached!" moment. Press F for full screen. Refreshes every 5 seconds. |
| `/admin` | Omar | Enter the admin key once per tab. Open the dashboard, the report and the sticker sheet; reset one badge or the whole event. "End event" freezes the totals and makes every `/live` screen show the final numbers and stop checking; badges keep working for contacts. Reopen undoes it. |
| `/report` | Omar, then the host | Totals after the event. Admin key needed. "Print or save PDF" makes the PDF to send. |
| `/print` | Omar | Sticker sheet. |

`/live` and `/report` never show emails, notes, or who connected with whom. First names on `/live` are off unless `LIVE_NAMES` is set to `on`; when it is, the setup form's consent text says so.

## Settings (Vercel → project `networker-badges` → Settings → Environment Variables)

| Name | Needed? | Value |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | Already set | Set by Vercel. Never copy it anywhere. |
| `ADMIN_KEY` | Yes, for `/admin` and `/report` | A long random password (20+ characters). Keep it in a password manager. Without it, admin is switched off. |
| `EVENT` | Optional | Short id for the event, e.g. `communitech-iwd-2027`. Each id gets its own totals. Default `demo`. |
| `EVENT_NAME` | Optional | The name shown on the dashboard and report. Default "NetWorker prototype". |
| `LIVE_NAMES` | Leave unset | `on` shows first names of recent connections on `/live`. Ask before turning on. |
| `LINKEDIN_CLIENT_ID` | Optional | From the LinkedIn app's Auth tab. With the secret below, shows "Fill in with LinkedIn" on badge setup and My profile. |
| `LINKEDIN_CLIENT_SECRET` | Optional | Same tab. Secret: paste it only here. |

Environment variables only take effect after the next deploy.

## Fill in with LinkedIn

`api/li.js` uses LinkedIn's self-serve "Sign In with LinkedIn using OpenID Connect". It fills name, email and photo. LinkedIn doesn't hand out the profile link on that product, so people still paste their link (or just their username) into the LinkedIn box. Nothing from LinkedIn is stored unless the person presses Save; photos are only accepted from `media.licdn.com`. In the LinkedIn app, add `https://networker-badges.vercel.app/api/li` as an Authorized redirect URL. Photos show on the badge card and as faces in My contacts (initials when there's no photo).

## How the numbers are kept

`s/<EVENT>.json` in the Blob store holds running totals: which badges were set up, each connected pair (badge codes and a time, nothing else), and badge view counts. The API updates it when a badge is set up or a new pair connects, with a safe "only write if nobody else just wrote" check, so busy moments don't lose counts. The dashboard reads only this one file, and the answer is cached for 5 seconds, so many screens cost the same as one.

A pair counts once, whoever taps first. Sample badges don't count. Badge views are counted by type (owner, paired phone, not paired) and saved in batches, so they're approximate. No IP addresses or device details are stored.

Resetting the whole event deletes every profile and connection (including Omar's own badge) and zeroes the totals. Samples stay because they live in `codes.json`.

## Blob costs (Hobby plan, checked December 2026)

Free each month: 2,000 "advanced" operations (each save or list) and 10,000 "simple" ones (each read). Going over on Hobby doesn't charge you; it **switches Blob off for the project for 30 days**, which would stop every badge.

Measured in the local tests: about 3.3 saves and 6.3 reads per connection, including setups and views. A 300-connection event is roughly 1,000 saves and 1,900 reads, plus about 2,200 reads for a dashboard left open 3 hours. That fits, but with little room for a second event or lots of testing in the same month. Pro has these as paid usage instead of a hard stop.

## Run it locally

```bash
npm install
ADMIN_KEY=local-test-admin-key npm run dev           # http://localhost:3000, fake in-memory storage
ADMIN_KEY=local-test-admin-key npm run dev -- --seed # same, with two hours of made-up numbers
npm test                                             # API tests, also fake storage
```

Local runs never touch the real Blob store.

## Deploy

Not connected to Git yet. From this folder: `vercel login`, `vercel link` (team "omar-ultimate-vercel", project "networker-badges"), then `vercel` for a preview link or `vercel --prod` for the live site.
