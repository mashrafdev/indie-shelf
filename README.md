# Webring Daily

A compact, searchable feed page showing the latest post from each of the 197 blogs in the [IndieWeb webring](https://🕸💍.ws/). Each row links to its original post and the author's site. The page includes text search and heuristic topic filters.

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

GitHub Actions fetches the feeds and deploys the site to GitHub Pages twice a day, at 05:17 and 17:17 UTC. You can also run the workflow manually from the repository's **Actions** tab.

The workflow uses the GitHub Pages artifact deployment flow. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions** if it is not already selected.

## Search and topic tags

Use the search box to filter by post title or blog name. Select a topic chip to filter by tag; the text search and tag filter work together. The topic tags are guessed from post titles and descriptions because feeds do not provide consistent categories, so some classifications may be imperfect.

## Feed and image notes

- The fetch script reads the 197 feed URLs in `data/webring.opml`, writes the latest available post from each feed to `src/data/posts.json`, and sorts the results newest first.
- Some sites block automated requests from datacenter addresses. When a feed cannot be fetched, the script keeps that blog's previous entry when one is available. Those entries can be older than the rest.
- Post descriptions and images come from each blog's feed or page. Images are loaded from their original sites; if an image fails to load, it is removed from the row.
- The bundled `src/data/posts.json` is the initial snapshot. New feed content is fetched by the scheduled GitHub Actions workflow; the workflow deploys the generated site artifact and does not commit fetched content back to the repository.
- No API keys or other secrets are required.

## Project files

- `src/pages/index.astro`: the page, compact row layout, search, and tag filters.
- `src/data/posts.json`: the bundled feed snapshot used for the initial render and cached builds.
- `data/webring.opml`: the feed directory.
- `scripts/fetch-feeds.mjs`: feed retrieval and parsing.
- `.github/workflows/daily.yml`: scheduled GitHub Pages build and deployment.
