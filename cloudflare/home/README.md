# The landing page (net-worker.ca)

Source for `public/index.html`. Edit here, then `npm run home` (from `cloudflare/`) and commit the built files too: the deploy doesn't build.
`npm run home -- --serve` serves it on :8787 with the live site's content rules and rebuilds on save.

| | |
|---|---|
| `page.html` | head, header, footer |
| `sections/*.html` | one file per section, in the order listed in `build.mjs` |
| `css/base.css` | colours, type, buttons, header. Each section has its own css file beside it |
| `js/main.js` | starts each section shortly before it's on screen, the header count, film, contact |
| `js/price-bake.js` | draws the crowd's people into `public/people.webp` (run by hand) |
| `fonts.mjs` | makes `public/fonts/` (run by hand) |
| `js/data.js` | the made-up room (people, companies, connections) that the room and the report share |

## The idea

The page is one evening. You tap the founder's badge, put stickers on your own, walk into a room, every hello is counted, and the count prints as the report a sponsor would get. Effects are kept only if they show what the product does.

- Buyers are event organizers with about a minute. The message: **track** connections and **prove it to sponsors**; it works with the badges they already use. Networking events only.
- Few words, plain ones. No clock times. Only claim what the app does. Sample numbers are labelled as samples.
- No scroll-jacking, pinned scenes, parallax or tilt on scroll (Omar turned those down). Motion plays on its own once a section is seen, or answers the visitor's hand.
- Without WebGL, with reduced motion or with data saver, each section shows a finished still version.
