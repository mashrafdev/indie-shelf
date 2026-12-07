# Indie Shelf

A static reading room for independent blogs, backed by a self-hosted [Miniflux](https://miniflux.app/) instance. Any site with a feed can be collected — a webring, a blogroll, or a hand-picked list — and each collection lives under `/a/<account>/`. Feeds are grouped by site, the latest story from each blog is listed on the home page, and every blog has its own page. `/` redirects to the default collection. The interface is available in English and Arabic under each collection.

> **Disclaimer:** This project is built entirely by LLMs (AI coding agents). No human wrote the code.

## Quick start

### 1. Toolchain

The pinned toolchain is Node.js 26.14.0 and pnpm 12.26.0 (see `mise.toml`; `engines` in `package.json` declares the same minimums).

**With mise (recommended).** Install [mise](https://mise.jdx.dev/) first:

- macOS: `brew install mise`, or `curl https://mise.run | sh`
- Linux: `curl https://mise.run | sh`
- Windows: `winget install jdx.mise`, or `scoop install mise`

Then activate it in your shell — run `mise activate bash` (or `zsh`/`fish`) and add the printed line to your shell profile, or put the mise shims directory on your `PATH` — and install the pinned tools from the repository root:

```sh
mise install
pnpm install --frozen-lockfile
```

**Without mise.** Install Node.js 26.14.0 (or newer) from [nodejs.org](https://nodejs.org/), then enable pnpm 12.26.0 through Corepack:

```sh
corepack enable
corepack prepare pnpm@12.26.0 --activate
pnpm install --frozen-lockfile
```

A standalone pnpm 12.26.0 install works too; `pnpm --version` should print `12.26.0`.

### 2. Miniflux credentials

Indie Shelf only reads Miniflux at build time; it never creates feeds. The feeds must already exist in Miniflux, so add your blogs there first. An account with no feeds, or with feeds that return no entries, fails the fetch: a failed default account stops the build, while a failed secondary account is logged and omitted from the site.

Create an API key for each Miniflux account you want to publish: in Miniflux, open **Settings → API Keys**, create a key, and copy it. Tokens are per-account — one key per Miniflux account — and are build-time secrets: keep them in `.env` or CI secrets, and never commit them.

Copy `.env.example` to `.env` and set your server plus the accounts JSON array:

```sh
MINIFLUX_SERVER=https://rss.example.com
MINIFLUX_ACCOUNTS='[{"id":"personal","name":"Personal","token":"your-token"}]'
```

Each entry needs an `id` and that account's `token`; `name` is optional and defaults to the id. IDs become `/a/<id>/` and must be unique lowercase slugs: 1–32 characters matching `^[a-z0-9]+(?:-[a-z0-9]+)*$` (lowercase letters and digits joined by single hyphens — no underscores, no leading/trailing/double hyphens; duplicate ids are rejected). The first entry is always the default account that owns `/` — reorder the array to change it. There is no env-level `defaultId` setting; `defaultId` is recorded only in the generated snapshot.

For a single account, `MINIFLUX_TOKEN` still works as the fallback: its account id is `default`, served at `/a/default/`, with optional `MINIFLUX_ACCOUNT_NAME` for its display name (it defaults to "Indie Shelf"):

```sh
MINIFLUX_TOKEN=your-miniflux-api-token
```

### 3. Run

```sh
pnpm run fetch
pnpm run dev
```

`src/data/accounts.json` is generated and gitignored, so no feed content is committed. Without a
Miniflux `.env`, `pnpm run seed` writes a small demo snapshot so the site and test suite still run.

## Scripts

| Command                 | What it does                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm run fetch`        | Refresh the generated `src/data/accounts.json` and articles/icons from Miniflux.                 |
| `pnpm run seed`         | Write a small offline demo snapshot to `src/data/accounts.json` (no network).                    |
| `pnpm run dev`          | Start the Astro dev server.                                                                      |
| `pnpm run build`        | Fetch fresh content, then build the static site to `dist/`.                                      |
| `pnpm run build:cached` | Build the local snapshot without contacting Miniflux; seeds the demo only if no snapshot exists. |
| `pnpm run preview`      | Serve the built site locally.                                                                    |
| `pnpm run deploy`       | Build and deploy to Cloudflare with Wrangler.                                                    |
| `pnpm run test:unit`    | Run the `node:test` unit suite for the pure helpers.                                             |
| `pnpm run test:e2e`     | Run the Playwright end-to-end suite.                                                             |
| `pnpm run typecheck`    | Run `astro check`; must report zero errors.                                                      |
| `pnpm run format`       | Format the repository with Prettier.                                                             |
| `pnpm run lint`         | Lint the repository with ESLint.                                                                 |

Useful test variants: `pnpm run test:e2e:parity`, `pnpm run test:e2e:red`, `pnpm run test:e2e:headed`, `pnpm run test:e2e:ui`, and `pnpm run test:e2e:report`. Use `pnpm run format:check` and `pnpm run lint:fix` to verify formatting or apply safe lint fixes.

> **Tests reseed the demo fixture.** Every test command (`pnpm run test:unit`, `pnpm run test:e2e`, and variants) runs `pnpm run seed` first, overwriting `src/data/accounts.json` with the demo snapshot; seeding prints a warning when it replaces fetched content. Run `pnpm run fetch` afterwards to restore live content. `pnpm run dev` and `pnpm run build:cached` only seed when no snapshot exists, so they leave fetched data alone.

## Accounts

- Account IDs are lowercase slugs (`personal`, `work`, `side-notes`) and are stable in URLs.
- The first entry in `MINIFLUX_ACCOUNTS` (or the single `MINIFLUX_TOKEN` fallback account) is the default; the snapshot records its `defaultId`.
- `/` and `/ar/` redirect to the default account. Old `/blog/<id>/` links redirect to that account's blog page.
- A failed secondary account is logged and omitted; a failed default account stops the build.
- Tokens are build-time only. The site is static and read-only: no runtime Miniflux calls and no unread, star, or edit state.

## Deployment

The site is deployed to Cloudflare Workers as static assets. GitHub Actions (`.github/workflows/deploy.yml`) lints, checks formatting, type-checks, builds, and deploys on every push to `main`, every six hours, and on manual dispatch.

To deploy your own fork:

1. **Cloudflare credentials.** In the Cloudflare dashboard, open **My Profile → API Tokens → Create Token** and create a token with the **Workers Scripts: Edit** permission for your account. Note your **Account ID** (shown in the dashboard, or run `pnpm exec wrangler whoami` after `pnpm exec wrangler login`). For local deploys, `pnpm exec wrangler login` works instead of a token.
2. **Site origin.** Set your production origin in three places: `site` in `astro.config.ts`, `PRODUCTION_ORIGIN` in `tests/e2e/accounts.spec.ts`, and the canonical URL expectation in `tests/e2e/render.spec.ts`. Update all three together, and rename the Worker in `wrangler.jsonc` if you want a different `workers.dev` subdomain.
3. **Repository secrets.** Under **Settings → Secrets and variables → Actions**, add:
   - `MINIFLUX_SERVER` — your Miniflux instance URL.
   - `MINIFLUX_ACCOUNTS` — the accounts JSON array (preferred), or `MINIFLUX_TOKEN` for a single account, with optional `MINIFLUX_ACCOUNT_NAME`.
   - `CLOUDFLARE_API_TOKEN` — the token from step 1.
   - `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID.
4. **Enable Actions on the fork.** GitHub disables scheduled workflows in forks until you enable them: open the **Actions** tab and enable workflows, or the six-hour rebuild will never run.
5. **Rebuild manually anytime.** Use **Actions → Deploy → Run workflow** to trigger a rebuild and deploy on demand (for example after adding feeds in Miniflux).

See `AGENTS.md` for the full deployment and architecture notes.

## Documentation

- `AGENTS.md` is the source of truth for architecture, behavior, conventions, and verification.
- Long migrations and features use a maintainer-local `phased-work` agent skill (not part of this repository — a fresh clone does not contain it). It scaffolds the gitignored `PRD.md` and `audit/` workspace and removes them at retirement; `tests/README.md` summarizes the PRD/`@red` lifecycle so contributors can follow it without the skill.
- `tests/README.md` describes the unit and end-to-end suites.

## License

Released under the [MIT License](LICENSE).
