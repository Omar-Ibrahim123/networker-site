# NetWorker on Cloudflare (Workers + D1)

The badge app and welcome page, live at **https://net-worker.ca**. Pages opened on the old workers.dev address (or www) move to net-worker.ca and bring the phone's badge pairing along; the API answers on every address.

## Addresses

| Address | Page |
|---|---|
| `/` | Landing page, built from `home/` (`npm run home`; see `home/README.md`) |
| `/sample-report` | A made-up event report, linked from the landing page |
| `/app` | Badge app home on a paired phone |
| `/s/<CODE>` | A badge (what NFC tags and QR codes point to) |
| `/me`, `/list` | Edit my profile, my contacts |
| `/<event>` | Event page |
| `/<event>/live` | Live dashboard (`?goal=150&host=Communitech`) |
| `/<event>/admin`, `/<event>/report`, `/<event>/print` | Host tools, report, sticker sheet |
| `/live`, `/admin`, `/report`, `/print` | Old addresses, forwarded to the `demo` event |

Every badge code belongs to one event. In `/<event>/admin` you can create events, move existing badges into an event (to reuse stickers already written) and make new blank badges.

## Company totals

The report's "By company" table is worked out when the report is opened (`src/companies.js`) from the "Company or school" each guest typed. Capitals, punctuation and endings like "Inc." are ignored. On the report, hosts can mark sponsors and join spellings that differ more ("University of Waterloo = UWaterloo, UW"). Companies with fewer than 3 people never get a connection count, because it could show what one person did.

## Storage (D1)

Tables are in `migrations/`. Each event keeps running totals in its own row, so a live screen's check reads about 50 rows at most. Free plan: 5 million rows read and 100,000 written per day. Going over makes requests fail until midnight UTC; nothing is lost.

## Run and test locally

```bash
npm ci
npm test        # starts the real Worker locally with a throwaway database
npm run dev     # http://localhost:8787 (add ADMIN_KEY=... to a .dev.vars file for admin)
```

## Load test (test copy only)

Run the "Load test badges" workflow with `seed`, then `node test/load.mjs --base https://networker-preview.<account>.workers.dev --guests 500 --rounds 3`, then the workflow again with `clean`. The free plan's daily limits are shared with the live site, and that run uses about 25,000 of the 100,000 rows. Measured use: about 6 rows written per badge setup and 11 per new connection.

## Deploy

`.github/workflows/cloudflare.yml` does it, using repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (optional: `ADMIN_KEY`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, copied into the Worker on each deploy).

- Push to `main` touching `cloudflare/`: deploys the **preview** Worker `networker-preview` with its own test database.
- Run the workflow by hand with target `production`: deploys `networker` with the real database.

The first run of each creates its database. Then attach `net-worker.ca` to the `networker` Worker in Cloudflare (Workers > networker > Settings > Domains & Routes > Add > Custom domain), and add `https://net-worker.ca/api/li` (and the preview's `/api/li`) as Authorized redirect URLs in the LinkedIn app.
