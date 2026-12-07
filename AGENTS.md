# AGENTS.md

Source of truth for agents. `README.md` is the short human quick start; durable technical detail
lives here.

## What this is

A fully static Astro 7 site (`output: 'static'`, no adapter) that reads a self-hosted Miniflux
instance **at build time** and publishes independent blogs as a reading room, deployed to Cloudflare
Workers as static assets.

- Collections are Miniflux accounts. Each lives at `/a/<account>/` (English) and `/ar/a/<account>/`
  (Arabic); `/` and `/ar/` redirect to the default account.
- No runtime Miniflux calls, no runtime dependencies, no hand-written router, no state library.
  Tokens are build-time only and the site is read-only.
- All HTML is server-rendered per page; browser modules only add interaction. The one exception is
  the blog directory: pages ship only the sidebar shell and fetch one shared directory fragment per
  account + locale (`/a/<account>/directory/`, `/ar/a/<account>/directory/`), because embedding the
  full directory in every page dominated HTML weight (#66). The directory page
  (`/a/<account>/blogs/`) server-renders the full list for no-JS readers.

## Setup

Toolchain is pinned in `mise.toml` (Node `26.14.0`, pnpm `12.26.0`); `engines` in `package.json`
declares the same minimums and `pnpm-workspace.yaml` sets `engineStrict: true`, so installs fail
on a mismatch.
Use pnpm only. TypeScript stays on 6.0.x: typescript-eslint 8.74 supports `<6.1.0` and crashes
under 7.0 (`ERR_INTERNAL_ASSERTION`); do not accept a TypeScript 7 bump until typescript-eslint
supports it.

```sh
mise install
pnpm install --frozen-lockfile
cp .env.example .env      # then set MINIFLUX_SERVER + MINIFLUX_ACCOUNTS (or MINIFLUX_TOKEN)
pnpm run fetch            # or: pnpm run seed (offline demo fixture)
pnpm run dev
```

## Commands

```sh
pnpm run fetch            # rewrite src/data/accounts.json + public/articles + icons from Miniflux
pnpm run seed             # deterministic offline demo snapshot (personal/work)
pnpm run dev              # Astro dev server (seeds only if the snapshot is missing)
pnpm run build            # fetch, then static build to dist/
pnpm run build:cached     # build the local snapshot (seeds only if missing)
pnpm run preview          # serve dist/
pnpm run deploy           # build + wrangler deploy
pnpm run test:unit        # node:test on src/lib helpers
pnpm run test:e2e         # full Playwright suite (builds cached site + preview on :4399)
pnpm run test:e2e:red     # only cases tagged @red
pnpm run test:e2e:parity  # every case not tagged @red
pnpm run typecheck        # astro check; must be zero errors
pnpm run lint             # eslint .
pnpm run format           # prettier --write .
pnpm run format:check     # prettier --check .
```

- Never write `pnpm fetch` / `pnpm seed`: bare `pnpm fetch` is a built-in pnpm command. Use
  `pnpm run fetch`.
- Focused run: `pnpm exec playwright test tests/e2e/reader.spec.ts -g "opens reader"`. Direct
  `node --test --test-name-pattern=... tests/unit/i18n.test.ts` works, but run `pnpm run seed` first
  because the `pnpm run test:*` wrappers seed automatically.
- Local verification order: `lint` → `format:check` → `typecheck` → `test:unit` →
  `test:e2e`/`build`. CI runs `lint` → `format:check` → `typecheck` in its `verify` job and skips
  both test suites to stay fast; the `deploy` job needs `verify` and never runs on pull requests.
  Run the suites locally before pushing.

## Generated data (most common trap)

- `src/data/accounts.json` is generated and gitignored. `pnpm run fetch` overwrites it with live
  data; `pnpm run seed` overwrites it with the demo fixture.
- `astro.config.ts` reads it **synchronously** to resolve the default account, so it must exist
  before any build/dev/typecheck. `predev`, `prebuild:cached`, and `pretypecheck` seed it only when
  missing.
- Every test entry point runs `pnpm run seed` first, so expectations target the demo fixture
  (`personal`: 39 demo blogs + 1 shared; `work`: 2 blogs, 1 shared with `personal`), not your
  fetched data. Re-run `pnpm run fetch` afterwards to restore live content.
- `public/articles/` and `public/icons/` are generated and gitignored; a cached build without a
  fetch has no stored article bodies or real icons (the reader falls back to summary + link).
- The snapshot shape and the "Miniflux read once at build" model are deliberate; do not change them
  for routine work.

## Where things live

- `src/pages/a/[account]/…` and `src/pages/ar/a/[account]/…` are thin locale wrappers over the
  shared `HomePage.astro` / `BlogPage.astro` / `DirectoryPage.astro`. The `directory.astro`
  partial pages emit the shared `BlogList.astro` fragment the sidebar shell fetches.
  `src/pages/blog/[id].astro` and `src/pages/ar/blog/[id].astro` are generated legacy redirect
  pages.
- `src/lib/` holds pure logic shared by build and browser code: URL/account contracts
  (`accounts.ts`), snapshot guards (`boundaries.ts`), blog/post page models (`blogs.ts`,
  `posts.ts`, `blog-pages.ts`, `page.ts`), i18n (`i18n.ts`, `locales/`), search and highlighting
  (`search.ts`, `highlight.ts`), dates, redirects, and URL helpers (`dates.ts`, `redirects.ts`,
  `urls.ts`). Modules imported by `src/scripts/` (`accounts.ts`, `boundaries.ts`, `i18n.ts`,
  `search.ts`, `highlight.ts`, `urls.ts`) ship in the browser bundle; the rest run only at build
  time.
- `src/scripts/main.ts` is the single browser entry; it re-arms `theme`, `account`, `sidebar`,
  `latest`, `reader` after every `ClientRouter` page load.
- `src/styles/global.css` is the only stylesheet entry; it imports the area CSS files in fixed
  cascade order. There are no page/component `<style>` blocks.
- `scripts/fetch-feeds.ts` → `scripts/fetch-accounts.ts` own the Miniflux fetch and output writing;
  `scripts/seed-accounts.ts` writes the demo fixture.
- `tests/README.md` documents suite coverage; keep it in sync.

## Conventions that differ from defaults

- TypeScript everywhere, strict, `verbatimModuleSyntax`, `erasableSyntaxOnly` (no enums,
  namespaces, parameter properties). Relative imports include the `.ts` extension; no path aliases
  or barrel files. `node` strips types directly, so don't add `tsx`/`ts-node`.
- Build every account URL with `accountPath()` / `accountBlogPath()` then `localizePath()`. Never
  concatenate `/a/` or `/ar/` by hand. Route `path` props stay locale-neutral and account-prefixed.
- UI copy must go through `t()` / `tn()`. `src/lib/locales/en.ts` defines `MessageKey`; `ar.ts`
  uses `satisfies Record<MessageKey, string>`, so adding an English key without Arabic fails
  `typecheck`. Put `dir="auto"` on user content.
- CSS uses logical properties; add `:root[dir='rtl']` rules only for mirrored icons/transforms.
  Move CSS verbatim when relocating; do not restyle while moving.
- Use `PostRow.astro` for every post row (`variant="latest"` includes the source line,
  `variant="blog"` does not).
- Keep selection derived from the URL (`aria-current`), not mirrored in client state. The shared
  directory fragment cannot bake in a per-page selection, so `sidebar.ts` sets `aria-current` from
  `location.pathname` after inserting the fragment (and after every swap); the directory page's
  full list needs no selection. The parsed fragment node is cached in module state and re-appended
  after `ClientRouter` swaps — never refetch or re-parse it per navigation, and keep the filter
  reset-on-navigation behavior when touching that code.
- DOM IDs/classes are a contract between `.astro` markup and `src/scripts/*`. Renaming one requires
  updating the owning module and E2E tests together.
- `main.ts` initializes each body once via a `WeakSet`; document-level listeners are bound once and
  must read current nodes from module state, because `ClientRouter` replaces `<body>`.
- `sidebar.ts` and `reader.ts` read the locale from the live `document.documentElement.lang`, since
  a swap can change it.
- The reader takes its account from `#reader[data-account]`, fetches the opened article's
  `/articles/<account>/<blog-id>/<sha256-prefix>.json` file (cached per article), and sanitizes
  HTML twice: at build and in the browser.
- The article sheet and compact drawer are navigation surfaces, not routes: neither may push a
  history entry.
- `BaseLayout` keeps the inline `applyBootState()` script (`js` class + stored theme) before paint
  and re-registered on `astro:after-swap`; theme key is `indie-shelf-theme` (it also migrates the
  legacy `webring-daily-theme`).
- Two helper quirks: `hidden="until-found"` is feature-detected via `onbeforematch`, and
  `latest.ts` caches pristine strings so clearing a query does not nest `<mark>` elements.
- Readability limits: pages ≤150 lines with no feature JS, components ~200, browser modules ~350,
  CSS ~350, helpers ~200 (the shared `src/lib/types.ts` contract file is the exception).

## Testing

- Unit tests cover the pure `src/lib` helpers, account config/paths, fetch output writing, boundary
  guards, and i18n (including CLDR plurals).
- E2E runs against the built static site and covers both locales, RTL, account isolation, the
  switcher, legacy redirects, reader, search, drawer, no-JS, and accessibility hooks.
- Test-first workflow for behavior changes: add the test tagged `@red`, confirm it fails for the
  expected reason (`pnpm run test:e2e:red`), then implement; the same test must pass unedited.
  Remove the tag when no active PRD phase owns it.
- `@red` is a frozen historical marker for phase-1/6 migration cases — they all pass now.
  `test:e2e:red` is a regression check, not a to-do list. Do not add `@red` without a PRD row.
- `test:e2e:parity` must stay green at every phase boundary; untagged cases are characterization
  tests. Never bend a test to match code.
- Playwright builds with `build:cached`, seeds first, serves on `4399` (`E2E_PORT`), reuses an
  existing server outside CI, and prefers a system Chromium; otherwise run
  `pnpm exec playwright install chromium` once.

## Deploy

- `wrangler.jsonc` names the Worker `indieshelf`; production URL is
  `https://indieshelf.mashrafdev.workers.dev/`.
- The origin is hardcoded in three places: `astro.config.ts` `site`,
  `tests/e2e/render.spec.ts`, and `tests/e2e/accounts.spec.ts` (`PRODUCTION_ORIGIN`). Update all
  three together when a custom domain is attached.
- GitHub Actions runs a `verify` job (lint → format:check → typecheck, no secrets needed) on push
  to `main`, on pull requests, every 6 hours, and on manual `workflow_dispatch`; the `deploy` job
  needs `verify`, is skipped on pull requests, and runs `pnpm run build` → `wrangler deploy`. Tests
  are local-only (CI runs neither `test:unit` nor `test:e2e`) so the pipeline stays fast. Actions
  are pinned to full SHAs and checkout does not persist credentials. Required secrets:
  `MINIFLUX_SERVER`, `MINIFLUX_ACCOUNTS` (or `MINIFLUX_TOKEN`, with optional
  `MINIFLUX_ACCOUNT_NAME`), `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
- A secondary account that fails to fetch is logged (token redacted) and omitted; a failed default
  account stops the build.

## Gotchas

- Legacy `/blog/<id>/` redirects are generated `Astro.redirect(...)` pages, not `redirects` config
  entries: Astro rejects a configured dynamic redirect whose destination is a dynamic route. They
  emit meta-refresh HTML and add one file per default-account blog per locale.
- The date/plural build resolves `ar` to Latin digits; do not assert Arabic-Indic numerals in tests.
- Playwright's text matcher skips `NOSCRIPT` roots; target `.sidebar noscript p` for the no-JS note.
- A fetched snapshot may reference icons that no longer exist; a few icon 404s in a cached build
  are data staleness, not a regression.
- Broken remote images are removed by `src/scripts/images.ts` (one delegated capture-phase
  `error` listener plus an init sweep for pre-bundle failures), not inline handlers: the CSP is
  generated at build time into `dist/_headers` with inline script/style hashes (`src/lib/headers.ts`)
  and denies inline handlers and style attributes. Static security headers live in `public/_headers`.
- Analytics is Umami cloud: one static tag in `BaseLayout.astro`. The script loads from
  `cloud.umami.is` (`ANALYTICS_SCRIPT_ORIGINS`), while beacons POST to
  `https://gateway.umami.is/api/send` (`ANALYTICS_BEACON_ORIGINS`); both live in
  `src/lib/headers.ts`. Never add `data-astro-rerun` to that tag — Umami already hooks
  `pushState`/`popstate`, so re-running it on every ClientRouter swap would double-count pageviews.
  E2E stubs the script and the gateway in `tests/e2e/fixtures.ts`; we do not use an Astro
  integration for this.
- `pnpm run dev` and `build:cached` leave an existing fetched snapshot alone; only `seed` or the
  test pre-hooks overwrite it.
- `PRD.md` and `audit/` exist only during a phased effort, driven by a maintainer-local
  `phased-work` skill that is not in this repository (a fresh clone has no `.opencode/`). They are
  gitignored and removed at retirement; a missing workspace is normal. `tests/README.md` summarizes
  the PRD/`@red` lifecycle for contributors without the skill.
