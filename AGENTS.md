# AGENTS.md

This file is the source of truth for AI agents working in this repository. Read it before changing code. `README.md` is intentionally a short human quick start; do not grow it into an implementation guide. Durable technical detail belongs here.

## Project overview

Webring Daily is a fully static Astro site that reads a self-hosted [Miniflux](https://miniflux.app/) instance and presents personal blogs as a reading room.

- Feeds are grouped by site hostname, so RSS/Atom/JSON variants and comment feeds for one site become one blog.
- The home page lists the latest story from each blog, with source avatar, excerpt, and optional thumbnail.
- Every blog has its own prerendered route, `/blog/<id>/`, listing its site link, representative feed URL, and the entries Miniflux has stored.
- The interface ships in English at `/` and Arabic at `/ar/`, with matching `/ar/blog/<id>/` pages. Arabic renders right-to-left.
- Selecting a post opens the stored article in a same-page reading sheet, with a link to the original.
- Astro's `ClientRouter` keeps navigation between the home and blog pages from reloading the document. Theme and drawer behavior stay vanilla; the latest list and article reader are Svelte islands.
- The interface is localized: UI copy comes from per-locale catalogs and blog names, titles, descriptions, and feed content are shown as published and may be in other languages.
- The site is hosted on Cloudflare Workers as static assets. Production URL: `https://webring-daily.mashrafdev.workers.dev/`.

## Stack and runtime

- Astro `7.4.13`, `output: 'static'`, no Astro adapter. `i18n` config lists `en` (default) and `ar` with `prefixDefaultLocale: false`.
- Svelte 5 through `@astrojs/svelte` `9.1.6`; only stateful UI is an island.
- Node.js `>=22.23.4`; `.nvmrc` pins `22.23.5`.
- Strict TypeScript modules and Svelte 5 runes. No hand-written client router, no state library.
- Playwright for end-to-end tests and `node --test` for pure helpers.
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
npm run test:unit         # node:test unit suite for src/lib helpers
npm run test:e2e          # full Playwright suite (builds cached site + preview)
npm run test:e2e:red      # only cases tagged @red (frozen migration cases; all pass)
npm run test:e2e:parity   # every case not tagged @red
npm run test:e2e:headed
npm run test:e2e:ui
npm run test:e2e:report
npm run typecheck         # astro check + svelte-check; must report zero errors
```

Long migrations and large features use the local `phased-work` skill. Scaffold the plan and evidence with `node .opencode/skills/phased-work/scripts/scaffold.mjs`; that adds `PRD.md`, `audit/`, and the `audit:measure`, `audit:inventory`, `audit:shots`, and `audit:verify` scripts. The skill's retire script removes them again when the effort closes.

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
- Shared snapshot, row, and page-model contracts live in `src/lib/types.ts`; narrow types stay next
  to their module. Astro components declare `interface Props`; Svelte components use
  `<script lang="ts">` and typed `$props()`.
- `npm run typecheck` is `astro check && svelte-check --tsconfig ./tsconfig.json` and must report
  zero errors. CI runs it before `build`.
- Use only erasable syntax: no enums, namespaces, or parameter properties. No `any` in exported
  signatures; narrow boundary data with guards instead of casts.
- Exceptions: the inline `applyBootState()` script in `BaseLayout.astro` stays `is:inline`
  JavaScript, and `.opencode/skills/**` stays `.mjs` agent tooling outside the product type check.
- `node --check` covers the remaining `.mjs` tooling; use `npm run typecheck` for `.ts` files.

## Environment and secrets

Local `.env`:

```sh
MINIFLUX_SERVER=https://rss.example.com
MINIFLUX_TOKEN=your-miniflux-api-token
```

- `.env` is gitignored and read only by `scripts/fetch-feeds.ts`; it is never bundled.
- GitHub Actions needs `MINIFLUX_SERVER`, `MINIFLUX_TOKEN`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID` as repository secrets.
- `CLOUDFLARE_API_TOKEN` should come from the **Edit Cloudflare Workers** template and be scoped to the owning account.
- On a new Cloudflare account, register a `workers.dev` subdomain once before the first deploy.
- The production URL is hardcoded in `astro.config.ts` for canonical and Open Graph URLs. Update it if a custom domain is attached.

## Current state

The route and island migration is complete. Blogs are prerendered pages instead of a `?blog=` query view, the hand-written browser router and feed loader are gone, and the only hydrated components are `LatestView.svelte` and `ArticleReader.svelte`. `main.ts` is now the small entry point for the vanilla theme and drawer modules, re-armed after each `ClientRouter` navigation. The final cleanup pass removed the legacy view shell, feed endpoints, and dead CSS.

Phase 7 closed the swap-state defects: `BaseLayout` re-applies the boot state (`js` and a stored theme) on `astro:after-swap`, `sidebar.ts` saves and restores the blog-list scroll, and the compact no-JS layout no longer shows a dead drawer toggle.

The migration's `PRD.md` and `audit/` workspace were retired after the Phase 7 sign-off. The reusable process now lives in `.opencode/skills/phased-work/`; a new effort scaffolds its own local plan and evidence with that skill.

The strict TypeScript migration is complete against the same behavior contracts: every authored
product, build, and test module is `.ts`, `npm run typecheck` reports zero errors, and CI runs the
check before `build`. The only plain JavaScript left is the inline `applyBootState()` script and the
`.opencode/skills/**` tooling. The effort's local `PRD.md` and `audit/` are gitignored and are
retired at sign-off.

Localization is in place for English and Arabic. `/` and `/blog/<id>/` render English; `/ar/` and
`/ar/blog/<id>/` render Arabic. Both locales share `HomePage.astro` and `BlogPage.astro`, so page
markup exists once. `BaseLayout` sets `lang`/`dir` and derives canonical plus `hreflang` alternates
from a locale-neutral path. The app bar carries a language switch to the alternate locale.

| Path | Role |
|---|---|
| `src/layouts/BaseLayout.astro` | Document shell: doctype, `<html lang dir>`, charset/viewport/text-scale/color-scheme meta, inline `applyBootState()` before paint and again on `astro:after-swap`, title, description, canonical, `hreflang` alternates and `og:locale`, Font preload (English only), `<ClientRouter />`, and the single `../styles/global.css` import. Props: `title`, `description`, `locale`, `path` (locale-neutral, such as `/blog/example/`). |
| `src/pages/index.astro` | English home route: a thin wrapper rendering `<HomePage locale="en" data={readSnapshot(data)} />`. |
| `src/pages/blog/[id].astro` | English blog route: `getStaticPaths = () => blogStaticPaths('en')`, then `<BlogPage locale="en" />`. |
| `src/pages/ar/index.astro` | Arabic home route: `<HomePage locale="ar" />`. |
| `src/pages/ar/blog/[id].astro` | Arabic blog route: `blogStaticPaths('ar')` and `<BlogPage locale="ar" />`. |
| `src/components/HomePage.astro` | Shared home page: `buildPageModel(data, locale)` plus `AppBar`, `BlogSidebar`, `LatestView`, `SiteFooter`, `ArticleReader`, and the processed `<script>` that imports `../scripts/main.ts`. |
| `src/components/BlogPage.astro` | Shared blog page: localized title/description, read snapshot for the directory and generated label, sidebar with `selectedId`, `BlogView` with server-rendered rows, the reader island, and the `main.ts` import. |
| `src/components/Icon.astro` | Shared inline SVG set: `book`, `menu`, `sun`, `moon`, `search`, `close`, `arrow-up-right`, `globe`, `back`. Props: `name`, `class?`, `strokeWidth?` (default `1.7`). |
| `src/components/SearchField.astro` | Visually hidden label plus `.search-field` wrapper and search input. Props: `id`, `label`, `placeholder`, `controls`, `name?`, `compact?`, `class?`. |
| `src/components/AppBar.astro` | Brand, updated status, language switch to the alternate locale, sidebar toggle, theme toggle. Props: `generatedLabel`, `locale`, `path`. |
| `src/components/BlogSidebar.astro` | Blog filter, blog list with icons and UTC today badges, close button, legend, no-JS note. Renders locale-prefixed `/blog/<id>/` links and `aria-current` from `selectedId`. Props: `blogs`, `locale`, `selectedId?`. |
| `src/components/LatestView.svelte` | Home island: stream head, search field, locale-aware count, clear button, post list with `<mark>` highlights, `hidden="until-found"` rows, empty state, `beforematch` handling, IME handling, and row image cleanup. Mounted with `client:idle`. Props: `posts`, `locale`. |
| `src/components/PostRow.svelte` | The single row component. `variant="latest"` includes the source avatar, name, and date; `variant="blog"` shows only the date. Post text carries `dir="auto"` so mixed-language content renders correctly. Renders server-only on blog pages; use inside the `LatestView` island on the home page. Props: `post`, `variant?`, `hidden?`, `highlight?`. |
| `src/components/ArticleReader.svelte` | Reader island: modal dialog, delegated row click, `/articles/<id>.json` loading and caching, sanitizing, localized chrome and fallback states, image removal, pointer light-dismiss fallback, and focus return. Mounted with `client:idle` on both pages. Props: `locale`. |
| `src/components/BlogView.astro` | Blog header, site/feed links, localized item count, server-rendered rows, empty state. Props: `blog`, `rows`, `locale`. |
| `src/components/SiteFooter.astro` | Footer brand, note, credit. Props: `generatedLabel`, `locale`. |
| `src/styles/global.css` | Import entry for the area CSS files, in fixed order: tokens, base, app-bar, sidebar, stream, blog-detail, reader, footer. |
| `src/styles/tokens.css` | `:root` variables, contrast token overrides, color-scheme meta overrides, the `--font-ui` font stack, Arabic font/typography overrides, and `::selection`. |
| `src/styles/base.css` | Reset, `body`, links, form controls, `.visually-hidden`, skip link, focus styles, `.eyebrow`, page shell, `.button*`, `.search-field*`, pointer and forced-colors rules. |
| `src/styles/app-bar.css` | App bar, brand, actions, status, language switch, theme-toggle label visibility, app-bar responsive rules. |
| `src/styles/sidebar.css` | Sidebar, blog nav/list/link, icons, today badge, empty state, drawer, sidebar toggle/close, drawer motion with an RTL slide direction. |
| `src/styles/stream.css` | Stream head, filter controls, list, rows, avatars, thumbnails, `<mark>` styling, empty state, container/mobile row rules, mirrored RTL row arrow. |
| `src/styles/blog-detail.css` | Detail toolbar, blog header, meta pills, status row, mirrored RTL back icon. |
| `src/styles/reader.css` | Reader dialog/panel/header/body/state/footer, RTL slide direction, mobile and reduced-motion reader rules. |
| `src/styles/footer.css` | Site footer and footer credit. |
| `src/lib/blogs.ts` | `getBlogEntries(data)` normalizes the blog directory, merges duplicate site URLs, creates stable IDs, sorts by newest post, and computes UTC today counts. `blogItemsFromData(data)` groups stored entries per blog, merges duplicate feeds, deduplicates by URL, and sorts newest first. Also exports `createBlogIndex(blogs)`. |
| `src/lib/boundaries.ts` | `readSnapshot(value)` and `readArticleItems(value)` narrow the committed JSON snapshot and the fetched article file; malformed records fall back to empty arrays/maps instead of casting. |
| `src/lib/dates.ts` | `formatPostDate(iso, locale = 'en')` and `formatGeneratedDate(iso, locale = 'en')` with cached UTC `Intl.DateTimeFormat` instances. |
| `src/lib/urls.ts` | `safeHttpUrl`, `siteKeyOf`, `hostOf`, `urlKey` URL helpers. |
| `src/lib/search.ts` | `toSearchKey(value)` and `initialOf(value)`. |
| `src/lib/highlight.ts` | `highlightParts(text, needle)` splits text into plain and matched parts for `<mark>` rendering. |
| `src/lib/i18n.ts` | Locale contract and formatting: `Locale`/`Direction`/`LocaleInfo`, `DEFAULT_LOCALE`, `LOCALES`, `LOCALE_INFO`, `isLocale`, `localeOf`, `dirOf`, `formatNumber`, `t`, `tn`, `localizePath`, `stripLocale`, `normalizePath`. |
| `src/lib/locales/en.ts` | English catalog and the source of truth for `MessageKey`; plural keys use CLDR suffixes (`.zero`, `.one`, `.few`, `.many`, `.other`). |
| `src/lib/locales/ar.ts` | Arabic catalog implementing every `MessageKey`, including the `.zero`/`.two` Arabic plural forms. |
| `src/lib/blog-pages.ts` | `blogStaticPaths(locale)` builds the `{ params, props }` list for a locale, preparing localized rows for every blog. |
| `src/lib/posts.ts` | `findLcpIndex(posts)`, `preparePosts(posts, blogIndex, lcpIndex, locale = 'en')` for the explicit latest-row model, and `prepareBlogItems(items, blog, locale = 'en')` for blog-page rows. |
| `src/lib/page.ts` | `buildPageModel(data, locale = 'en')`: returns `{ posts, blogs, description, generatedLabel }` with localized copy and dates. |
| `src/scripts/main.ts` | Single browser entry point: initializes theme then drawer, runs on load and `astro:page-load`, and is idempotent per body. |
| `src/scripts/theme.ts` | Delegated theme toggle, `localStorage` override, system preference fallback, `storage`/`pageshow` sync. |
| `src/scripts/sidebar.ts` | Blog filter, compact popover drawer, inert background, reveal of the server-rendered selected link, close-on-swap, and blog-list scroll save/restore across swaps. Reads the locale from `<html lang>` for labels and counts. |
| `src/scripts/reader-sanitize.ts` | Browser-only allowlist sanitizer and URL checks for stored article HTML. |
| `src/data/posts.json` | Committed Miniflux snapshot; initial render and source for `build:cached`. |
| `scripts/fetch-feeds.ts` | Miniflux client, site grouping, icon writing, article sanitizing, entry normalization. |
| `src/assets/fonts/` | Locally served IBM Plex Mono files registered in `astro.config.ts`. |
| `public/_headers` | Cloudflare cache policy copied into `dist/`. |
| `wrangler.jsonc` | Worker name, compatibility date, static asset directory. |
| `playwright.config.ts` | Builds cached site, starts preview on port `4399`, prefers system Chromium. |
| `tests/unit/` | `node:test` cases for the pure `src/lib/` helpers. |
| `tests/e2e/` | Playwright smoke suite for the built static site. |
| `.github/workflows/daily.yml` | Scheduled and push-triggered build and Cloudflare deploy. |
| `.opencode/skills/phased-work/` | Local project skill for long migrations and features: `scaffold.mjs`/`retire.mjs`, PRD and audit templates, the `LOOP.md` prompt, and the audit tools copied into `audit/tools/`. |

Generated and gitignored: `public/icons/`, `public/articles/`, `dist/`, `.astro/`, `.wrangler/`, test artifacts. `src/data/posts.json` is the only fetched content committed to git.

## Architecture

The current structure is:

```text
src/
  layouts/BaseLayout.astro
  components/
    AppBar.astro
    ArticleReader.svelte
    BlogPage.astro
    BlogSidebar.astro
    BlogView.astro
    HomePage.astro
    Icon.astro
    LatestView.svelte
    PostRow.svelte
    SearchField.astro
    SiteFooter.astro
  lib/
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
    main.ts
    reader-sanitize.ts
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
    index.astro            # English home
    blog/[id].astro        # English blog routes
    ar/
      index.astro          # Arabic home
      blog/[id].astro      # Arabic blog routes
```

Structure rules:

- Page files stay at most 150 lines, with no `<style>` block and no feature JavaScript beyond island directives and the `main.ts` import. Locale routes are thin wrappers over the shared page components.
- Components have one responsibility. Astro components stay under ~200 lines; a Svelte island may reach ~350 lines while it owns a single interaction.
- Script modules stay under ~350 lines, CSS files under ~350, helper files under ~200.
- Global area-based CSS is intentional: selectors cross component boundaries and client-inserted rows/article HTML must be styled.
- One browser entry point, `src/scripts/main.ts`. It runs `initTheme()` then `initSidebar()` on first load and on `astro:page-load`, guarded by a `WeakSet` of initialized bodies.
- Blog pages render `PostRow.svelte` without a client directive so rows cost zero JavaScript. Only `LatestView.svelte` and `ArticleReader.svelte` hydrate, both with `client:idle`.
- Theme and drawer stay vanilla by decision: the toggle is cheap to keep as a delegated document listener, and the drawer's imperative popover/`inert`/focus behavior is a poor island fit.
- Named exports only. Browser modules export an `init...()` function. No generic `utils.js`.
- UI copy goes through `t()`/`tn()` with a `MessageKey`; never hardcode interface text in a component, page, or browser module. User content (blog names, titles, excerpts, article HTML) stays as published and uses `dir="auto"` where it can be a different direction from the page.
- Write direction-dependent CSS with logical properties. Use `:root[dir='rtl']` overrides only for mirrored transforms and icons.
- Do not add runtime dependencies, a hand-written client router, or a state library. TypeScript
  compiler and checker packages are build-time tooling from Phase 1A and never ship in the bundle.

## Data flow

```text
src/data/posts.json
        |
        +--> lib/page.ts: buildPageModel(data, locale)
        |          |
        |          +--> posts[] ----------> HomePage.astro -> LatestView.svelte (client:idle) -> PostRow
        |          +--> blogs[] ----------> BlogSidebar
        |          +--> description ------> BaseLayout
        |          +--> generatedLabel ---> AppBar / SiteFooter
        |
        +--> lib/blogs.ts: blogItemsFromData(data)
                   |
                   +--> lib/blog-pages.ts: blogStaticPaths(locale)
                              |
                              +--> lib/posts.ts: prepareBlogItems(items, blog, locale)
                                         |
                                         +--> blog/[id].astro -> BlogPage.astro -> BlogView.astro -> PostRow.svelte (SSR)
                                                             -> ArticleReader.svelte (client:idle)

Locale catalogs:
lib/locales/en.ts + ar.ts -> lib/i18n.ts: t()/tn()/formatNumber()/localizePath()
        used by pages, components, and scripts/sidebar.ts

Browser:
main.ts -> theme.ts
        -> sidebar.ts
ArticleReader.svelte -> reader-sanitize.ts
                     -> fetch /articles/<id>.json
```

The server renders every list. There is no feed JSON endpoint and no client-side blog renderer. Both locale trees preload the same data and pass a `locale` prop down. `ClientRouter` swaps `<body>` and `<html>` attributes while keeping the document and script; `astro:page-load` re-runs the vanilla initializers against the new DOM. Do not change the snapshot shape or data-fetching model as part of routine work.

## Helper API contracts

| Function | Contract |
|---|---|
| `formatPostDate(iso, locale = 'en')` | Validates a `YYYY-MM-DD` UTC date; returns `''` for invalid input. English keeps `Dec 1, 2026`. |
| `formatGeneratedDate(iso, locale = 'en')` | Returns `''` for an invalid date. |
| `localeOf(value)` | Maps a document `lang` value such as `ar` or `ar-EG` to a supported `Locale`; unknown values fall back to `en`. |
| `dirOf(locale)` | `rtl` for Arabic, `ltr` otherwise. |
| `t(locale, key, values?)` | Replaces `{name}` placeholders; unknown placeholders stay literal. |
| `tn(locale, key, count, values?)` | Selects the CLDR plural variant (`key.zero`…`key.other`), formats `count` for the locale, and falls back to `.other` when a variant is missing. |
| `formatNumber(locale, value)` | Cached `Intl.NumberFormat`; English uses `en-US` grouping. |
| `localizePath(locale, path)` | Prefixes a locale-neutral root-relative path: `/blog/x/` becomes `/ar/blog/x/` for Arabic. |
| `stripLocale(path)` | Removes any non-default locale prefix so the path can be localized again. |
| `normalizePath(path)` | Ensures a leading and trailing slash, leaving `/` alone. |
| `safeHttpUrl(value, base?)` | Returns an absolute `http:`/`https:` URL or `''`. Never `javascript:` or `data:`. |
| `siteKeyOf(value)` | Trims, removes trailing slashes, lowercases. |
| `hostOf(value)` | Hostname without leading `www.`, lowercased, or `''`. |
| `urlKey(value, base?)` | Absolute URL without the hash; used for article lookup. Browser callers pass `document.baseURI` so relative URLs resolve as before. |
| `toSearchKey(value)` | NFD-normalizes, strips diacritics, lowercases, collapses whitespace. |
| `initialOf(value)` | First Unicode code point uppercased, or `'?'`. |
| `createBlogIndex(blogs)` | `{ byId, idForPost }` using site/feed URL matching rules. |
| `blogItemsFromData(data)` | `Map<blogId, items[]>`: merges feeds for one site, deduplicates by URL, newest first. |
| `findLcpIndex(posts)` | First image index only when within the first six posts; otherwise `-1`. |
| `preparePosts(posts, blogIndex, lcpIndex, locale = 'en')` | Returns an explicit latest-row model: `blogId`, `title`, `postUrl`, `date`, `dateLabel`, `desc`, `imageUrl`, `siteHref`, `sourceName`, `sourceInitial`, `sourceIcon`, `isLcp`. Never spreads the feed's `items` array. |
| `prepareBlogItems(items, blog, locale = 'en')` | Returns blog-row fields (`blogId`, `title`, `postUrl`, `date`, `dateLabel`, `desc`, `imageUrl`, `isLcp`), drops entries whose link is not a safe `http(s)` URL, and applies the same LCP rule. |
| `blogStaticPaths(locale)` | Returns `{ params: { id }, props: { blog, rows } }` for every blog with localized rows. |
| `highlightParts(text, needle)` | Returns `{ text, match }` parts; literal, case-insensitive matching; one plain part when there is no query or no match. |
| `buildPageModel(data, locale = 'en')` | Returns `{ posts, blogs, description, generatedLabel }`. |
| `readSnapshot(value)` | Narrows parsed `src/data/posts.json`; missing or malformed records fall back to `''`/`[]`. |
| `readArticleItems(value)` | Narrows a fetched `/articles/<id>.json` body to a `Map<url, html>`; non-string bodies are dropped. |

Keep the existing description text and LCP rule unchanged: promote only the first image when it is within the first six posts; all other thumbnails stay `loading="lazy"`.

## DOM contract

These hooks are the contract between markup and browser behavior. Rename or remove them only together with the owning module and its tests.

| Owner | Required hooks |
|---|---|
| Theme | `#theme-toggle`, `meta[name="color-scheme"]`, `localStorage['webring-daily-theme']`, `.theme-toggle .label-light`, `.theme-toggle .label-dark` |
| Locale | `html[lang]`, `html[dir]`, `#lang-switch`, `.lang-switch-text` |
| Latest search | `#q`, `#post-list`, `#count`, `#empty-state`, `#clear-search`, `.row`, `a.title`, `.row-source-name`, `.meta a`, `mark` |
| Sidebar | `#blog-sidebar`, `#sidebar-toggle`, `.sidebar-toggle-text`, `#sidebar-close`, `#blog-filter`, `#blog-count`, `#blog-list`, `#blog-list-empty`, `.blog-nav`, `.blog-link[data-blog-id]`, `.blog-link[aria-current="true"]`, `li[data-blog-key]`, `data-blog-title`, `data-site-url` |
| Home view | `#latest-view`, `#latest-heading`, `#post-list` |
| Blog view | `#blog-view`, `#blog-title`, `#blog-site-link`, `#blog-feed-link`, `#blog-status-text`, `#blog-items`, `#back-to-latest`, `.empty-state` |
| Rows | `.row[data-blog-id]`, `a.title`, `.meta`, `.meta time`, `.desc`, `.thumb`, `.row-source-name`, `.row-avatar`, `.row-avatar-img`, `.row-avatar-initial`, `.row-arrow` |
| Reader | `#reader`, `#reader-title`, `#reader-meta`, `#reader-body`, `#reader-status`, `#reader-original`, `#reader-close` |
| Layout | `#main-content`, `#blogs-heading`, `.page`, `.layout`, `.main-content` |

## Behavior contract

The site currently guarantees:

- The initial render is the latest list at `/`. Every blog has a prerendered `/blog/<id>/` page; unknown IDs return 404.
- `/ar/` and `/ar/blog/<id>/` mirror every English route. Arabic pages set `lang="ar"` and `dir="rtl"`; English pages set `lang="en"` and `dir="ltr"`.
- Every page emits a self-canonical URL plus `hreflang` alternates for `en`, `ar`, and `x-default` (English), and `og:locale`/`og:locale:alternate`.
- The app bar's language switch links to the same route in the other locale, shows that locale's native name, and preserves the current blog page. A `ClientRouter` swap updates `lang`/`dir` without a document reload.
- Dates, counts, and generated labels use `Intl` for the page locale. Counts use CLDR plural categories: English keeps `0 posts`, Arabic uses `لا مقالات` for zero and its dual/few/many forms.
- The sidebar links to locale-prefixed `/blog/<id>/` and the current blog's link is marked `aria-current="true"` in the server HTML.
- `ClientRouter` navigation from home to a blog keeps the document shell, updates the title and canonical, and focuses the blog heading. Browser Back returns to the latest list.
- No navigation produces a `?blog=` parameter. The `?blog=` view and `/feeds/<id>.json` endpoints are retired with no redirect shim.
- Blog items are server-rendered from `src/data/posts.json`; there is no feed loading, caching, or error state in the browser. Blogs without stored items show the empty state.
- Latest search filters by title and blog name, updates the count, toggles the clear button, and clears on `Escape`.
- Matches are wrapped in `<mark>`; clearing the query removes them.
- Non-matching rows stay mounted with `hidden="until-found"` where supported. `beforematch` clears the search when find-in-page reaches a hidden row.
- Blog filter searches blog names and hosts without changing the selected blog. The filter resets on navigation because the sidebar is re-rendered.
- On compact screens the sidebar becomes a manual popover drawer with inert background, `Escape`/backdrop close, and focus return. In RTL it slides in from the right (inline-start).
- The compact drawer stays closed and fixed after choosing a blog and after browser Back; `html.js` and an explicit theme are restored during the swap, before `astro:page-load`.
- In RTL the reader slides in from the left (inline-end), and the row arrow, back icon, and original-article arrow are mirrored.
- The blog-list scroll position survives navigation on wide and compact layouts.
- Article rows open the reader only when the row has a blog ID and a safe URL. Modifier-clicks, middle-clicks, and "open in new tab" go directly to the original post.
- The reader loads `/articles/<id>.json`, looks up by URL without the hash, sanitizes HTML before insertion, and falls back to summary + original link when the full article is unavailable.
- Opening or closing the reader does not push a history entry, and closing returns focus to the triggering row.
- Theme follows system preference by default, persists an explicit override, updates the `color-scheme` meta tag, and survives a `ClientRouter` navigation. `pageshow` and `storage` keep it in sync.
- No-JS users still see the latest list, the static sidebar with working locale-prefixed `/blog/<id>/` and post links, and full blog pages with a back link. On compact screens there is no drawer toggle, and the note says search and the reading sheet are unavailable.
- Broken images are removed from rows and reader content.

## Feed and asset pipeline

- `scripts/fetch-feeds.ts` calls `GET /v1/feeds`, then `GET /v1/feeds/<id>/entries` per subscription.
- Feeds sharing a site hostname are merged; entries duplicated across feeds are deduplicated by URL.
- Each feed request asks for up to 100 entries; each blog keeps up to 200 merged items.
- Sites with no stored entries are omitted. Failed feeds are logged; the build stops only if Miniflux returns no entries at all.
- Descriptions and images come from stored HTML content and enclosures. Images load from original sites and are removed on error.
- Article bodies are sanitized at build time into `public/articles/<blog-id>.json`, keyed by canonical URL. The reader fetches only the selected blog's file, caches it in memory, and sanitizes again before inserting.
- Blog pages get their entry lists through `blogStaticPaths(locale)` at build time; no per-blog feed file is emitted.
- Sidebar icons come from Miniflux's cached feed icons and are written to `public/icons/`. Blogs without a usable icon show a letter badge.
- `src/data/posts.json` is the committed initial snapshot. CI fetches fresh content, deploys the output, and does not commit fetched content back.
- `build:cached` without a prior fetch still renders, but article bodies and generated icons are unavailable; the reader falls back to summary + original link.

## Testing requirements

- `tests/unit/` uses `node --test` for pure helper behavior: the trimmed `preparePosts` model, `prepareBlogItems`, `highlightParts`, `blogItemsFromData`, and the i18n helpers (`localeOf`, `dirOf`, `t`, `tn`, `formatNumber`, `localizePath`, `stripLocale`, `normalizePath`, localized dates).
- `tests/e2e/` uses Playwright against the built site and covers routes, navigation, search, blog filter, drawer, reader, theme, no-JS, accessibility hooks, both locales, and RTL drawer behavior.
- The migration's phase-1 cases keep their `@red` tag as a frozen record. They all pass now; `npm run test:e2e:red` is a regression check, not a to-do list. Do not add a new `@red` tag without a current PRD row that owns it.
- `npm run test:e2e:parity` runs every untagged characterization case. Together with the red-tagged cases it makes the full suite.

### Test-first workflow

Phased work uses the local `phased-work` skill, which scaffolds `PRD.md` and `audit/` and runs one sub-phase per session through `audit/LOOP.md`:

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
- Run `npm run test:unit`, `npm run test:e2e`, `npm run build:cached`, `node --check` on changed plain JS/`.mjs`, and `git diff --check` after behavior-affecting work.
- Do not mark a phase complete while tests fail.
- The E2E config builds the cached site, starts `astro preview` on `4399` (override with `E2E_PORT`), and reuses an existing server outside CI.
- It prefers `/usr/bin/chromium`, `/usr/bin/chromium-browser`, or `/usr/bin/google-chrome`; otherwise run `npx playwright install chromium` once.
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

- Preserve existing markup, URLs, styling, accessibility behavior, and client-side behavior unless a change is intentional and covered by tests.
- Add the failing test before the implementation for any behavior change. Tag it `@red` only while a PRD phase owns it.
- Move CSS rules verbatim when relocating them. Do not restyle while moving.
- Use area-based global CSS, not scoped component CSS, because server- and client-inserted DOM must be covered.
- CSS lives in `src/styles/` and is imported once through `global.css`; keep the fixed import order and do not add `<style>` blocks to pages.
- Use `PostRow.svelte` for every post row. `variant="latest"` shows the source line; `variant="blog"` omits it and shows only the date.
- `SearchField` renders its own `.visually-hidden` label, so `.controls label` styling is not needed.
- Keep the inline boot state (`js` class and stored theme) in `BaseLayout` before body paint and re-registered for `astro:after-swap`; it closes the flash window without waiting for `theme.ts`.
- Selection is server-rendered from the URL (`aria-current`), never mirrored in client state.
- Bind document-level listeners once. Read the current nodes from module state, because `ClientRouter` replaces `<body>`.
- Keep per-page initialization idempotent. `main.ts` marks initialized bodies in a `WeakSet`.
- Prefer domain-named helpers over a generic utility module.
- Add new UI copy to `src/lib/locales/en.ts` first; it defines `MessageKey`. Add the same key to every other catalog, using CLDR plural suffixes for counted messages. Components and browser modules call `t()`/`tn()`, never a literal interface string.
- Pass `locale` explicitly through props and helper arguments. Only `sidebar.ts` reads it from `document.documentElement.lang`, because it runs against swapped DOM.
- Keep route props such as `path` locale-neutral (`/blog/<id>/`) and prefix at render time with `localizePath`. Do not build `/ar/` URLs by hand.
- Put `dir="auto"` on user content (titles, blog names, excerpts, reader body) so an English post on an Arabic page still renders correctly.
- Write layout CSS with logical properties. Add `:root[dir='rtl']` rules only for mirrored transforms and directional icons.
- Scope latest-search row queries to `#post-list`.
- Comments explain non-obvious behavior only; do not restate code.
- Keep markup-only, CSS-only, and script-only changes separate when practical.

## Gotchas

- `public/articles/` and `public/icons/` are generated and gitignored. A cached build without a fetch cannot show stored article bodies or real icons.
- `PRD.md` and `audit/` exist only during a phased effort. They are gitignored, scaffolded by `.opencode/skills/phased-work/`, and deleted at retirement. A missing workspace is normal, not a bug.
- While an effort is active, audit scripts write under `audit/` only. `audit:shots` needs a running `astro preview`; `audit:verify --strict` expects the prerendered blog routes.
- The cached snapshot can reference icons that no longer exist in `public/icons/`; a couple of 404s in a cached build are pre-existing data staleness, not a regression.
- Astro/Vite inlines the `global.css` `@import` chain into one bundled stylesheet; the order in `global.css` is the cascade order.
- The article sheet is a native modal dialog and must not push a history entry of its own.
- The mobile drawer is a navigation panel, not a page; it must not push history.
- Article HTML is sanitized twice: at build time and again in the browser before insertion.
- `ClientRouter` keeps the document but swaps `<body>`, so module-level references to sidebar/toggle/filter nodes must be refreshed in `initSidebar()`; the document listeners stay bound once. `lang`/`dir` come from the swapped document, which is why `sidebar.ts` reads the locale after `astro:page-load`.
- `ClientRouter` also replaces `<html>` attributes and head elements during a swap: the runtime `js` class and a mutated `color-scheme` meta are lost, which is why `applyBootState()` runs on `astro:after-swap`.
- `.blog-nav` is inside the swapped `<body>`, so its scroll resets to 0. `sidebar.ts` saves it on `astro:before-swap` and restores it on `astro:after-swap`; compact restore waits for `showPopover()` because scroll assignments are ignored while the sidebar is `display: none`.
- The compact drawer toggle is revealed only under `.js`. Without JavaScript the static sidebar is shown instead, and the inert filter inputs remain with the noscript note explaining that search is unavailable.
- Playwright's text matcher skips `NOSCRIPT` roots, so a no-JS note assertion must target the inner paragraph (`.sidebar noscript p`), not the `noscript` element.
- Svelte strips event attributes from SSR output. `PostRow.svelte` builds the avatar and thumbnail `<img>` tags as escaped raw HTML so the inline `onerror="this.remove()"` survives on server-rendered rows.
- `hidden="until-found"` is feature-detected through `onbeforematch`; browsers without it get a plain hidden attribute.
- The reader uses `closedby="any"` where supported and a pointerdown/pointerup fallback elsewhere, so text selection dragged onto the backdrop does not dismiss it.
- Inline `onerror="this.remove()"` is retained for now; CSP hardening is out of scope.
- Cloudflare serves only static files; the fetch script runs during build and needs no runtime bindings.
- The English catalog is the message-key source of truth. `ar.ts` uses `satisfies Record<MessageKey, string>`, so a new English key without an Arabic translation fails `npm run typecheck`.
- English zero uses the `.other` variant to keep the existing `0 posts` copy; Arabic uses its own `.zero` (no numeral) and `.two` forms. `tn()` falls back to `.other` when a locale lacks a category.
- This Node/ICU build resolves `ar` to Latin digits, so do not assert Arabic-Indic numerals in tests. Dates and numbers still use locale month names and grouping.
- The Arabic font stack lives in `--font-ui` under `:root[lang='ar']` because IBM Plex Mono has no Arabic glyphs. Arabic also drops uppercase/letter-spacing on eyebrows and brand tags, since both break joining.
- Locale routes are real static pages (`src/pages/**`), not Astro middleware rewrites. The `i18n` config documents the locales and keeps `prefixDefaultLocale: false` aligned with the file layout.
- `BaseLayout` accepts a locale-neutral `path` and applies `stripLocale`/`normalizePath` before localizing; passing an already-prefixed path would otherwise double-prefix the canonical or alternates.
