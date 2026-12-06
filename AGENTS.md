# AGENTS.md

This file is the source of truth for AI agents working in this repository. Read it before changing code. `README.md` is intentionally a short human quick start; do not grow it into an implementation guide. Durable technical detail belongs here.

## Project overview

Indie Shelf is a fully static Astro site that reads a self-hosted [Miniflux](https://miniflux.app/) instance and presents independent blogs as a reading room. Collections can come from anywhere — webrings, blogrolls, or hand-picked feeds.

- Miniflux is read once per configured account at build time. Each account is a collection with its own feed subscriptions, blogs, stored entries, and stored article bodies.
- Every account lives under `/a/<account>/` in English and `/ar/a/<account>/` in Arabic. `/` and `/ar/` redirect to the default account at build output, and old `/blog/<id>/` links redirect to that account's blog page.
- Inside an account, feeds are grouped by site hostname, so RSS/Atom/JSON variants and comment feeds for one site become one blog.
- An account home lists the latest story from each of its blogs, with source avatar, excerpt, and optional thumbnail.
- Every account blog has a prerendered `/a/<account>/blog/<id>/` page listing its site link, representative feed URL, and stored entries.
- The app bar carries a collection switcher when more than one account is configured. It is a native `<details>` menu, so it works without JavaScript and keeps the current locale and blog when switching.
- Selecting a post opens the stored article in a same-page reading sheet, with a link to the original.
- Astro's `ClientRouter` keeps navigation between an account home and its blog pages from reloading the document. Theme, collection menu, drawer, latest search, and the article reader are all vanilla modules, re-armed after each swap.
- The interface is localized: UI copy comes from per-locale catalogs and blog names, titles, descriptions, and feed content are shown as published and may be in other languages.
- The site is hosted on Cloudflare Workers as static assets. Production URL: `https://indieshelf.mashrafdev.workers.dev/`.

## Stack and runtime

- Astro `7.4.13`, `output: 'static'`, no Astro adapter. `i18n` config lists `en` (default) and `ar` with `prefixDefaultLocale: false`. `redirects` sends `/` and `/ar/` to the default account.
- Node.js `26.14.0` LTS and pnpm `12.26.0`, both pinned in `mise.toml`; `engines` requires Node `>=26.14.0` and `packageManager` pins the pnpm version.
- Strict TypeScript modules. No hand-written client router, no state library.
- Playwright for end-to-end tests and `node --test` for pure helpers.
- `sanitize-html` at build time for stored article HTML.
- Wrangler `4.170.0` for Cloudflare deployment.
- IBM Plex Mono is served locally from `src/assets/fonts/` through Astro's Fonts API.
- The generated demo fixture has two accounts: `personal` (default, 39 demo blogs plus one shared blog) and `work` (two blogs, one shared with `personal`). `pnpm run seed` writes it; `pnpm run fetch` replaces it with real accounts.

## Commands

```sh
mise install                    # install Node and pnpm from mise.toml
pnpm install --frozen-lockfile  # install dependencies
pnpm run fetch                  # refresh accounts snapshot and generated assets from Miniflux
pnpm run seed                   # write the small deterministic demo snapshot (no network)
pnpm run dev                    # Astro dev server
pnpm run build                  # fetch, then static build to dist/
pnpm run build:cached           # build from the local snapshot (seeds the demo only if missing)
pnpm run preview                # serve dist/
pnpm run deploy                 # fetch, build, wrangler deploy
pnpm run test:unit              # node:test unit suite for src/lib helpers
pnpm run test:e2e               # full Playwright suite (builds cached site + preview)
pnpm run test:e2e:red           # only cases tagged @red (frozen migration cases; all pass)
pnpm run test:e2e:parity        # every case not tagged @red
pnpm run test:e2e:headed
pnpm run test:e2e:ui
pnpm run test:e2e:report
pnpm run typecheck              # astro check; must report zero errors
pnpm run format                 # prettier --write .
pnpm run format:check           # prettier --check .
pnpm run lint                   # eslint .
pnpm run lint:fix               # eslint . --fix
```

Long migrations and large features use the local `phased-work` skill. Scaffold the plan and evidence with `node .opencode/skills/phased-work/scripts/scaffold.mjs`; that adds `PRD.md`, `audit/`, and the `audit:measure`, `audit:inventory`, `audit:shots`, and `audit:verify` scripts (run through `pnpm run`). The skill's retire script removes them again when the effort closes.

Syntax-check remaining plain JS after changing browser modules:

```sh
for f in $(find .opencode/skills/phased-work/scripts -name '*.mjs' 2>/dev/null); do node --check "$f"; done
```

## TypeScript conventions

Every authored product, build, and test module is TypeScript. The conventions below bind the tree.

- `tsconfig.json` extends `astro/tsconfigs/strict` with `strict`, `verbatimModuleSyntax`, and
  `erasableSyntaxOnly`, and turns `allowJs`/`checkJs` off; `noUncheckedIndexedAccess` stays off.
- Relative imports spell the `.ts` extension (`./urls.ts`). No path aliases, barrel files, or
  extensionless imports. Node 22 strips the types, so `node scripts/fetch-feeds.ts` and
  `node --test 'tests/unit/**/*.test.ts'` run without `tsx`/`ts-node`.
- Shared snapshot, account, row, and page-model contracts live in `src/lib/types.ts`; narrow types
  stay next to their module. Astro components declare `interface Props`.
- `pnpm run typecheck` is `astro check` and must report
  zero errors. CI runs it before `build`.
- Use only erasable syntax: no enums, namespaces, or parameter properties. No `any` in exported
  signatures; narrow boundary data with guards instead of casts.
- Exceptions: the inline `applyBootState()` script in `BaseLayout.astro` stays `is:inline`
  JavaScript; `.opencode/skills/**` and an active `audit/tools/**` stay `.mjs` agent tooling outside
  the product type check (`tsconfig.json` excludes `audit/`).
- `node --check` covers the remaining `.mjs` tooling; use `pnpm run typecheck` for `.ts` files.

## Formatting and linting

- Prettier owns formatting for code, Astro, CSS, JSON, YAML, and Markdown. `.prettierrc.json`
  pins 100 columns, 2-space indentation, single quotes, semicolons, always-parenthesized arrow
  parameters, and trailing commas. `.prettierignore` skips build output, generated snapshots,
  article/icon assets, the lockfile, the license text, and vendored agent tooling.
- ESLint owns correctness checks through `eslint.config.js`: `@eslint/js`, typescript-eslint, and
  `eslint-plugin-astro` recommended rules with browser and Node globals. It does not carry
  formatting rules; Prettier is the single formatter.
- `.nvim.lua` is the project-local `exrc` override. It assumes the global
  `~/.config/nvim/init.lua` setup, replaces the global `oxfmt` formatter with this project's
  Prettier for web filetypes, and maps `eslint` onto the web filetypes in `nvim-lint`.
- `.editorconfig` mirrors the core style for editors that do not run Prettier.
- Run `pnpm run format` and `pnpm run lint` before committing; `format:check` and `lint` run in CI
  alongside `typecheck`.

## Environment and secrets

Local `.env`:

```sh
MINIFLUX_SERVER=https://rss.example.com
MINIFLUX_ACCOUNTS='[{"id":"personal","name":"Personal","token":"token-one"},{"id":"work","name":"Work","token":"token-two"}]'
```

A single `MINIFLUX_TOKEN` still configures one default account:

```sh
MINIFLUX_SERVER=https://rss.example.com
MINIFLUX_TOKEN=your-miniflux-api-token
MINIFLUX_ACCOUNT_NAME=Personal   # optional; defaults to "Indie Shelf"
```

- `MINIFLUX_ACCOUNTS` is a JSON array of `{ id, name?, token }`. IDs are lowercase slugs of 1–32
  characters (`personal`, `work`, `side-notes`), must be unique, and `name` defaults to the ID.
  Account order is configuration order; the first account is the default and owns `/`, `/ar/`, and
  the legacy blog redirects.
- The single-token fallback uses the account ID `default`. It is ignored when
  `MINIFLUX_ACCOUNTS` is set.
- `.env` is gitignored and read only by `scripts/fetch-feeds.ts`; it is never bundled.
- `.env.example` is the committed template for both forms.
- GitHub Actions needs `MINIFLUX_SERVER`, `MINIFLUX_ACCOUNTS` (or the `MINIFLUX_TOKEN` fallback),
  `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID` as repository secrets.
  `MINIFLUX_ACCOUNT_NAME` is optional and only used by the fallback.
- `CLOUDFLARE_API_TOKEN` should come from the **Edit Cloudflare Workers** template and be scoped to the owning account.
- On a new Cloudflare account, register a `workers.dev` subdomain once before the first deploy.
- The production URL is hardcoded in `astro.config.ts` for canonical and Open Graph URLs, and in the two E2E origin constants (`tests/e2e/render.spec.ts`, `tests/e2e/accounts.spec.ts`). Update all three together when a custom domain is attached.
- Tokens are build-time only. The site is static and read-only: no runtime Miniflux calls and no unread, star, or edit state.

## Current state

The multi-account migration is complete. The build reads the generated `src/data/accounts.json`; every page is
account-scoped and rendered from that snapshot. The legacy single-account routes, `posts.json`,
article copies at the article root, component fallbacks, and unprefixed copy are gone. `/` and `/ar/`
are configured redirects, and the old `/blog/<id>/` URLs are generated redirect pages for the
default account's blogs. No account content is rendered at an unprefixed URL.

The route migration is also complete. Blogs are prerendered pages instead of a `?blog=` query
view, and the hand-written browser router and feed loader are gone. Every interaction is vanilla:
`main.ts` initializes the theme, collection menu, drawer, latest search, and article reader, and
re-arms them after each `ClientRouter` navigation.

The strict TypeScript migration is complete: every authored product, build, and test module is
`.ts`, `pnpm run typecheck` reports zero errors, and CI runs the check before `build`. The only plain
JavaScript left is the inline `applyBootState()` script, the local (gitignored) `.opencode/skills/**`
tooling, and the local `audit/tools/**` `.mjs` scripts while a phased effort is active.

Localization is in place for English and Arabic. `/a/<id>/` and `/a/<id>/blog/<blog-id>/` render
English; `/ar/a/<id>/` and `/ar/a/<id>/blog/<blog-id>/` render Arabic. Both locales share
`HomePage.astro` and `BlogPage.astro`, so page markup exists once. `BaseLayout` sets `lang`/`dir` and
derives canonical plus `hreflang` alternates from a locale-neutral account path. The app bar carries
a language switch to the alternate locale and a collection switcher when two or more accounts exist.

| Path                                       | Role                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/layouts/BaseLayout.astro`             | Document shell: doctype, `<html lang dir>`, charset/viewport/text-scale/color-scheme meta, inline `applyBootState()` before paint and again on `astro:after-swap`, title, description, canonical, `hreflang` alternates and `og:locale`, Font preload (English only), `<ClientRouter />`, and the single `../styles/global.css` import. Props: `title`, `description`, `locale`, `path` (locale-neutral, such as `/a/work/blog/example/`). |
| `src/pages/a/[account]/index.astro`        | English account home: `getStaticPaths = () => accountHomePaths(readAccounts(accountsData), 'en')`, then `<HomePage locale="en" />`.                                                                                                                                                                                                                                                                                                        |
| `src/pages/a/[account]/blog/[id].astro`    | English account blog route: `accountBlogPaths(readAccounts(accountsData), 'en')`, then `<BlogPage locale="en" />`.                                                                                                                                                                                                                                                                                                                         |
| `src/pages/ar/a/[account]/index.astro`     | Arabic account home: `accountHomePaths(..., 'ar')`.                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/pages/ar/a/[account]/blog/[id].astro` | Arabic account blog route: `accountBlogPaths(..., 'ar')`.                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/pages/blog/[id].astro`                | Legacy English blog redirect: `getStaticPaths` enumerates the default account's blogs and returns `Astro.redirect(target, 301)`; the static build emits a meta-refresh page.                                                                                                                                                                                                                                                               |
| `src/pages/ar/blog/[id].astro`             | Legacy Arabic blog redirect, same mechanism with the `/ar/` target.                                                                                                                                                                                                                                                                                                                                                                        |
| `astro.config.ts`                          | Static output, `site`, `redirects` from `/` and `/ar/` to the default account (read from `src/data/accounts.json` at config time), `i18n`, and the local font.                                                                                                                                                                                                                                                                             |
| `src/components/HomePage.astro`            | Shared account home: `buildPageModel(data, locale, account)` plus `AppBar`, `BlogSidebar`, `LatestView`, `SiteFooter`, `ArticleReader`, and the processed `<script>` that imports `../scripts/main.ts`. Props: `locale`, `account`, `accounts`, `data`.                                                                                                                                                                                    |
| `src/components/BlogPage.astro`            | Shared account blog page: localized title/description, generated label, sidebar with `selectedId`, `BlogView` with server-rendered rows, the reader dialog, and the `main.ts` import. Props: `locale`, `account`, `accounts`, `data`, `blog`, `rows`.                                                                                                                                                                                      |
| `src/components/Icon.astro`                | Shared inline SVG set: `book`, `menu`, `sun`, `moon`, `search`, `close`, `arrow-up-right`, `globe`, `back`, `layers`, `chevron`. Props: `name`, `class?`, `strokeWidth?` (default `1.7`).                                                                                                                                                                                                                                                  |
| `src/components/SearchField.astro`         | Visually hidden label plus `.search-field` wrapper and search input. Props: `id`, `label`, `placeholder`, `controls`, `name?`, `compact?`, `class?`.                                                                                                                                                                                                                                                                                       |
| `src/components/AppBar.astro`              | Brand to the current account home, updated status, optional collection switcher, language switch to the alternate locale, sidebar toggle, theme toggle. Props: `generatedLabel`, `locale`, `path`, `account`, `accounts`.                                                                                                                                                                                                                  |
| `src/components/BlogSidebar.astro`         | Blog filter, blog list with icons and UTC today badges, close button, legend, no-JS note. Renders locale-prefixed `/a/<account>/blog/<id>/` links and `aria-current` from `selectedId`. Props: `blogs`, `locale`, `selectedId?`, `account`.                                                                                                                                                                                                |
| `src/components/LatestView.astro`          | Home view: stream head, search field, locale-aware count, clear button, and the server-rendered post list. `scripts/latest.ts` adds `<mark>` highlights, `hidden="until-found"` rows, empty state, `beforematch` handling, and IME handling. Props: `posts`, `locale`.                                                                                                                                                                     |
| `src/components/PostRow.astro`             | The single row component. `variant="latest"` includes the source avatar, name, and date; `variant="blog"` shows only the date. Post text carries `dir="auto"` so mixed-language content renders correctly. Rendered by `BlogView` and the home list; `scripts/latest.ts` owns highlighting and row visibility. Props: `post`, `variant?`.                                                                                                  |
| `src/components/ArticleReader.astro`       | Reader dialog markup: localized chrome, `data-account`, and the empty title/meta/body/status nodes that `scripts/reader.ts` fills. Rendered on both pages; the dialog stays inert until a row opens it. Props: `locale`, `account`.                                                                                                                                                                                                        |
| `src/components/BlogView.astro`            | Blog header, site/feed links, localized item count, server-rendered rows, back link to the account home, empty state. Props: `blog`, `rows`, `locale`, `account`.                                                                                                                                                                                                                                                                          |
| `src/components/SiteFooter.astro`          | Footer brand, note, credit. Props: `generatedLabel`, `locale`.                                                                                                                                                                                                                                                                                                                                                                             |
| `src/styles/global.css`                    | Import entry for the area CSS files, in fixed order: tokens, base, app-bar, sidebar, stream, blog-detail, reader, footer.                                                                                                                                                                                                                                                                                                                  |
| `src/styles/tokens.css`                    | `:root` variables, contrast token overrides, color-scheme meta overrides, the `--font-ui` font stack, Arabic font/typography overrides, and `::selection`.                                                                                                                                                                                                                                                                                 |
| `src/styles/base.css`                      | Reset, `body`, links, form controls, `.visually-hidden`, skip link, focus styles, `.eyebrow`, page shell, `.button*`, `.search-field*`, pointer and forced-colors rules.                                                                                                                                                                                                                                                                   |
| `src/styles/app-bar.css`                   | App bar, brand, actions, status, collection switcher, account menu, language switch, theme-toggle label visibility, app-bar responsive rules.                                                                                                                                                                                                                                                                                              |
| `src/styles/sidebar.css`                   | Sidebar, blog nav/list/link, icons, today badge, empty state, drawer, sidebar toggle/close, drawer motion with an RTL slide direction.                                                                                                                                                                                                                                                                                                     |
| `src/styles/stream.css`                    | Stream head, filter controls, list, rows, avatars, thumbnails, `<mark>` styling, empty state, container/mobile row rules, mirrored RTL row arrow.                                                                                                                                                                                                                                                                                          |
| `src/styles/blog-detail.css`               | Detail toolbar, blog header, meta pills, status row, mirrored RTL back icon.                                                                                                                                                                                                                                                                                                                                                               |
| `src/styles/reader.css`                    | Reader dialog/panel/header/body/state/footer, RTL slide direction, mobile and reduced-motion reader rules.                                                                                                                                                                                                                                                                                                                                 |
| `src/styles/footer.css`                    | Site footer and footer credit.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `src/lib/accounts.ts`                      | Account config and URL contract: `isAccountId`, `parseAccountConfig`, `accountPath`, `accountBlogPath`, `articlePath`, `getAccount`, `defaultAccount`, `accountSummaries`.                                                                                                                                                                                                                                                                 |
| `src/lib/blogs.ts`                         | `getBlogEntries(data)` normalizes the blog directory, merges duplicate site URLs, creates stable IDs, sorts by newest post, and computes UTC today counts. `blogItemsFromData(data)` groups stored entries per blog, merges duplicate feeds, deduplicates by URL, and sorts newest first. Also exports `createBlogIndex(blogs)`.                                                                                                           |
| `src/lib/boundaries.ts`                    | `readAccounts(value)`, `readSnapshot(value)`, and `readArticleItems(value)` narrow the generated JSON snapshots and the fetched article file; malformed records fall back to empty arrays/maps instead of casting.                                                                                                                                                                                                                         |
| `src/lib/dates.ts`                         | `formatPostDate(iso, locale = 'en')` and `formatGeneratedDate(iso, locale = 'en')` with cached UTC `Intl.DateTimeFormat` instances.                                                                                                                                                                                                                                                                                                        |
| `src/lib/urls.ts`                          | `safeHttpUrl`, `siteKeyOf`, `hostOf`, `urlKey` URL helpers.                                                                                                                                                                                                                                                                                                                                                                                |
| `src/lib/search.ts`                        | `toSearchKey(value)` and `initialOf(value)`.                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/lib/highlight.ts`                     | `highlightParts(text, needle)` splits text into plain and matched parts for `<mark>` rendering.                                                                                                                                                                                                                                                                                                                                            |
| `src/lib/i18n.ts`                          | Locale contract and formatting: `Locale`/`Direction`/`LocaleInfo`, `DEFAULT_LOCALE`, `LOCALES`, `LOCALE_INFO`, `isLocale`, `localeOf`, `dirOf`, `formatNumber`, `t`, `tn`, `localizePath`, `stripLocale`, `normalizePath`.                                                                                                                                                                                                                 |
| `src/lib/locales/en.ts`                    | English catalog and the source of truth for `MessageKey`; plural keys use CLDR suffixes (`.zero`, `.one`, `.few`, `.many`, `.other`).                                                                                                                                                                                                                                                                                                      |
| `src/lib/locales/ar.ts`                    | Arabic catalog implementing every `MessageKey`, including the `.zero`/`.two` Arabic plural forms.                                                                                                                                                                                                                                                                                                                                          |
| `src/lib/blog-pages.ts`                    | `accountHomePaths(snapshot, locale)` and `accountBlogPaths(snapshot, locale)` build the static `{ params, props }` lists for every account home and every account blog, preparing localized rows.                                                                                                                                                                                                                                          |
| `src/lib/posts.ts`                         | `findLcpIndex(posts)`, `preparePosts(posts, blogIndex, lcpIndex, locale = 'en')` for the explicit latest-row model, and `prepareBlogItems(items, blog, locale = 'en')` for blog-page rows.                                                                                                                                                                                                                                                 |
| `src/lib/page.ts`                          | `buildPageModel(data, locale, account)` returns `{ title, posts, blogs, description, generatedLabel }`; `buildBlogPageMeta(blog, count, locale, account)` returns the account blog title and description. Both require an account.                                                                                                                                                                                                         |
| `src/scripts/main.ts`                      | Single browser entry point: initializes theme, collection menu, then drawer; runs on load and `astro:page-load`; idempotent per body.                                                                                                                                                                                                                                                                                                      |
| `src/scripts/theme.ts`                     | Delegated theme toggle, `localStorage` override, system preference fallback, `storage`/`pageshow` sync.                                                                                                                                                                                                                                                                                                                                    |
| `src/scripts/account.ts`                   | Adds Escape and light-dismiss close to the native `<details>` collection menu. Resolves the current switcher per event because `ClientRouter` replaces `<body>`.                                                                                                                                                                                                                                                                           |
| `src/scripts/sidebar.ts`                   | Blog filter, compact popover drawer, inert background, reveal of the server-rendered selected link, close-on-swap, and blog-list scroll save/restore across swaps. Reads the locale from `<html lang>` for labels and counts.                                                                                                                                                                                                              |
| `src/scripts/reader-sanitize.ts`           | Browser-only allowlist sanitizer and URL checks for stored article HTML.                                                                                                                                                                                                                                                                                                                                                                   |
| `src/data/accounts.json`                   | Generated and gitignored multi-account snapshot; written by `pnpm run fetch` or `pnpm run seed`, read by every page and by `astro.config.ts`.                                                                                                                                                                                                                                                                                              |
| `scripts/seed-accounts.ts`                 | Writes the deterministic demo snapshot (`personal`/`work`, 40/2 blogs) for offline development and tests; `--if-missing` leaves a fetched snapshot alone.                                                                                                                                                                                                                                                                                  |
| `scripts/fetch-feeds.ts`                   | Multi-account Miniflux client, account parsing, site grouping, icon writing, article sanitizing, entry normalization, and output orchestration.                                                                                                                                                                                                                                                                                            |
| `scripts/fetch-accounts.ts`                | Sequential account fetch policy and output tree writer: `src/data/accounts.json` plus `public/articles/<account>/`. No legacy snapshot or root article copies.                                                                                                                                                                                                                                                                             |
| `src/assets/fonts/`                        | Locally served IBM Plex Mono files registered in `astro.config.ts`.                                                                                                                                                                                                                                                                                                                                                                        |
| `public/_headers`                          | Cloudflare cache policy copied into `dist/`.                                                                                                                                                                                                                                                                                                                                                                                               |
| `wrangler.jsonc`                           | Worker name, compatibility date, static asset directory.                                                                                                                                                                                                                                                                                                                                                                                   |
| `playwright.config.ts`                     | Builds cached site, starts preview on port `4399`, prefers system Chromium.                                                                                                                                                                                                                                                                                                                                                                |
| `mise.toml`                                | Pins the developer and CI toolchain: Node `26.14.0` LTS and pnpm `12.26.0`.                                                                                                                                                                                                                                                                                                                                                                |
| `pnpm-workspace.yaml`                      | pnpm settings; `allowBuilds` permits the `esbuild` and `workerd` install scripts.                                                                                                                                                                                                                                                                                                                                                          |
| `pnpm-lock.yaml`                           | Committed pnpm lockfile; CI installs with `pnpm install --frozen-lockfile`.                                                                                                                                                                                                                                                                                                                                                                |
| `.prettierrc.json`                         | Prettier style: 100 columns, 2-space indent, single quotes, semicolons, always-parenthesized arrow parameters, trailing commas, and `prettier-plugin-astro` for `.astro` files.                                                                                                                                                                                                                                                            |
| `.prettierignore`                          | Build output, generated snapshots, article/icon assets, the lockfile, the license text, and vendored agent tooling excluded from formatting.                                                                                                                                                                                                                                                                                               |
| `eslint.config.js`                         | Flat ESLint config: `@eslint/js`, typescript-eslint, and `eslint-plugin-astro` recommended rules with browser and Node globals.                                                                                                                                                                                                                                                                                                            |
| `.editorconfig`                            | Editor-neutral fallback for UTF-8, LF, and 2-space indentation.                                                                                                                                                                                                                                                                                                                                                                            |
| `.nvim.lua`                                | Project-local Neovim `exrc` override: project Prettier through conform and project ESLint through nvim-lint, layered on the global init.                                                                                                                                                                                                                                                                                                   |
| `tests/unit/`                              | `node:test` cases for the pure `src/lib/` helpers, account config, fetch outputs, and snapshot guards.                                                                                                                                                                                                                                                                                                                                     |
| `tests/e2e/`                               | Playwright smoke suite for the built static site, including account routes, isolation, switcher, and legacy redirects.                                                                                                                                                                                                                                                                                                                     |
| `tests/types/contracts.ts`                 | Compile-time type assertions for the domain and component prop contracts; covered by `pnpm run typecheck`.                                                                                                                                                                                                                                                                                                                                 |
| `.github/workflows/deploy.yml`             | Scheduled and push-triggered pnpm build and Cloudflare deploy; accepts `MINIFLUX_ACCOUNTS` or the single-token fallback.                                                                                                                                                                                                                                                                                                                   |
| `.opencode/skills/phased-work/`            | Local, gitignored project skill for long migrations and features: `scaffold.mjs`/`retire.mjs`, PRD and audit templates, the `LOOP.md` prompt, and the audit tools copied into `audit/tools/`. Not committed; keep it local.                                                                                                                                                                                                                |
| `skills-lock.json`                         | Pins the vendored `modern-web-guidance` agent skill; the skill files under `.agents/` are gitignored.                                                                                                                                                                                                                                                                                                                                      |
| `LICENSE`                                  | MIT license for the project.                                                                                                                                                                                                                                                                                                                                                                                                               |

Generated and gitignored: `src/data/accounts.json`, `public/icons/`, `public/articles/`, `dist/`, `.astro/`, `.wrangler/`, test artifacts. No feed content is committed; `pnpm run fetch` or `pnpm run seed` creates the snapshot locally.

## Architecture

The current structure is:

```text
src/
  layouts/BaseLayout.astro
  components/
    AppBar.astro
    ArticleReader.astro
    BlogPage.astro
    BlogSidebar.astro
    BlogView.astro
    HomePage.astro
    Icon.astro
    LatestView.astro
    PostRow.astro
    SearchField.astro
    SiteFooter.astro
  lib/
    accounts.ts
    blog-pages.ts
    blogs.ts
    boundaries.ts
    dates.ts
    highlight.ts
    i18n.ts
    locales/
      ar.ts
      en.ts
    page.ts
    posts.ts
    search.ts
    types.ts
    urls.ts
  scripts/
    account.ts
    latest.ts
    main.ts
    reader-sanitize.ts
    reader.ts
    sidebar.ts
    theme.ts
  styles/
    app-bar.css
    base.css
    blog-detail.css
    footer.css
    global.css
    reader.css
    sidebar.css
    stream.css
    tokens.css
  pages/
    a/[account]/
      index.astro          # English account home
      blog/[id].astro      # English account blog routes
    ar/a/[account]/
      index.astro          # Arabic account home
      blog/[id].astro      # Arabic account blog routes
    blog/[id].astro        # legacy English redirect pages
    ar/blog/[id].astro     # legacy Arabic redirect pages
```

Structure rules:

- Page files stay at most 150 lines, with no `<style>` block and no feature JavaScript beyond the `main.ts` import. Locale routes are thin wrappers over the shared page components.
- Components have one responsibility. Astro components stay under ~200 lines; a browser module may reach ~350 lines while it owns a single interaction.
- Script modules stay under ~350 lines, CSS files under ~350, helper files under ~200.
- Global area-based CSS is intentional: selectors cross component boundaries and client-inserted rows/article HTML must be styled.
- One browser entry point, `src/scripts/main.ts`. It runs `initTheme()`, `initAccount()`, `initSidebar()`, `initLatest()`, then `initReader()` on first load and on `astro:page-load`, guarded by a `WeakSet` of initialized bodies.
- Blog pages render `PostRow.astro` directly, so rows cost zero JavaScript; the home list is server-rendered the same way and `initLatest()` only mutates visibility and highlights.
- Every interaction is vanilla by decision: the toggle is cheap to keep as a delegated document listener, the drawer's imperative popover/`inert`/focus behavior is plain DOM work, and the reader's state is a handful of node writes. The collection menu uses a native `<details>` plus two small document listeners.
- Named exports only. Browser modules export an `init...()` function. No generic `utils.js`.
- UI copy goes through `t()`/`tn()` with a `MessageKey`; never hardcode interface text in a component, page, or browser module. User content (blog names, titles, excerpts, article HTML) stays as published and uses `dir="auto"` where it can be a different direction from the page.
- Write direction-dependent CSS with logical properties. Use `:root[dir='rtl']` overrides only for mirrored transforms and icons.
- Do not add runtime dependencies, a hand-written client router, or a state library. TypeScript
  compiler and checker packages are build-time tooling and never ship in the bundle.

## Data flow

```text
src/data/accounts.json   (generated by fetch or seed; gitignored)
        |
        +--> lib/blog-pages.ts: accountHomePaths(snapshot, locale)
        |          |
        |          +--> a/[account]/index.astro -> HomePage.astro
        |                   +--> lib/page.ts: buildPageModel(data, locale, account)
        |                   |          +--> posts[] ----------> LatestView.astro -> PostRow (SSR) -> scripts/latest.ts
        |                   |          +--> blogs[] ----------> BlogSidebar
        |                   |          +--> description ------> BaseLayout
        |                   |          +--> generatedLabel ---> AppBar / SiteFooter
        |                   +--> AppBar (collection switcher, language switch)
        |                   +--> ArticleReader.astro (data-account) -> scripts/reader.ts
        |
        +--> lib/blog-pages.ts: accountBlogPaths(snapshot, locale)
                   |
                   +--> lib/blogs.ts: blogItemsFromData(account)
                   +--> lib/posts.ts: prepareBlogItems(items, blog, locale)
                              |
                              +--> a/[account]/blog/[id].astro -> BlogPage.astro -> BlogView.astro -> PostRow.astro (SSR)
                                                               -> ArticleReader.astro -> scripts/reader.ts

Legacy redirects:
astro.config.ts: '/' -> '/a/<default>/', '/ar/' -> '/ar/a/<default>/'
pages/blog/[id].astro + pages/ar/blog/[id].astro -> Astro.redirect(...) for default-account blogs

Locale catalogs:
lib/locales/en.ts + ar.ts -> lib/i18n.ts: t()/tn()/formatNumber()/localizePath()
        used by pages, components, and scripts/sidebar.ts

Browser:
main.ts -> theme.ts
        -> account.ts
        -> sidebar.ts
        -> latest.ts
        -> reader.ts -> reader-sanitize.ts
                    -> fetch /articles/<account>/<blog-id>.json
```

The server renders every list. There is no feed JSON endpoint and no client-side blog renderer. Both locale trees preload the same accounts snapshot and pass `locale`, `account`, and `accounts` down. `ClientRouter` swaps `<body>` and `<html>` attributes while keeping the document and script; `astro:page-load` re-runs the vanilla initializers against the new DOM. Do not change the accounts snapshot shape or data-fetching model as part of routine work.

## Helper API contracts

| Function                                                  | Contract                                                                                                                                                                                                               |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parseAccountConfig(env)`                                 | Reads `MINIFLUX_ACCOUNTS` JSON or falls back to one `MINIFLUX_TOKEN` account with ID `default`. Validates IDs, uniqueness, and non-empty tokens; never includes a token in an error message.                           |
| `isAccountId(value)`                                      | True for a lowercase slug of 1–32 characters.                                                                                                                                                                          |
| `accountPath(id, path = '/')`                             | `/a/<id>/` plus a normalized account-relative path. Throws on an invalid account ID.                                                                                                                                   |
| `accountBlogPath(id, blogId)`                             | `/a/<id>/blog/<blog-id>/`.                                                                                                                                                                                             |
| `articlePath(id, blogId)`                                 | `/articles/<id>/<blog-id>.json`.                                                                                                                                                                                       |
| `getAccount(snapshot, id)`                                | The matching account or `null`.                                                                                                                                                                                        |
| `defaultAccount(snapshot)`                                | The account named by `defaultId`, else the first account, else `null`.                                                                                                                                                 |
| `accountSummaries(snapshot)`                              | `[{ id, name }]` in configuration order.                                                                                                                                                                               |
| `accountHomePaths(snapshot, locale)`                      | One `{ params: { account }, props: { account, accounts, data } }` per account for the account home route.                                                                                                              |
| `accountBlogPaths(snapshot, locale)`                      | One `{ params: { account, id }, props: { account, accounts, data, blog, rows } }` per account blog, with localized rows.                                                                                               |
| `formatPostDate(iso, locale = 'en')`                      | Validates a `YYYY-MM-DD` UTC date; returns `''` for invalid input. English keeps `Dec 1, 2026`.                                                                                                                        |
| `formatGeneratedDate(iso, locale = 'en')`                 | Returns `''` for an invalid date.                                                                                                                                                                                      |
| `localeOf(value)`                                         | Maps a document `lang` value such as `ar` or `ar-EG` to a supported `Locale`; unknown values fall back to `en`.                                                                                                        |
| `dirOf(locale)`                                           | `rtl` for Arabic, `ltr` otherwise.                                                                                                                                                                                     |
| `t(locale, key, values?)`                                 | Replaces `{name}` placeholders; unknown placeholders stay literal.                                                                                                                                                     |
| `tn(locale, key, count, values?)`                         | Selects the CLDR plural variant (`key.zero`…`key.other`), formats `count` for the locale, and falls back to `.other` when a variant is missing.                                                                        |
| `formatNumber(locale, value)`                             | Cached `Intl.NumberFormat`; English uses `en-US` grouping.                                                                                                                                                             |
| `localizePath(locale, path)`                              | Prefixes a locale-neutral root-relative path: `/a/x/` becomes `/ar/a/x/` for Arabic.                                                                                                                                   |
| `stripLocale(path)`                                       | Removes any non-default locale prefix so the path can be localized again.                                                                                                                                              |
| `normalizePath(path)`                                     | Ensures a leading and trailing slash, leaving `/` alone.                                                                                                                                                               |
| `safeHttpUrl(value, base?)`                               | Returns an absolute `http:`/`https:` URL or `''`. Never `javascript:` or `data:`.                                                                                                                                      |
| `siteKeyOf(value)`                                        | Trims, removes trailing slashes, lowercases.                                                                                                                                                                           |
| `hostOf(value)`                                           | Hostname without leading `www.`, lowercased, or `''`.                                                                                                                                                                  |
| `urlKey(value, base?)`                                    | Absolute URL without the hash; used for article lookup. Browser callers pass `document.baseURI` so relative URLs resolve as before.                                                                                    |
| `toSearchKey(value)`                                      | NFD-normalizes, strips diacritics, lowercases, collapses whitespace.                                                                                                                                                   |
| `initialOf(value)`                                        | First Unicode code point uppercased, or `'?'`.                                                                                                                                                                         |
| `createBlogIndex(blogs)`                                  | `{ byId, idForPost }` using site/feed URL matching rules.                                                                                                                                                              |
| `blogItemsFromData(data)`                                 | `Map<blogId, items[]>`: merges feeds for one site, deduplicates by URL, newest first.                                                                                                                                  |
| `findLcpIndex(posts)`                                     | First image index only when within the first six posts; otherwise `-1`.                                                                                                                                                |
| `preparePosts(posts, blogIndex, lcpIndex, locale = 'en')` | Returns an explicit latest-row model: `blogId`, `title`, `postUrl`, `date`, `dateLabel`, `desc`, `imageUrl`, `siteHref`, `sourceName`, `sourceInitial`, `sourceIcon`, `isLcp`. Never spreads the feed's `items` array. |
| `prepareBlogItems(items, blog, locale = 'en')`            | Returns blog-row fields (`blogId`, `title`, `postUrl`, `date`, `dateLabel`, `desc`, `imageUrl`, `isLcp`), drops entries whose link is not a safe `http(s)` URL, and applies the same LCP rule.                         |
| `highlightParts(text, needle)`                            | Returns `{ text, match }` parts; literal, case-insensitive matching; one plain part when there is no query or no match.                                                                                                |
| `buildPageModel(data, locale, account)`                   | Returns `{ title, posts, blogs, description, generatedLabel }` with the account name in the title and description.                                                                                                     |
| `buildBlogPageMeta(blog, count, locale, account)`         | Returns the account-aware blog `{ title, description }`.                                                                                                                                                               |
| `readAccounts(value)`                                     | Narrows `src/data/accounts.json`; invalid accounts are dropped, duplicate IDs keep the first, and an unknown `defaultId` falls back to the first account.                                                              |
| `readSnapshot(value)`                                     | Narrows one account snapshot; missing or malformed records fall back to `''`/`[]`.                                                                                                                                     |
| `readArticleItems(value)`                                 | Narrows a fetched `/articles/<account>/<blog-id>.json` body to a `Map<url, html>`; non-string bodies are dropped.                                                                                                      |

Keep the existing description text and LCP rule unchanged: promote only the first image when it is within the first six posts; all other thumbnails stay `loading="lazy"`.

## DOM contract

These hooks are the contract between markup and browser behavior. Rename or remove them only together with the owning module and its tests.

| Owner            | Required hooks                                                                                                                                                                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme            | `#theme-toggle`, `meta[name="color-scheme"]`, `localStorage['indie-shelf-theme']` (reads the legacy `webring-daily-theme` once), `.theme-toggle .label-light`, `.theme-toggle .label-dark`                                                                                         |
| Locale           | `html[lang]`, `html[dir]`, `#lang-switch`, `.lang-switch-text`                                                                                                                                                                                                                     |
| Account switcher | `#account-switch` (`<details>`), `#account-menu`, `.account-switch-trigger`, `.account-switch-name`, `.account-link[data-account-id]`, `.account-link[aria-current="true"]`                                                                                                        |
| Latest search    | `#q`, `#post-list`, `#count`, `#empty-state`, `#clear-search`, `.row`, `a.title`, `.row-source-name`, `.meta a`, `mark`                                                                                                                                                            |
| Sidebar          | `#blog-sidebar`, `#sidebar-toggle`, `.sidebar-toggle-text`, `#sidebar-close`, `#blog-filter`, `#blog-count`, `#blog-list`, `#blog-list-empty`, `.blog-nav`, `.blog-link[data-blog-id]`, `.blog-link[aria-current="true"]`, `li[data-blog-key]`, `data-blog-title`, `data-site-url` |
| Home view        | `#latest-view`, `#latest-heading`, `#post-list`                                                                                                                                                                                                                                    |
| Blog view        | `#blog-view`, `#blog-title`, `#blog-site-link`, `#blog-feed-link`, `#blog-status-text`, `#blog-items`, `#back-to-latest`, `.empty-state`                                                                                                                                           |
| Rows             | `.row[data-blog-id]`, `a.title`, `.meta`, `.meta time`, `.desc`, `.thumb`, `.row-source-name`, `.row-avatar`, `.row-avatar-img`, `.row-avatar-initial`, `.row-arrow`                                                                                                               |
| Reader           | `#reader[data-account]`, `#reader-title`, `#reader-meta`, `#reader-body`, `#reader-status`, `#reader-original`, `#reader-close`, `.reader-state`                                                                                                                                   |
| Layout           | `#main-content`, `#blogs-heading`, `.page`, `.layout`, `.main-content`                                                                                                                                                                                                             |

## Behavior contract

The site currently guarantees:

- The initial render for each account is the latest list at `/a/<account>/`. Every account blog has a prerendered `/a/<account>/blog/<id>/` page; unknown account and blog IDs return 404.
- `/` and `/ar/` emit meta-refresh redirects to the default account's home. Old `/blog/<id>/` and `/ar/blog/<id>/` URLs emit meta-refresh redirects to the default account's blog page for every blog it owns.
- No account content is served at an unprefixed URL. The old unprefixed routes are redirects only.
- `/ar/a/<account>/` and `/ar/a/<account>/blog/<id>/` mirror every English route. Arabic pages set `lang="ar"` and `dir="rtl"`; English pages set `lang="en"` and `dir="ltr"`.
- Every page emits a self-canonical URL plus `hreflang` alternates for `en`, `ar`, and `x-default` (English), and `og:locale`/`og:locale:alternate`, all scoped to the current account.
- Account page titles and descriptions name the account and the blog where relevant. The canonical URL keeps the `/a/<account>/` prefix.
- The app bar's collection switcher lists every configured account, marks the current one with `aria-current="true"`, links to the same locale and route depth where possible, and is rendered only when more than one account exists.
- The switcher is a native `<details>` menu: Space/Enter opens it, Tab reaches the links, Escape closes and returns focus, and a click outside closes it. `ClientRouter` preserves the document marker across an account switch and no `?account=` query is produced.
- The app bar's language switch links to the same account route in the other locale, shows that locale's native name, and preserves the current blog page. A `ClientRouter` swap updates `lang`/`dir` without a document reload.
- Dates, counts, and generated labels use `Intl` for the page locale. Counts use CLDR plural categories: English keeps `0 posts`, Arabic uses `لا مقالات` for zero and its dual/few/many forms.
- The sidebar links only to locale-prefixed `/a/<account>/blog/<id>/` URLs and the current blog's link is marked `aria-current="true"` in the server HTML.
- Latest search, the blog filter, the sidebar, counts, and rows are scoped to the selected account. A blog shared by two accounts shows each account's own entry list.
- `ClientRouter` navigation from an account home to a blog keeps the document shell, updates the title and canonical, and focuses the blog heading. Browser Back returns to the account's latest list.
- No navigation produces a `?blog=` parameter. The `?blog=` view and `/feeds/<id>.json` endpoints are retired with no redirect shim.
- Blog items are server-rendered from `src/data/accounts.json`; there is no feed loading, caching, or error state in the browser. Blogs without stored items show the empty state.
- Latest search filters by title and blog name, updates the count, toggles the clear button, and clears on `Escape`.
- Matches are wrapped in `<mark>`; clearing the query removes them.
- Non-matching rows stay mounted with `hidden="until-found"` where supported. `beforematch` clears the search when find-in-page reaches a hidden row.
- Blog filter searches blog names and hosts without changing the selected blog. The filter resets on navigation because the sidebar is re-rendered.
- On compact screens the sidebar becomes a manual popover drawer with inert background, `Escape`/backdrop close, and focus return. In RTL it slides in from the right (inline-start).
- The compact drawer stays closed and fixed after choosing a blog and after browser Back; `html.js` and an explicit theme are restored during the swap, before `astro:page-load`.
- In RTL the reader slides in from the left (inline-end), the account menu opens on the inline edge, and the row arrow, back icon, and original-article arrow are mirrored.
- The blog-list scroll position survives navigation on wide and compact layouts.
- Article rows open the reader only when the row has a blog ID and a safe URL. Modifier-clicks, middle-clicks, and "open in new tab" go directly to the original post.
- The reader loads `/articles/<account>/<blog-id>.json`, caches per account and blog, looks up by URL without the hash, sanitizes HTML before insertion, and falls back to summary + original link when the full article is unavailable. A shared blog never reads another account's article file.
- Opening or closing the reader does not push a history entry, and closing returns focus to the triggering row.
- Theme follows system preference by default, persists an explicit override, updates the `color-scheme` meta tag, and survives a `ClientRouter` navigation and account switch. `pageshow` and `storage` keep it in sync.
- No-JS users still see the account home's latest list, the static sidebar with working locale-prefixed account blog and post links, full account blog pages with a back link, and the native collection switcher. On compact screens there is no drawer toggle, and the note says search and the reading sheet are unavailable.
- Broken images are removed from rows and reader content.

## Feed and asset pipeline

- `scripts/fetch-feeds.ts` parses accounts from `MINIFLUX_ACCOUNTS` or the single `MINIFLUX_TOKEN` fallback, then fetches each account sequentially. A failed default account stops the build; a failed secondary account is logged with its token redacted and omitted.
- Per account, `GET /v1/feeds` is followed by `GET /v1/feeds/<id>/entries` per subscription.
- Feeds sharing a site hostname are merged; entries duplicated across feeds are deduplicated by URL.
- Each feed request asks for up to 100 entries; each blog keeps up to 200 merged items.
- Sites with no stored entries are omitted. Failed feeds are logged; an account fails only if Miniflux returns no entries at all.
- Descriptions and images come from stored HTML content and enclosures. Images load from original sites and are removed on error.
- Article bodies are sanitized at build time into `public/articles/<account>/<blog-id>.json`, keyed by canonical URL. The reader fetches only the selected account and blog's file, caches it in memory, and sanitizes again before inserting.
- Blog pages get their entry lists through `accountBlogPaths(locale)` at build time; no per-blog feed file is emitted.
- Sidebar icons come from Miniflux's cached feed icons and are written to the shared `public/icons/` directory. Blogs without a usable icon show a letter badge.
- `src/data/accounts.json` is generated, not committed. CI fetches fresh content, deploys the output, and never commits fetched content back.
- `build:cached` seeds the demo snapshot only when no local snapshot exists, so a fetched snapshot is not overwritten. Article bodies and generated icons are unavailable for the demo; the reader falls back to summary + original link.

## Testing requirements

- `tests/unit/` uses `node --test` for pure helper behavior: account config parsing and path builders, sequential fetch policy and output writing, the accounts snapshot guard, the seeded demo snapshot contract, the trimmed `preparePosts` model, `prepareBlogItems`, `highlightParts`, `blogItemsFromData`, and the i18n helpers (`localeOf`, `dirOf`, `t`, `tn`, `formatNumber`, `localizePath`, `stripLocale`, `normalizePath`, localized dates).
- `tests/e2e/` uses Playwright against the built site and covers account routes and isolation, the collection switcher, legacy redirects, account article namespaces, navigation, search, blog filter, drawer, reader, theme, no-JS, accessibility hooks, both locales, and RTL behavior.
- `pnpm run test:unit` and every E2E entry point run `pnpm run seed` first; the E2E web server also seeds before `build:cached`, so suites never depend on a locally fetched snapshot.
- The phase-1 and phase-6 cases keep their `@red` tag as frozen records. They all pass now; `pnpm run test:e2e:red` is a regression check, not a to-do list. Do not add a new `@red` tag without a current PRD row that owns it.
- `pnpm run test:e2e:parity` runs every untagged characterization case. Together with the red-tagged cases it makes the full suite.

### Test-first workflow

Phased work uses the local `phased-work` skill, which scaffolds `PRD.md` and `audit/` and runs one sub-phase per session through `audit/LOOP.md`:

1. Write the behavior test first and tag it `@red` until the owning phase lands.
2. Run `pnpm run test:e2e:red`, confirm each failure is an assertion or a 404, and save the output to `audit/phase-<n>/red-run.txt`.
3. Only then implement. The same test must pass without being edited.
4. Untagged tests are characterization tests and must pass at every phase boundary.

```js
test('opens an account blog at /a/<account>/blog/<id>/', { tag: '@red' }, async ({ page }) => { ... });
```

- `pnpm run test:e2e:parity` must be green before and after every phase.
- `pnpm run test:e2e:red` must be all-failing before implementation and all-passing after it.
- Never tag a test `@red` if it already passes; that is a characterization test.
- A test changes only with a PRD note explaining the contract change. Never bend a test to match code.
- Run `pnpm run test:unit`, `pnpm run test:e2e`, `pnpm run build:cached`, `node --check` on changed plain JS/`.mjs`, and `git diff --check` after behavior-affecting work.
- Do not mark a phase complete while tests fail.
- The E2E config seeds the demo snapshot, builds the cached site, starts `astro preview` on `4399` (override with `E2E_PORT`), and reuses an existing server outside CI.
- It prefers `/usr/bin/chromium`, `/usr/bin/chromium-browser`, or `/usr/bin/google-chrome`; otherwise run `pnpm exec playwright install chromium` once.
- Failures write artifacts to `test-results/` and `playwright-report/`, both gitignored.

## Documentation workflow

- `README.md` stays a compact human quick start. Do not add deep architecture or behavior detail there.
- `AGENTS.md` is the LLM source of truth. Keep it current whenever structure, commands, architecture, contracts, or gotchas change.
- For a long migration or feature, use `.opencode/skills/phased-work/`: run `scripts/scaffold.mjs`, fill `PRD.md`, then follow `audit/LOOP.md` one sub-phase per session.
- `PRD.md` and `audit/` are local, gitignored artifacts. Scaffold them per effort and delete them at retirement; do not commit them, and do not keep a finished effort's workspace.
- While an effort is active, `audit/README.md` documents the artifact layout, commands, and phase gate.
- While an effort is active, `audit/tools/` holds the measure, inventory, screenshot, and verify scripts. Extend them instead of writing one-off shell, and fold improvements back into the skill's `scripts/tools/`.
- `audit/traceability.md` maps every behavior contract to its test and owning phase. Update it in the same commit as the test.
- Copy `audit/templates/phase-evidence.md` to `audit/phase-<n>/evidence.md` and fill it before marking a phase complete.
- After the final gate, run `scripts/retire.mjs` and finish the doc touch-ups it prints.
- Keep `tests/README.md` aligned with the suite's scope.

## Conventions

- Use pnpm only: `pnpm install --frozen-lockfile` for a clean install and `pnpm run <script>` for every task. Never run `npm`/`yarn`, and never commit `package-lock.json` or `yarn.lock`.
- Preserve existing markup, URLs, styling, accessibility behavior, and client-side behavior unless a change is intentional and covered by tests.
- Add the failing test before the implementation for any behavior change. Tag it `@red` only while a PRD phase owns it.
- Move CSS rules verbatim when relocating them. Do not restyle while moving.
- Use area-based global CSS, not scoped component CSS, because server- and client-inserted DOM must be covered.
- CSS lives in `src/styles/` and is imported once through `global.css`; keep the fixed import order and do not add `<style>` blocks to pages.
- Use `PostRow.astro` for every post row. `variant="latest"` shows the source line; `variant="blog"` omits it and shows only the date.
- `SearchField` renders its own `.visually-hidden` label, so `.controls label` styling is not needed.
- Build every account URL through `accountPath()` or `accountBlogPath()`, then localize it with `localizePath()`. Never concatenate `/a/` by hand.
- Keep route props such as `path` locale-neutral and account-prefixed (`/a/<account>/blog/<id>/`), and prefix at render time with `localizePath`. Do not build `/ar/` URLs by hand.
- Pass `account` explicitly through the page components and the reader. `ArticleReader` uses it for both the article path and the cache key.
- Keep the inline boot state (`js` class and stored theme) in `BaseLayout` before body paint and re-registered for `astro:after-swap`; it closes the flash window without waiting for `theme.ts`.
- Selection is server-rendered from the URL (`aria-current`), never mirrored in client state.
- Bind document-level listeners once. Read the current nodes from module state, because `ClientRouter` replaces `<body>`.
- Keep per-page initialization idempotent. `main.ts` marks initialized bodies in a `WeakSet`.
- Prefer domain-named helpers over a generic utility module.
- Add new UI copy to `src/lib/locales/en.ts` first; it defines `MessageKey`. Add the same key to every other catalog, using CLDR plural suffixes for counted messages. Components and browser modules call `t()`/`tn()`, never a literal interface string.
- Pass `locale` explicitly through props and helper arguments. Only `sidebar.ts` reads it from `document.documentElement.lang`, because it runs against swapped DOM.
- Put `dir="auto"` on user content (titles, blog names, excerpts, reader body) so an English post on an Arabic page still renders correctly.
- Write layout CSS with logical properties. Add `:root[dir='rtl']` rules only for mirrored transforms and directional icons.
- Scope latest-search row queries to `#post-list`.
- Comments explain non-obvious behavior only; do not restate code.
- Keep markup-only, CSS-only, and script-only changes separate when practical.

## Gotchas

- The scripts named `fetch` and `seed` must be invoked as `pnpm run fetch` / `pnpm run seed`. Bare `pnpm fetch` is a built-in pnpm command that fills the store from the lockfile, so it never runs the project script.
- The Worker is named `indieshelf`, so a deploy publishes to `indieshelf.mashrafdev.workers.dev`. The previous `webring-daily` Worker is a separate deployment; keep it for redirects or delete it once no shared links point there.
- To serve the brand domain, add it as a Cloudflare Custom Domain for the Worker, then update `site` in `astro.config.ts` and the E2E origin constants. The build does not read the domain from the environment.
- The theme storage key moved to `indie-shelf-theme`. The inline boot script and `theme.ts` still read `webring-daily-theme`, and `theme.ts` migrates a valid legacy value on init.
- `public/articles/` and `public/icons/` are generated and gitignored. A cached build without a fetch cannot show stored article bodies or real icons.
- Article files are namespaced by account. There are no root copies; a shared blog ID in two accounts has two independent article files.
- `/` and `/ar/` are configured Astro redirects. The static build emits meta-refresh pages with a canonical pointing at the destination.
- Astro rejects a configured dynamic redirect whose destination does not match an existing dynamic route. That is why the legacy `/blog/<id>/` redirects are generated `Astro.redirect(target, 301)` pages over the default account's blogs, not entries in `redirects`. They still emit meta-refresh pages with delay 0 and need no JavaScript.
- Those generated redirect pages add one page per default-account blog in each locale, so `dist/blog/` and `dist/ar/blog/` contain redirect HTML only.
- `astro.config.ts` reads `src/data/accounts.json` synchronously to resolve the default account ID. The file must exist and parse before any build; `predev`, `prebuild:cached`, and `pretypecheck` seed the demo only when it is missing.
- `pnpm run fetch` rewrites `src/data/accounts.json` with the accounts in `.env`. `pnpm run seed` rewrites it with the deterministic `personal`/`work` demo. `pnpm run test:unit` and every E2E entry point seed before running, so tests are independent of a local fetch; run `pnpm run fetch` again to restore live data for development.
- `pnpm run dev` and `pnpm run build:cached` leave an existing fetched snapshot alone; only `pnpm run seed` or the test pre-hooks overwrite it.
- `PRD.md` and `audit/` exist only during a phased effort. They are gitignored, scaffolded by `.opencode/skills/phased-work/`, and deleted at retirement. A missing workspace is normal, not a bug.
- While an effort is active, audit scripts write under `audit/` only. `audit:shots` needs a running `astro preview`; `audit:verify --strict` expects the `/a/<id>/` account tree in both locales.
- A fetched snapshot can reference icons that no longer exist in `public/icons/`; a couple of 404s in a cached build are pre-existing data staleness, not a regression.
- Astro/Vite inlines the `global.css` `@import` chain into one bundled stylesheet; the order in `global.css` is the cascade order.
- The article sheet is a native modal dialog and must not push a history entry of its own.
- The mobile drawer is a navigation panel, not a page; it must not push history.
- Article HTML is sanitized twice: at build time and again in the browser before insertion.
- `ClientRouter` keeps the document but swaps `<body>`, so module-level references to sidebar/toggle/filter/switcher/reader nodes must be refreshed per event or per `astro:page-load`; the document listeners stay bound once. `lang`/`dir` come from the swapped document, which is why `sidebar.ts` and `reader.ts` read the locale when they run.
- The collection menu is a native `<details>`; `account.ts` only adds Escape and light dismiss. If the switcher is removed because an account has no siblings, `#account-switch` is simply absent.
- `ClientRouter` also replaces `<html>` attributes and head elements during a swap: the runtime `js` class and a mutated `color-scheme` meta are lost, which is why `applyBootState()` runs on `astro:after-swap`.
- `.blog-nav` is inside the swapped `<body>`, so its scroll resets to 0. `sidebar.ts` saves it on `astro:before-swap` and restores it on `astro:after-swap`; compact restore waits for `showPopover()` because scroll assignments are ignored while the sidebar is `display: none`.
- The compact drawer toggle is revealed only under `.js`. Without JavaScript the static sidebar is shown instead, and the inert filter inputs remain with the noscript note explaining that search is unavailable.
- Playwright's text matcher skips `NOSCRIPT` roots, so a no-JS note assertion must target the inner paragraph (`.sidebar noscript p`), not the `noscript` element.
- `hidden="until-found"` is feature-detected through `onbeforematch`; browsers without it get a plain hidden attribute.
- `latest.ts` keeps the pristine title and blog-name strings from the server render, because reading `textContent` after a match would nest `<mark>` elements when clearing.
- The reader takes its account from `#reader[data-account]` and the locale from `<html lang>`; `reader.ts` resolves the current dialog per click so a swapped body never reuses stale nodes.
- The reader uses `closedby="any"` where supported and a pointerdown/pointerup fallback elsewhere, so text selection dragged onto the backdrop does not dismiss it.
- Inline `onerror="this.remove()"` is retained for now; CSP hardening is out of scope.
- Cloudflare serves only static files; the fetch script runs during build and needs no runtime bindings.
- The English catalog is the message-key source of truth. `ar.ts` uses `satisfies Record<MessageKey, string>`, so a new English key without an Arabic translation fails `pnpm run typecheck`.
- English zero uses the `.other` variant to keep the existing `0 posts` copy; Arabic uses its own `.zero` (no numeral) and `.two` forms. `tn()` falls back to `.other` when a locale lacks a category.
- This Node/ICU build resolves `ar` to Latin digits, so do not assert Arabic-Indic numerals in tests. Dates and numbers still use locale month names and grouping.
- The Arabic font stack lives in `--font-ui` under `:root[lang='ar']` because IBM Plex Mono has no Arabic glyphs. Arabic also drops uppercase/letter-spacing on eyebrows and brand tags, since both break joining.
- Locale routes are real static pages (`src/pages/**`), not Astro middleware rewrites. The `i18n` config documents the locales and keeps `prefixDefaultLocale: false` aligned with the file layout.
- `BaseLayout` accepts a locale-neutral, account-prefixed `path` and applies `stripLocale`/`normalizePath` before localizing; passing an already-prefixed path would otherwise double-prefix the canonical or alternates.
