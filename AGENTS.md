# AGENTS.md

This file is the source of truth for AI agents working in this repository. Read it before changing code. `README.md` is intentionally a short human quick start; do not grow it into an implementation guide. Durable technical detail belongs here.

## Project overview

Webring Daily is a fully static Astro site that reads a self-hosted [Miniflux](https://miniflux.app/) instance and presents personal blogs as a reading room.

- Feeds are grouped by site hostname, so RSS/Atom/JSON variants and comment feeds for one site become one blog.
- The home page lists the latest story from each blog, with source avatar, excerpt, and optional thumbnail.
- Selecting a blog shows its site link, representative feed URL, and the entries Miniflux has stored.
- Selecting a post opens the stored article in a same-page reading sheet, with a link to the original.
- The interface is English. Blog names, titles, descriptions, and feed content are shown as published and may be in other languages.
- The site is hosted on Cloudflare Workers as static assets. Production URL: `https://webring-daily.mashrafdev.workers.dev/`.

## Stack and runtime

- Astro `7.4.13`, `output: 'static'`, no Astro adapter.
- Node.js `>=22.23.4`; `.nvmrc` pins `22.23.5`.
- Plain JavaScript modules. No TypeScript, no client framework, no router, no state library.
- Playwright for end-to-end tests.
- `sanitize-html` at build time for stored article HTML.
- Wrangler `4.170.0` for Cloudflare deployment.
- IBM Plex Mono is served locally from `src/assets/fonts/` through Astro's Fonts API.

## Commands

```sh
npm ci                    # install
npm run fetch             # refresh snapshot and generated assets from Miniflux
npm run dev               # Astro dev server
npm run build             # fetch, then static build to dist/
npm run build:cached      # build from committed snapshot only
npm run preview           # serve dist/
npm run deploy            # fetch, build, wrangler deploy
npm run test:e2e          # Playwright smoke suite (builds cached site + preview)
npm run test:e2e:red      # only cases tagged @red (the TDD gate)
npm run test:e2e:parity   # every case not tagged @red
npm run test:e2e:headed
npm run test:e2e:ui
npm run test:e2e:report
npm run audit:measure     # audit/metrics/<label>.json and .md
npm run audit:inventory   # audit/test-inventory.md
npm run audit:shots       # screenshots; needs a running preview server
npm run audit:verify      # prerendered blog pages and home links
```

Syntax-check plain JS after changing helpers or browser modules:

```sh
for f in src/lib/*.js src/scripts/*.js; do node --check "$f"; done
```

## Environment and secrets

Local `.env`:

```sh
MINIFLUX_SERVER=https://rss.example.com
MINIFLUX_TOKEN=your-miniflux-api-token
```

- `.env` is gitignored and read only by `scripts/fetch-feeds.mjs`; it is never bundled.
- GitHub Actions needs `MINIFLUX_SERVER`, `MINIFLUX_TOKEN`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID` as repository secrets.
- `CLOUDFLARE_API_TOKEN` should come from the **Edit Cloudflare Workers** template and be scoped to the owning account.
- On a new Cloudflare account, register a `workers.dev` subdomain once before the first deploy.
- The production URL is hardcoded in `astro.config.mjs` for canonical and Open Graph URLs. Update it if a custom domain is attached.

## Current state

The refactor of `src/pages/index.astro` into modules is complete. Helpers, CSS, the shared document shell, presentational components, and browser modules are extracted; `index.astro` is a composition file plus the `main.js` import. Phase 6 removed the remaining dead CSS (`.no-js`, `.stream-stamp`) and finalized these docs. The planning and audit artifacts from that work were archived outside the repository and are not part of the working tree.

| Path | Role |
|---|---|
| `src/layouts/BaseLayout.astro` | Document shell: doctype, `<html>`/`<head>`, charset/viewport/text-scale/color-scheme meta, inline theme bootstrap before paint, title, description, canonical, Open Graph tags, Font preload, and the single `../styles/global.css` import. Props: `title`, `description`, `canonical` (final absolute URL string). |
| `src/pages/index.astro` | Page composition: `buildPageModel`, canonical URL calculation, `<BaseLayout>` wrapping `AppBar`, `BlogSidebar`, `BlogView`, `LatestView`, `SiteFooter`, `BlogItemTemplate`, and `ArticleReader`, plus the processed `<script>` that imports `../scripts/main.js`. |
| `src/components/Icon.astro` | Shared inline SVG set: `book`, `menu`, `sun`, `moon`, `search`, `close`, `arrow-up-right`, `back`. Props: `name`, `class?`, `strokeWidth?` (default `1.7`). |
| `src/components/SearchField.astro` | Visually hidden label plus `.search-field` wrapper and search input. Props: `id`, `label`, `placeholder`, `controls`, `name?`, `compact?`, `class?`. |
| `src/components/AppBar.astro` | Brand, updated status, sidebar toggle, theme toggle. Props: `generatedLabel`, `homeHref`. |
| `src/components/BlogSidebar.astro` | Blog filter, blog list with icons and UTC today badges, close button, legend, no-JS note. Props: `blogs`. |
| `src/components/PostRow.astro` | One server-rendered latest-post row. Props: `post` (prepared `PostView`). |
| `src/components/LatestView.astro` | Stream head, search panel, count, clear button, post list, empty state. Props: `posts`. |
| `src/components/BlogView.astro` | Static blog-detail shell, toolbar, header, status row, list, empty state. No props. |
| `src/components/BlogItemTemplate.astro` | Hidden `<template>` row used by the browser. No props; keep its row markup in sync with `PostRow.astro`. |
| `src/components/ArticleReader.astro` | Static article reader `<dialog>` shell. No props. |
| `src/components/SiteFooter.astro` | Footer brand, note, credit. Props: `generatedLabel`. |
| `src/styles/global.css` | Import entry for the area CSS files, in fixed order: tokens, base, app-bar, sidebar, stream, blog-detail, reader, footer. |
| `src/styles/tokens.css` | `:root` variables, contrast token overrides, color-scheme meta overrides, `::selection`, `::highlight(search-match)`. |
| `src/styles/base.css` | Reset, `body`, links, form controls, `.visually-hidden`, skip link, focus styles, `.eyebrow`, page shell, `.button*`, `.search-field*`, pointer and forced-colors rules. |
| `src/styles/app-bar.css` | App bar, brand, actions, status, theme-toggle label visibility, app-bar responsive rules. |
| `src/styles/sidebar.css` | Sidebar, blog nav/list/link, icons, today badge, empty state, drawer, sidebar toggle/close, drawer motion. |
| `src/styles/stream.css` | Stream head, filter controls, view visibility, list, rows, avatars, thumbnails, empty state, container/mobile row rules. |
| `src/styles/blog-detail.css` | Detail toolbar, blog header, meta pills, status row, feed progress. |
| `src/styles/reader.css` | Reader dialog/panel/header/body/state/footer, mobile and reduced-motion reader rules. |
| `src/styles/footer.css` | Site footer and footer credit. |
| `src/lib/blogs.js` | `getBlogEntries(data)`: normalizes the blog directory, merges duplicate site URLs, creates stable IDs, sorts by newest post, and computes UTC today counts. Also exports `createBlogIndex(blogs)`. |
| `src/lib/dates.js` | `formatPostDate(iso)` and `formatGeneratedDate(iso)` with UTC formatters. |
| `src/lib/urls.js` | `safeHttpUrl`, `siteKeyOf`, `hostOf`, `urlKey` URL helpers. |
| `src/lib/search.js` | `toSearchKey(value)` and `initialOf(value)`. |
| `src/lib/posts.js` | `findLcpIndex(posts)` and `preparePosts(posts, blogIndex, lcpIndex)`; builds the latest-row view model. |
| `src/lib/page.js` | `buildPageModel(data)`: returns `{ posts, blogs, description, generatedLabel }`. |
| `src/scripts/main.js` | Single browser entry point; imports and initializes the modules in fixed order. |
| `src/scripts/theme.js` | Theme toggle, `localStorage` override, system preference fallback, `storage` and `pageshow` sync. |
| `src/scripts/latest-search.js` | Latest-post filter over `#post-list .row`, count, clear button, `beforematch`, highlights, and row image cleanup. |
| `src/scripts/sidebar.js` | Blog map from the DOM, blog filter, compact popover drawer, selected-blog state, and reveal/close helpers. Exports `initSidebar`, `getBlog`, `setSelectedBlog`, `revealSelectedBlog`, `closeSidebar`. |
| `src/scripts/blog-browser.js` | Latest/blog view switching, feed loading and caching, URL/history sync, blog-list clicks, and `pageshow`/`popstate` handling. |
| `src/scripts/article-reader.js` | Reader dialog open/close, stored-article loading, fallback states, image cleanup, and light-dismiss fallback. |
| `src/scripts/reader-sanitize.js` | Browser-only allowlist sanitizer and URL checks for stored article HTML. |
| `src/pages/feeds/[id].json.js` | Prerendered `/feeds/<id>.json` endpoints with a blog's stored entries. |
| `src/data/posts.json` | Committed Miniflux snapshot; initial render and source for `build:cached`. |
| `scripts/fetch-feeds.mjs` | Miniflux client, site grouping, icon writing, article sanitizing, entry normalization. |
| `src/assets/fonts/` | Locally served IBM Plex Mono files registered in `astro.config.mjs`. |
| `public/_headers` | Cloudflare cache policy copied into `dist/`. |
| `wrangler.jsonc` | Worker name, compatibility date, static asset directory. |
| `playwright.config.js` | Builds cached site, starts preview on port `4399`, prefers system Chromium. |
| `tests/e2e/` | Playwright smoke suite. |
| `.github/workflows/daily.yml` | Scheduled and push-triggered build and Cloudflare deploy. |

Generated and gitignored: `public/icons/`, `public/articles/`, `dist/`, `.astro/`, `.wrangler/`, test artifacts. `src/data/posts.json` is the only fetched content committed to git.

## Architecture

The current structure is:

```text
src/
  layouts/BaseLayout.astro
  components/
    AppBar.astro
    ArticleReader.astro
    BlogItemTemplate.astro
    BlogSidebar.astro
    BlogView.astro
    Icon.astro
    LatestView.astro
    PostRow.astro
    SearchField.astro
    SiteFooter.astro
  lib/
    blogs.js
    dates.js
    page.js
    posts.js
    search.js
    urls.js
  scripts/
    main.js
    article-reader.js
    blog-browser.js
    latest-search.js
    reader-sanitize.js
    sidebar.js
    theme.js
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
  pages/index.astro   # short composition file
```

Structure rules:

- `src/pages/index.astro` stays at most 150 lines, with no `<style>` block and no feature JavaScript.
- Components have one responsibility and stay under ~200 lines.
- Script modules stay under ~350 lines, CSS files under ~350, helper files under ~150.
- Global area-based CSS is intentional: selectors cross component boundaries and client-inserted rows/article HTML must be styled.
- One browser entry point, `src/scripts/main.js`, with this init order:
  `initTheme()`, `initLatestSearch()`, `initSidebar()`, `initBlogBrowser()`, `initArticleReader()`.
- Named exports only. Each browser module exports an `init...()` function. No generic `utils.js`.
- Do not add dependencies, TypeScript, a client router, or a state library.

## Data flow

```text
src/data/posts.json
        |
        v
lib/page.js: buildPageModel(data)
        |
        +--> posts[] ----------> LatestView -> PostRow
        +--> blogs[] ----------> BlogSidebar
        +--> description ------> BaseLayout
        +--> generatedLabel ---> AppBar / SiteFooter

Browser:
main.js
  +-- theme.js
  +-- latest-search.js
  +-- sidebar.js
  +-- blog-browser.js
  +-- article-reader.js -> reader-sanitize.js
```

The server renders the initial page. Browser modules rely on the DOM contracts (`id`, classes, `data-*`) and the existing JSON endpoints. Do not change the snapshot shape or data-fetching model as part of routine work.

## Helper API contracts

| Function | Contract |
|---|---|
| `formatPostDate(iso)` | Validates a `YYYY-MM-DD` UTC date; returns `''` for invalid input. |
| `formatGeneratedDate(iso)` | Returns `''` for an invalid date. |
| `safeHttpUrl(value, base?)` | Returns an absolute `http:`/`https:` URL or `''`. Never `javascript:` or `data:`. |
| `siteKeyOf(value)` | Trims, removes trailing slashes, lowercases. |
| `hostOf(value)` | Hostname without leading `www.`, lowercased, or `''`. |
| `urlKey(value, base?)` | Absolute URL without the hash; used for article lookup. Browser callers pass `document.baseURI` so relative URLs resolve as before. |
| `toSearchKey(value)` | NFD-normalizes, strips diacritics, lowercases, collapses whitespace. |
| `initialOf(value)` | First Unicode code point uppercased, or `'?'`. |
| `createBlogIndex(blogs)` | `{ byId, idForPost }` using current site/feed URL matching rules. |
| `findLcpIndex(posts)` | First image index only when within the first six posts; otherwise `-1`. |
| `preparePosts(posts, blogIndex, lcpIndex)` | Resolves safe URLs, dates, blog identity, source label/initial/icon, LCP flag. |
| `buildPageModel(data)` | Returns `{ posts, blogs, description, generatedLabel }`. |

Keep the existing description text and LCP rule unchanged: promote only the first image when it is within the first six posts; all other thumbnails stay `loading="lazy"`.

## DOM contract

These hooks are the contract between markup and browser modules. Rename or remove them only together with the owning module and its tests.

| Owner | Required hooks |
|---|---|
| Theme | `#theme-toggle`, `meta[name="color-scheme"]`, `localStorage['webring-daily-theme']`, `.theme-toggle .label-light`, `.theme-toggle .label-dark` |
| Latest search | `#q`, `#post-list`, `#count`, `#empty-state`, `#clear-search`, `.row`, `a.title`, `.row-source-name`, `.meta a` |
| Sidebar | `#blog-sidebar`, `#sidebar-toggle`, `.sidebar-toggle-text`, `#sidebar-close`, `#blog-filter`, `#blog-count`, `#blog-list`, `#blog-list-empty`, `.blog-nav`, `.blog-link[data-blog-id]`, `li[data-blog-key]`, `data-blog-title`, `data-site-url`, `data-feed-url` |
| Blog view | `#blog-view`, `#latest-view`, `#blog-title`, `#blog-site-part`, `#blog-site-link`, `#blog-feed-part`, `#blog-feed-link`, `#blog-meta-empty`, `#blog-status-text`, `#blog-status-link`, `#feed-progress`, `#blog-items`, `#blog-empty-state`, `#back-to-latest`, `#latest-heading`, `#blog-item-template` |
| Rows | `.row[data-blog-id]`, `a.title`, `.meta`, `.meta time`, `.desc`, `.thumb`, `.row-source-name`, `.row-avatar`, `.row-avatar-img`, `.row-avatar-initial`, `.row-arrow` |
| Reader | `#reader`, `#reader-title`, `#reader-meta`, `#reader-body`, `#reader-status`, `#reader-original`, `#reader-close` |
| Layout | `#main-content`, `#blogs-heading`, `.page`, `.layout`, `.main-content` |

## Behavior contract

The site currently guarantees:

- Initial render shows latest view; blog view is hidden.
- Latest search filters by title and blog name, updates count, toggles clear, updates highlights when supported, and clears on `Escape`.
- `beforematch` clears search when the browser's find feature reaches a hidden row.
- Blog filter searches blog names and hosts without changing the selected blog.
- On compact screens the sidebar becomes a manual popover drawer with inert background, `Escape`/backdrop close, and focus return.
- Choosing a blog pushes `?blog=<id>`, shows the blog view, updates the document title, and focuses the blog heading.
- Back returns to latest, pushes history, and focuses the latest heading.
- `popstate` and persisted `pageshow` sync the view from the URL.
- Invalid `?blog=` values are removed with `replaceState`.
- Blog feed items load from `/feeds/<id>.json`, cache in memory, and show loading, empty, and error states.
- Article rows open the reader only when the row has a blog ID and a safe URL.
- Modifier-clicks, middle-clicks, and "open in new tab" go directly to the original post.
- The reader loads `/articles/<id>.json`, looks up by URL without the hash, and sanitizes HTML before insertion.
- The reader falls back to summary + original link when the full article is unavailable.
- Theme follows system preference by default, persists an explicit override, updates the `color-scheme` meta tag, and restores on `pageshow`/`storage`.
- No-JS users still see latest posts and a static sidebar.
- Broken images are removed from rows and reader content.

## Feed and asset pipeline

- `scripts/fetch-feeds.mjs` calls `GET /v1/feeds`, then `GET /v1/feeds/<id>/entries` per subscription.
- Feeds sharing a site hostname are merged; entries duplicated across feeds are deduplicated by URL.
- Each feed request asks for up to 100 entries; each blog keeps up to 200 merged items.
- Sites with no stored entries are omitted. Failed feeds are logged; the build stops only if Miniflux returns no entries at all.
- Descriptions and images come from stored HTML content and enclosures. Images load from original sites and are removed on error.
- Article bodies are sanitized at build time into `public/articles/<blog-id>.json`, keyed by canonical URL. The reader fetches only the selected blog's file, caches it in memory, and sanitizes again before inserting.
- Sidebar icons come from Miniflux's cached feed icons and are written to `public/icons/`. Blogs without a usable icon show a letter badge.
- `src/data/posts.json` is the committed initial snapshot. CI fetches fresh content, deploys the output, and does not commit fetched content back.
- `build:cached` without a prior fetch still renders, but article bodies and generated icons are unavailable; the reader falls back to summary + original link.

## Testing requirements

The Playwright suite in `tests/e2e/` covers rendering, search, blog filter, drawer, blog view, reader, theme, no-JS, and accessibility hooks.

### Test-first workflow

Phased work follows TDD and is tracked in the local `PRD.md`:

1. Write the behavior test first and tag it `@red` until the owning phase lands.
2. Run `npm run test:e2e:red`, confirm each failure is an assertion or a 404, and save the output to `audit/phase-<n>/red-run.txt`.
3. Only then implement. The same test must pass without being edited.
4. Untagged tests are characterization tests and must pass at every phase boundary.

```js
test('opens a blog at /blog/<id>/', { tag: '@red' }, async ({ page }) => { ... });
```

- `npm run test:e2e:parity` must be green before and after every phase.
- `npm run test:e2e:red` must be all-failing before implementation and all-passing after it.
- Never tag a test `@red` if it already passes; that is a characterization test.
- A test changes only with a PRD note explaining the contract change. Never bend a test to match code.
- Run `npm run test:e2e` after every behavior-affecting change and after every completed phase.
- Also run `npm run build:cached`, `node --check` on changed plain JS, and `git diff --check`.
- Do not mark a phase complete while tests fail.
- The config builds the cached site, starts `astro preview` on `4399` (override with `E2E_PORT`), and reuses an existing server outside CI.
- It prefers `/usr/bin/chromium`, `/usr/bin/chromium-browser`, or `/usr/bin/google-chrome`; otherwise run `npx playwright install chromium` once.
- Failures write artifacts to `test-results/` and `playwright-report/`, both gitignored.

## Documentation workflow

- `README.md` stays a compact human quick start. Do not add deep architecture or behavior detail there.
- `AGENTS.md` is the LLM source of truth. Keep it current whenever structure, commands, architecture, contracts, or gotchas change.
- For any future phased work, keep a local `PRD.md` progress table and `audit/` evidence, and record test evidence before marking a phase complete.
- `PRD.md` and `audit/` are local planning artifacts and must remain gitignored. Do not commit them.
- `audit/README.md` documents the artifact layout, commands, and phase gate.
- `audit/tools/` holds the measure, inventory, screenshot, and verify scripts. Extend them instead of writing one-off shell.
- `audit/traceability.md` maps every behavior contract to its test and owning phase. Update it in the same commit as the test.
- Copy `audit/templates/phase-evidence.md` to `audit/phase-<n>/evidence.md` and fill it before marking a phase complete.
- Keep `tests/README.md` aligned with the suite's scope.

## Conventions

- Preserve existing markup, URLs, styling, accessibility behavior, and client-side behavior unless a change is intentional and covered by tests.
- Add the failing test before the implementation for any behavior change, and keep it in `@red` until the owning phase lands.
- Move CSS rules verbatim when relocating them. Do not restyle while moving.
- Use area-based global CSS, not scoped component CSS, because client-inserted DOM must be covered.
- CSS lives in `src/styles/` and is imported once through `global.css`; keep the fixed import order and do not add `<style>` blocks to pages.
- Keep `PostRow` and `BlogItemTemplate` row classes/data attributes in sync; add a short comment linking them.
- `SearchField` renders its own `.visually-hidden` label, so `.controls label` styling is not needed.
- Keep the inline theme bootstrap in `BaseLayout` before body paint to avoid a flash of the wrong theme.
- Prefer domain-named helpers over a generic utility module.
- Scope latest-search row queries to `#post-list`.
- Comments explain non-obvious behavior only; do not restate code.
- Keep markup-only, CSS-only, and script-only changes separate when practical.

## Gotchas

- `public/articles/` and `public/icons/` are generated and gitignored. A cached build without a fetch cannot show stored article bodies or real icons.
- `PRD.md` and `audit/` are gitignored so `git status --short` stays clean; the completed refactor's artifacts were archived outside the repo and are not in the working tree.
- Audit scripts write under `audit/` only. `audit:shots` needs a running `astro preview`; `audit:verify --strict` is meaningful only after the blog routes exist.
- The cached snapshot can reference icons that no longer exist in `public/icons/`; a couple of 404s in a cached build are pre-existing data staleness, not a regression.
- Astro/Vite inlines the `global.css` `@import` chain into one bundled stylesheet; the order in `global.css` is the cascade order.
- The article sheet is a native modal dialog and must not push a history entry of its own.
- The mobile drawer is a navigation panel, not a page; it must not push history.
- Article HTML is sanitized twice: at build time and again in the browser before insertion.
- Inline `onerror="this.remove()"` is retained for now; CSP hardening is out of scope.
- Cloudflare serves only static files; the fetch script runs during build and needs no runtime bindings.
