# Webring Daily

A static reading room for personal blogs, backed by a self-hosted [Miniflux](https://miniflux.app/) instance. Feeds are grouped by site, the latest story from each blog is listed on the home page, every blog has its own page at `/blog/<id>/`, and stored articles open in a same-page reader. The interface is available in English at `/` and Arabic at `/ar/`.

## Quick start

Requires Node.js 22.23.4 or later. Create `.env` from `.env.example` with your Miniflux server and API token:

```sh
MINIFLUX_SERVER=https://rss.example.com
MINIFLUX_TOKEN=your-miniflux-api-token
```

```sh
npm ci
npm run fetch
npm run dev
```

## Scripts

| Command | What it does |
|---|---|
| `npm run fetch` | Refresh `src/data/posts.json` and generated articles/icons from Miniflux. |
| `npm run dev` | Start the Astro dev server. |
| `npm run build` | Fetch fresh content, then build the static site to `dist/`. |
| `npm run build:cached` | Build from the committed snapshot without contacting Miniflux. |
| `npm run preview` | Serve the built site locally. |
| `npm run deploy` | Build and deploy to Cloudflare with Wrangler. |
| `npm run test:unit` | Run the `node:test` unit suite for the pure helpers. |
| `npm run test:e2e` | Run the Playwright end-to-end suite. |
| `npm run typecheck` | Run `astro check` and `svelte-check`; must report zero errors. |

Useful test variants: `npm run test:e2e:parity`, `npm run test:e2e:red`, `npm run test:e2e:headed`, `npm run test:e2e:ui`, and `npm run test:e2e:report`.

## Deployment

The site is deployed to Cloudflare Workers as static assets. GitHub Actions builds and deploys twice a day and on every push to `main`. Configure `MINIFLUX_SERVER`, `MINIFLUX_TOKEN`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID` as repository secrets. See `AGENTS.md` for the full deployment and architecture notes.

## Documentation

- `AGENTS.md` is the source of truth for architecture, behavior, conventions, and verification.
- `.opencode/skills/phased-work/` is the local workflow for long migrations and features; it scaffolds the gitignored `PRD.md` and `audit/` and removes them at retirement.
- `tests/README.md` describes the unit and end-to-end suites.
