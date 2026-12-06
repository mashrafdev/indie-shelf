# Indie Shelf

A static reading room for independent blogs, backed by a self-hosted [Miniflux](https://miniflux.app/) instance. Any site with a feed can be collected — a webring, a blogroll, or a hand-picked list — and each collection lives under `/a/<account>/`. Feeds are grouped by site, the latest story from each blog is listed on the home page, and every blog has its own page. `/` redirects to the default collection. The interface is available in English and Arabic under each collection.

## Quick start

Requires Node.js 22.23.4 or later. Create `.env` from `.env.example` with your Miniflux server and either one token or an accounts JSON array:

```sh
MINIFLUX_SERVER=https://rss.example.com
MINIFLUX_ACCOUNTS='[{"id":"personal","name":"Personal","token":"your-token"}]'
```

A single `MINIFLUX_TOKEN` still works as the fallback for one default account:

```sh
MINIFLUX_TOKEN=your-miniflux-api-token
```

```sh
npm ci
npm run fetch
npm run dev
```

`src/data/accounts.json` is generated and gitignored, so no feed content is committed. Without a
Miniflux `.env`, `npm run seed` writes a small demo snapshot so the site and test suite still run.

## Scripts

| Command                | What it does                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `npm run fetch`        | Refresh the generated `src/data/accounts.json` and articles/icons from Miniflux.                 |
| `npm run seed`         | Write a small offline demo snapshot to `src/data/accounts.json` (no network).                    |
| `npm run dev`          | Start the Astro dev server.                                                                      |
| `npm run build`        | Fetch fresh content, then build the static site to `dist/`.                                      |
| `npm run build:cached` | Build the local snapshot without contacting Miniflux; seeds the demo only if no snapshot exists. |
| `npm run preview`      | Serve the built site locally.                                                                    |
| `npm run deploy`       | Build and deploy to Cloudflare with Wrangler.                                                    |
| `npm run test:unit`    | Run the `node:test` unit suite for the pure helpers.                                             |
| `npm run test:e2e`     | Run the Playwright end-to-end suite.                                                             |
| `npm run typecheck`    | Run `astro check`; must report zero errors.                                                      |
| `npm run format`       | Format the repository with Prettier.                                                             |
| `npm run lint`         | Lint the repository with ESLint.                                                                 |

Useful test variants: `npm run test:e2e:parity`, `npm run test:e2e:red`, `npm run test:e2e:headed`, `npm run test:e2e:ui`, and `npm run test:e2e:report`. Use `npm run format:check` and `npm run lint:fix` to verify formatting or apply safe lint fixes.

## Accounts

- Account IDs are lowercase slugs (`personal`, `work`, `side-notes`) and are stable in URLs.
- The first configured account, or the entry matching `MINIFLUX_ACCOUNTS`' order, is the default; the snapshot records its `defaultId`.
- `/` and `/ar/` redirect to the default account. Old `/blog/<id>/` links redirect to that account's blog page.
- A failed secondary account is logged and omitted; a failed default account stops the build.
- Tokens are build-time only. The site is static and read-only: no runtime Miniflux calls and no unread, star, or edit state.

## Deployment

The site is deployed to Cloudflare Workers as static assets. GitHub Actions builds and deploys every six hours and on every push to `main`. Configure `MINIFLUX_SERVER`, `MINIFLUX_ACCOUNTS` (or the single-account `MINIFLUX_TOKEN` fallback), `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID` as repository secrets. See `AGENTS.md` for the full deployment and architecture notes.

## Documentation

- `AGENTS.md` is the source of truth for architecture, behavior, conventions, and verification.
- `.opencode/skills/phased-work/` is the local workflow for long migrations and features; it scaffolds the gitignored `PRD.md` and `audit/` and removes them at retirement.
- `tests/README.md` describes the unit and end-to-end suites.
