# NetWorker landing page

The marketing site for NetWorker, live at https://net-worker.ca.

- `cloudflare/home/`: the source of the landing page. Edit there, run `npm run home` in `cloudflare/`, and commit the built files too. See `cloudflare/home/README.md`.
- `index.html`: a built copy of the page. Don't edit it by hand.
- `media/`: the 63-second film with a voiceover (`networker-minute-film-voice.mp4`) and its cover image, served to the site through jsDelivr. `media/film-source/` has the code that made it. The previous film, `networker-data-film.mp4` (41 seconds, music only), is kept so it can be put back. Older films are in git history. Captions are in `cloudflare/public/film.vtt`; change them if the voiceover changes.

Also in this repo:

- `prototype/`: the tap prototype (https://networker-badges.vercel.app) with the live dashboard, admin and report pages. See `prototype/README.md`.

It doesn't change the landing page.
