# Webring Daily

A compact, searchable feed page showing the latest post from each of the 197 blogs in the [IndieWeb webring](https://🕸💍.ws/). Each row links to its original post and the author's site. The page includes text search by post title and blog name.

The page's interface is in English. Blog names, post titles, descriptions, and other feed content are shown as their authors publish them, so they may be in other languages.

## Run locally

Requirements: Node.js 22.23.5 or later. Astro 7 requires Node.js 22.23.4 or later.

```sh
npm ci
npm run dev
```

The dev command fetches the feeds before starting Astro. To build the static site and fetch fresh feeds:

```sh
npm run build
npm run preview
```

To build from the bundled feed snapshot without fetching feeds:

```sh
npm run build:cached
```

The generated static site is written to `dist/`.

## Automatic updates and hosting

The site is hosted on Netlify. `netlify.toml` sets the build command (`npm run build`), publish directory (`dist/`), and Node.js version. Connect this repository in Netlify and keep the settings from `netlify.toml`; pushes to `main` deploy automatically.

For the twice-daily feed refresh, create a **Build hook** in Netlify under **Site configuration → Build & deploy → Build hooks**, then save its URL as the `NETLIFY_BUILD_HOOK` secret in the GitHub repository under **Settings → Secrets and variables → Actions**. `.github/workflows/daily.yml` calls that hook at 05:17 and 17:17 UTC, and Netlify rebuilds the site with fresh feeds. You can also trigger a refresh from the workflow's **Run workflow** button or start a deploy manually in Netlify.

If you add a custom domain, update `site` in `astro.config.mjs` so canonical and Open Graph URLs match.

## Visual design and theme

The page uses IBM Plex Mono, served locally under the SIL Open Font License 1.1 through Astro's Fonts API (source files in `src/assets/fonts/`). It follows the operating system's light/dark preference by default. The theme button lets you override that choice, saves the override in local storage, and returns to the system preference when you toggle back. The saved theme is applied before styles are painted to avoid a flash of the wrong theme.

## Search

Use the search box to find posts by title or blog name. Matches are highlighted, and filtered-out posts stay reachable through the browser's own Find in page feature.

## Feed and image notes

- The fetch script reads the 197 feed URLs in `data/webring.opml`, writes the latest available post from each feed to `src/data/posts.json`, and sorts the results newest first.
- Some sites block automated requests from datacenter addresses. When a feed cannot be fetched, the script keeps that blog's previous entry when one is available. Those entries can be older than the rest.
- Post descriptions and images come from each blog's feed or page. Images are loaded from their original sites; if an image fails to load, it is removed from the row.
- The bundled `src/data/posts.json` is the initial snapshot. New feed content is fetched during each Netlify build, which the scheduled GitHub Actions workflow triggers; the workflow does not commit fetched content back to the repository.
- No API keys or other secrets are required.

## Project files

- `src/pages/index.astro`: the page, compact row layout, search, and theme toggle.
- `src/assets/fonts/`: the locally served IBM Plex Mono font files, registered in `astro.config.mjs` with Astro's Fonts API.
- `src/data/posts.json`: the bundled feed snapshot used for the initial render and cached builds.
- `data/webring.opml`: the feed directory.
- `scripts/fetch-feeds.mjs`: feed retrieval and parsing.
- `netlify.toml`: Netlify build, publish, Node.js, and asset-cache settings.
- `.github/workflows/daily.yml`: scheduled Netlify build-hook trigger.
