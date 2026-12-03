# Webring Daily

A compact, searchable feed page for the 197 blogs in the [IndieWeb webring](https://🕸💍.ws/). The default view shows the latest post from each blog. A sidebar lists every blog; choosing one shows its site link, RSS feed URL, and every item in that feed. Each row links to its original post and the author's site.

The page's interface is in English. Blog names, post titles, descriptions, and other feed content are shown as their authors publish them, so they may be in other languages.

## Run locally

Requirements: Node.js 22.23.5 or later. Astro 7 requires Node.js 22.23.4 or later.

```sh
npm ci
npm run fetch
npm run dev
```

Run `npm run fetch` to refresh the bundled snapshot, then `npm run dev` starts Astro. To build the static site and fetch fresh feeds:

```sh
npm run build
npm run preview
```

To build from the bundled feed snapshot without fetching feeds:

```sh
npm run build:cached
```

The generated static site is written to `dist/`. To build and deploy it to Cloudflare from your machine, run `npx wrangler login` once, then:

```sh
npm run deploy
```

To preview the built site with Cloudflare's asset serving and `_headers` locally, run `npm run build:cached && npx wrangler dev`.

## Automatic updates and hosting

The site is hosted on Cloudflare Workers as static assets. `wrangler.jsonc` points Wrangler at `dist/`; no Astro adapter is needed because every page is prerendered at build time. GitHub Actions builds the site and runs `wrangler deploy` twice a day, at 05:17 and 17:17 UTC, and on every push to `main`. You can run the workflow manually from the repository's **Actions** tab.

Before the first deploy, add these repository secrets under **Settings → Secrets and variables → Actions**:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token created from the **Edit Cloudflare Workers** template, scoped to the account that owns the Worker.
- `CLOUDFLARE_ACCOUNT_ID`: the account ID from the Cloudflare dashboard.

On a brand-new Cloudflare account, register a `workers.dev` subdomain once in the dashboard before the first deploy.

The production URL is hardcoded as `https://webring-daily.mashrafdev.workers.dev/` in `astro.config.mjs` and is used for canonical and Open Graph URLs. If you attach a custom domain later, update that value and redeploy.

## Visual design and theme

The page uses IBM Plex Mono, served locally under the SIL Open Font License 1.1 through Astro's Fonts API (source files in `src/assets/fonts/`). It follows the operating system's light/dark preference by default. The theme button lets you override that choice, saves the override in local storage, and returns to the system preference when you toggle back. The saved theme is applied before styles are painted to avoid a flash of the wrong theme.

## Search and browsing

Use the main search box to find latest posts by title or blog name. Matches are highlighted, and filtered-out posts stay reachable through the browser's own Find in page feature.

The sidebar filter searches blog names and site hosts without changing the selected blog. On small screens, the **Blogs** button opens the sidebar and <kbd>Esc</kbd> closes it. Choosing a blog opens its full feed, updates the URL to `?blog=<id>`, and moves focus to the blog heading. The **All latest posts** button returns to the main list.

Full feed items are loaded on demand from `/feeds/<id>.json`, so the initial page only contains the latest posts and the blog directory.

## Feed and image notes

- The fetch script reads the 197 feed URLs in `data/webring.opml`, writes the latest post and full item list for each feed to `src/data/posts.json`, and sorts the latest-post list newest first.
- Feed requests use `ETag`/`Last-Modified` validators from `data/feed-cache.json`, so unchanged feeds return `304` and are not downloaded or parsed again. GitHub Actions restores this cache between runs; the cache is not committed.
- Some sites block automated requests from datacenter addresses. When a feed cannot be fetched after a retry, the script keeps that blog's previous entry from the cache or the bundled snapshot. Those entries can be older than the rest.
- Post descriptions and images come from each blog's feed or page. An article page is only fetched when a new post has no feed image. Images are loaded from their original sites; if an image fails to load, it is removed from the row.
- The bundled `src/data/posts.json` is the initial snapshot and fallback. New feed content is fetched by each workflow run; the workflow deploys the generated output and does not commit fetched content back to the repository.
- The fetch script runs during `npm run build` on the GitHub Actions runner, before Wrangler uploads `dist/`. Cloudflare only serves the resulting static files, so the script needs no Cloudflare bindings or runtime changes.
- Deployment needs the two Cloudflare secrets above; the feed fetch itself needs no API keys.

## Project files

- `src/pages/index.astro`: the page, sidebar, compact row layout, search, feed detail view, and theme toggle.
- `src/pages/feeds/[id].json.js`: prerendered per-blog feed item endpoints used by the detail view.
- `src/lib/blogs.js`: normalizes the blog directory and creates stable per-blog IDs.
- `src/assets/fonts/`: the locally served IBM Plex Mono font files, registered in `astro.config.mjs` with Astro's Fonts API.
- `src/data/posts.json`: the bundled feed snapshot used for the initial render and cached builds.
- `data/webring.opml`: the feed directory.
- `data/feed-cache.json`: generated HTTP/parse cache for the fetch script (gitignored).
- `scripts/fetch-feeds.mjs`: feed retrieval and parsing.
- `wrangler.jsonc`: Cloudflare Worker name, compatibility date, and static asset directory.
- `public/_headers`: Cloudflare cache policy for fingerprinted assets, copied into `dist/`.
- `.github/workflows/daily.yml`: scheduled and push-triggered build and Cloudflare deployment.
