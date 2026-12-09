# AMC Wrapped

An unofficial year-in-review for AMC Theatres moviegoers. It's a static site with no backend.

1. A bookmarklet runs on amctheatres.com while you're signed in. It reads your order history in your browser and produces a JSON file.
2. This site loads that JSON, either handed over directly by the bookmarklet or uploaded by you, and builds the story cards in the browser.

Nothing is uploaded anywhere.

## Files

| Path | What it is |
|---|---|
| `index.html` | Landing page (setup steps, file loader) and the story view |
| `assets/stats.js` | Turns the export into stats. No DOM, also runs in Node |
| `assets/app.js` | Landing page behavior and the story cards |
| `assets/styles.css` | Styles |
| `assets/config.js` | Site settings: the TMDB read-only token for posters |
| `exporter/amc-export.js` | Bookmarklet source |
| `bookmarklet.txt` | Built bookmarklet. The landing page loads it for the install button |
| `tools/build-bookmarklet.js` | Builds `bookmarklet.txt` |

## Deploy to GitHub Pages

1. Push this folder to a repo, for example `amc-wrapped`.
2. Under Settings › Pages, deploy from the `main` branch, root folder.
3. Build the bookmarklet with your Pages URL. This turns on the "Open my Wrapped" button in the bookmarklet panel:

   ```sh
   node tools/build-bookmarklet.js https://www.garritstrenge.com/amc/
   ```

   Commit `bookmarklet.txt`. If you run it without a URL, the panel only offers Download/Copy JSON.

## How the handoff works

1. "Open my Wrapped" in the bookmarklet panel opens `SITE_URL#from-amc`.
2. The new tab sends `{type: 'amcw-ready'}` to its opener, which is the AMC tab.
3. The AMC tab replies with `{type: 'amcw-data', payload}`, but only to the site's origin.
4. The site only accepts data from `*.amctheatres.com` origins.

If a browser cuts the link between the tabs (popup blockers, some iOS cases), use Download JSON and upload the file instead.

## Counting rules

- **Movies watched:** unique movie and start time, for showings in the selected year that have already happened.
- **Cancelled orders:** an order is cancelled if it's fully refunded, or if it has no seat and no A-List savings line (AMC lists these but charges nothing). A showing where every order was cancelled counts as a "plan that fell through".
- **You:** the organizer of orders with a full party list. Only the account owner sees full lists.
- **Times and days:** taken from the theatre-local text on the order, not converted from UTC.
- **Premium:** format isn't in AMC's data, so tickets of $20 or more are counted as premium.

## Posters (TMDB)

The lineup on the movie page shows real posters from TMDB:

1. Each title is cleaned up first. Suffixes like `(HPD26)` and `- Welcome to Horrorwood Series` are dropped.
2. The site searches TMDB with the showing's year, then the year before (dated searches only accept an exact title match), then with no year.
3. Results are cached in the browser's localStorage. A found poster is kept indefinitely; a title with no match is retried after a day.
4. If TMDB can't be reached, the site uses cached posters. Anything else keeps its colored tile.

The token in `assets/config.js` is TMDB's read-only API Read Access Token, so it's fine to publish. If it's ever abused, regenerate it at themoviedb.org › Settings › API and update the file.

TMDB requires the attribution line shown under the lineup and in the footer. Keep it.

## Which year

Each Wrapped covers one calendar year. From July on, that's the current year. From January to June, it's the year before, so the 2026 Wrapped keeps working until mid-2027.

The exporter picks AMC's history filter to match. "Past year" (`1y`) covers the current year so far. A past calendar year is requested by number (`history-range=2026`), the same options AMC's own dropdown offers.

## Privacy

Exports contain full names of A-List group members and confirmation numbers. Never commit one to the repo. The site never uploads anything; the file stays in the visitor's browser.

Not affiliated with or endorsed by AMC Theatres.

## Favicon and link preview

- Tab icon: `assets/favicon.svg`, with `assets/favicon-32.png` as a fallback and `assets/apple-touch-icon.png` (180×180) for iPhone home screens.
- Link preview (iMessage, Slack, Discord and others): `assets/og-image.jpg`, 1200×630, under 100 KB.
- To change either one, replace the file but keep its name. If you rename a file, update the matching `<link>` or `<meta>` tag at the top of `index.html`.
- `og:image` and `og:url` must be absolute URLs. If the site moves, update both.
- Apps cache previews. After you change the image, links you already sent can show the old one for a while. To refresh it, paste the URL with `?v=2` on the end, or use a preview debugger such as https://www.opengraph.xyz.
