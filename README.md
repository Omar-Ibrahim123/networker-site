# NetWorker landing page

The marketing site for NetWorker, live at https://networker-waterloo.vercel.app.

- `index.html`: the whole site (one page, no build step).
- `media/`: the 63-second film with a voiceover (`networker-minute-film-voice.mp4`) and its cover image, served to the site through jsDelivr. `media/film-source/` has the code that made it. The previous film, `networker-data-film.mp4` (41 seconds, music only), is kept so it can be put back. Older films are in git history. Captions are in `cloudflare/public/film.vtt`; change them if the voiceover changes.

Also in this repo:

- `prototype/`: the tap prototype (https://networker-badges.vercel.app) with the live dashboard, admin and report pages. See `prototype/README.md`.

It doesn't change the landing page; the landing page is still the root `index.html`.
