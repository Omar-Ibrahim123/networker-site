# Forwarders for the old Vercel addresses

Everything moved to Cloudflare (see `../cloudflare`). These tiny sites replace the old Vercel ones so old links and the NFC tags already written keep working.

- `badges/`: deployed to Vercel project `networker-badges` (networker-badges.vercel.app). Sends every page to the same page on the Cloudflare site and carries the phone's badge pairing along.
- `landing/`: deployed to Vercel project `networker` (networker-two.vercel.app). Sends everything to the Cloudflare site's welcome page.

When net-worker.ca is attached, change the target address in both and redeploy.
