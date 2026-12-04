# Webring Daily

A reader-first page backed by a self-hosted [Miniflux](https://miniflux.app/) instance. A compact sticky app bar holds the brand, freshness status, and theme control. A library rail lists every site, and the main column presents the latest story from each blog as a readable list with source avatars, excerpts, and thumbnails. Choosing a blog shows its site link, representative RSS feed URL, and the entries Miniflux has stored. Choosing a post opens the stored article in a right-hand reading sheet on the same page, with a link to the original.

Feeds are grouped by site hostname, so Atom/RSS/JSON variants and comment feeds for the same site appear as one blog instead of several duplicate rows. The page's interface is in English. Blog names, post titles, descriptions, and other feed content are shown as their authors publish them, so they may be in other languages.

## Run locally

Requirements: Node.js 22.23.5 or later. Astro 7 requires Node.js 22.23.4 or later.

Create a `.env` file in the project root with your Miniflux credentials. The token is created under **Settings → API Keys** in Miniflux.

```sh
MINIFLUX_SERVER=https://rss.example.com
MINIFLUX_TOKEN=your-miniflux-api-token
```

`.env.example` shows the same keys. `.env` is gitignored and is only read by the build script; it is never bundled into the site.

```sh
npm ci
npm run fetch
npm run dev
```

Run `npm run fetch` to refresh `src/data/posts.json` and the article files under `public/articles/` from Miniflux, then `npm run dev` starts Astro. To build the static site and fetch fresh entries:

```sh
npm run build
npm run preview
```

To build from the bundled snapshot without contacting Miniflux:

```sh
npm run build:cached
```

`src/data/posts.json` is the only part of the fetched content that is committed. `public/articles/` is generated and gitignored, so a `build:cached` run without a prior fetch still builds the page but cannot open stored article bodies; the reader then offers the summary and a link to the original post.

The generated static site is written to `dist/`. To build and deploy it to Cloudflare from your machine, run `npx wrangler login` once, then:

```sh
npm run deploy
```

To preview the built site with Cloudflare's asset serving and `_headers` locally, run `npm run build:cached && npx wrangler dev`.

## Tests

The end-to-end smoke suite lives in `tests/e2e/` and uses Playwright. It builds the cached site, starts `astro preview`, and exercises the rendered page in Chromium.

```sh
npm run test:e2e
```

Useful variants:

```sh
npm run test:e2e:headed   # watch the browser
npm run test:e2e:ui       # Playwright test runner UI
npm run test:e2e:report   # open the last HTML report
```

The config uses a system Chromium when one is available at `/usr/bin/chromium`, `/usr/bin/chromium-browser`, or `/usr/bin/google-chrome`. On another machine, run `npx playwright install chromium` once first. Set `E2E_PORT` to change the preview port (default `4399`).

## Automatic updates and hosting

The site is hosted on Cloudflare Workers as static assets. `wrangler.jsonc` points Wrangler at `dist/`; no Astro adapter is needed because every page is prerendered at build time. GitHub Actions builds the site and runs `wrangler deploy` twice a day, at 05:17 and 17:17 UTC, and on every push to `main`. You can run the workflow manually from the repository's **Actions** tab.

Before the first deploy, add these repository secrets under **Settings → Secrets and variables → Actions**:

- `MINIFLUX_SERVER`: the base URL of your Miniflux instance, such as `https://rss.example.com`. A bare hostname also works.
- `MINIFLUX_TOKEN`: an API key from **Settings → API Keys** in Miniflux.
- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token created from the **Edit Cloudflare Workers** template, scoped to the account that owns the Worker.
- `CLOUDFLARE_ACCOUNT_ID`: the account ID from the Cloudflare dashboard.

On a brand-new Cloudflare account, register a `workers.dev` subdomain once in the dashboard before the first deploy.

The production URL is hardcoded as `https://webring-daily.mashrafdev.workers.dev/` in `astro.config.mjs` and is used for canonical and Open Graph URLs. If you attach a custom domain later, update that value and redeploy.

## Visual design and theme

The page is arranged as a reading room: a slim sticky app bar, a library rail for blogs, a typographic reading list, and a reading sheet for full articles. The app bar stays under a single compact row, while the library rail is sticky on wide screens and becomes a drawer on smaller ones. The article sheet uses a roughly 66-character measure, generous line height, and a restrained footer so the reading surface stays the focus.

The page uses IBM Plex Mono, served locally under the SIL Open Font License 1.1 through Astro's Fonts API (source files in `src/assets/fonts/`). It follows the operating system's light/dark preference by default. The theme button lets you override that choice, saves the override in local storage, and returns to the system preference when you toggle back. The saved theme is applied before styles are painted to avoid a flash of the wrong theme. On narrow screens the theme button collapses to its icon while keeping its accessible name.

## Search and browsing

Use the search field above the reading list to find latest posts by title or blog name. Matches are highlighted, and filtered-out posts stay reachable through the browser's own Find in page feature.

The library filter searches blog names and site hosts without changing the selected blog. On small screens, the **Blogs** button opens the library drawer, and the drawer closes with its close button, a tap outside it, or <kbd>Esc</kbd>. The drawer is a navigation panel, not a page, so it does not push a history entry; the browser Back button keeps doing normal navigation instead of being repurposed to close it. Choosing a blog opens its full feed, updates the URL to `?blog=<id>`, and moves focus to the blog heading. The **All latest posts** button returns to the main list.

Full feed items are loaded on demand from `/feeds/<id>.json`, so the initial page only contains the latest posts and the blog directory.

Choosing a post title opens the reading sheet, which slides in from the right on wide screens and fills the viewport on phones. It shows the article HTML stored by Miniflux. The sheet is a native modal dialog, so it can be closed with its close button, <kbd>Esc</kbd>, a click outside it, or the phone's Back gesture where the browser supports close requests (it then closes the sheet and leaves the blog view underneath in place). It never adds a history entry of its own. Modifier-clicks, middle-clicks, and opening the link in a new tab still go straight to the original post, and the sheet has a visible **Open original article** button. Keyboard focus moves into the sheet and returns to the post title when it closes.

## Feed and image notes

- The fetch script calls Miniflux's `GET /v1/feeds` endpoint, then `GET /v1/feeds/<id>/entries` for each subscription. It writes one blog per site to `src/data/posts.json` and sorts the latest-post list newest first.
- Feeds that share a site hostname are merged. Alternate RSS/Atom/JSON feeds and comment feeds do not create duplicate blogs, and entries that appear in more than one feed are deduplicated by URL.
- Each feed request asks for up to 100 entries, and each blog keeps up to 200 merged items. Miniflux only returns the entries it has already stored, so older posts may be absent if your instance pruned them.
- Sites with no stored entries are left out of the page. Feeds that fail are logged, and the remaining feeds still produce a page; the build only stops if Miniflux returns no entries at all.
- Post descriptions and images come from the HTML content and enclosures stored by Miniflux. Images are loaded from their original sites; if an image fails to load, it is removed from the row.
- Article bodies are sanitized at build time and written to `public/articles/<blog-id>.json`, keyed by the post's canonical URL. The reader fetches only the selected blog's file, caches it in memory for the rest of the visit, and sanitizes the HTML again before inserting it. Miniflux sometimes stores only an excerpt or no body at all; in that case the reader shows the summary plus the original link.
- Sidebar icons come from Miniflux's cached feed icons. The fetch script writes usable icons to `public/icons/` and records their paths in the snapshot. `public/icons/` is generated and gitignored, so a cached build without a fetch shows the built-in letter fallback instead.
- A blog without a usable Miniflux icon also shows a letter badge made from its name, so every sidebar row keeps the same alignment.
- Sidebar blogs are sorted by their newest post. A blog with posts from the UTC build day shows a small numeric badge, and the sidebar legend explains that the number counts posts published today (UTC).
- The bundled `src/data/posts.json` is the initial snapshot and the source for `npm run build:cached`. Each workflow run fetches fresh content, deploys the generated output, and does not commit fetched content back to the repository.
- The fetch script runs during `npm run build` on the GitHub Actions runner, before Wrangler uploads `dist/`. Cloudflare only serves the resulting static files, so the script needs no Cloudflare bindings or runtime changes.
- Deployment needs the four secrets above. The Miniflux token is used only by the build script and is not exposed to the browser.

## Project files

- `src/pages/index.astro`: the app bar, library rail, reading list, blog feed view, reading sheet, search, and theme toggle.
- `src/pages/feeds/[id].json.js`: prerendered per-blog feed item endpoints used by the detail view.
- `src/lib/blogs.js`: normalizes the blog directory and creates stable per-blog IDs.
- `src/assets/fonts/`: the locally served IBM Plex Mono font files, registered in `astro.config.mjs` with Astro's Fonts API.
- `src/data/posts.json`: the bundled feed snapshot used for the initial render and cached builds.
- `public/icons/`: generated sidebar icons (gitignored; created by `npm run fetch`).
- `public/articles/`: generated, gitignored per-blog article HTML used by the reader (created by `npm run fetch`).
- `scripts/fetch-feeds.mjs`: Miniflux API client, site grouping, icon writing, article sanitizing, and entry normalization.
- `wrangler.jsonc`: Cloudflare Worker name, compatibility date, and static asset directory.
- `public/_headers`: Cloudflare cache policy for fingerprinted assets, copied into `dist/`.
- `.github/workflows/daily.yml`: scheduled and push-triggered build and Cloudflare deployment.
- `.env.example`: the environment variables the build script expects.
