# Tests

## Layers

- `tests/unit/` runs `node:test` against the TypeScript helpers in `src/lib/`.
- `tests/e2e/` is the Playwright smoke suite for the built static site. It exercises the same HTML,
  CSS, and browser modules that production serves, including `ClientRouter` navigation between an
  account home and its `/a/<account>/blog/<id>/` pages.

## Unit coverage

- The trimmed `preparePosts` latest-row model, including the absence of the feed `items` array.
- `prepareBlogItems` mapping, unsafe-link rejection, LCP promotion, and empty blogs.
- `highlightParts` matching (including normalized and tokenized queries) and the text-only fallback.
- Search keys and tokenized AND matching, canonical post ordering tie-breaks, and home LCP selection
  after render validation.
- Cloudflare `_redirects` generation (root/legacy redirects and canonical trailing-slash rules),
  sitemap/robots generation from the route model, blog share-image selection, and Blog JSON-LD.
- `blogItemsFromData` grouping and duplicate-feed merging.
- Account config parsing, account/blog/article path builders, sequential fetch policy, output writing,
  and the accounts snapshot guard.
- Fetch hardening: private-host image/media rejection, response/entry/article/icon size caps, icon
  outcome tallies, network/timeout error classification, `.env` inline comments and multiline values,
  snapshot-load remedy errors, and the seed overwrite warning.
- Reader image/structure guards: srcset/sizes/media/mime validation, lazy-source promotion, heading
  and landmark demotion, and cite URL validation.
- Per-article output: one JSON file per article keyed by URL hash, with build/browser digest parity.
- Thumbnail selection: tracking-pixel rejection and largest-declared-candidate wins.
- Cache tiers: the static `_headers` Cache-Control tiers (icons, article JSON, HTML) with the
  SVG-icon sandbox rule intact.
- Docs contracts: README/AGENTS/workflow assertions (quick start, secrets, CI verify scope and
  deploy gating, SHA-pinned actions, engine enforcement, Dependabot/SECURITY/CODEOWNERS,
  account-config contract).
- The `readSnapshot`/`readArticleBody` boundary guards and the default-account snapshot contract lock.
- Embed allowlisting: provider validation, YouTube nocookie rewriting, autoplay stripping, enforced
  sandbox/media attributes, and placeholder fallback in both sanitizers.
- Security headers: CSP hash collection and assembly, the analytics script and beacon origins allowed
  only in `script-src`/`connect-src`, `frame-src` derivation from the embed allowlist, the SVG-icon
  sandbox rule, and the static header contract.
- i18n helpers: locale detection and direction, message interpolation, CLDR plurals (including the
  home description and filtered-count boundaries), number and date formatting, path localization,
  and localized page descriptions.
- Content-language detection: dominant-script `lang` tagging for mixed-language blog/post content.
- Page models: account page models include the account name, blog-page metadata includes the blog and the account, and account home/blog paths cover every account in both locales.
- Design-token contrast: text tokens at WCAG AA 4.5:1 on every background and the search-input
  border at 3:1, computed from the `light-dark()` values in `tokens.css` for both themes.

## E2E coverage

- Initial latest-view render, snapshot counts, canonical metadata, and LCP thumbnail behavior.
- Account homes and blog routes: `/a/<account>/` and `/a/<account>/blog/<id>/` in both locales,
  per-account title/description/canonical, server-rendered items, the back link, unknown-ID 404s,
  and the retired `?blog=` and `/feeds/<id>.json` surfaces.
- The collection switcher: account list, current marker, bypass-free links, shared-blog targets
  with account-home fallback, keyboard and dismiss gestures, RTL placement, theme continuity, and
  no-JS operation.
- URL contract: `/` and `/ar/` redirect to the default account, legacy `/blog/<id>/` links redirect,
  and no account content is served at an unprefixed URL.
- Navigation: sidebar links, URL-derived `aria-current` set after the directory fragment is
  inserted, no full document reload, title and canonical updates, heading focus, browser Back, and
  the absence of a `?blog=` query.
- Lazy directory (#66): page HTML ships only the sidebar shell, one shared fragment per
  account + locale is fetched once (on load on wide screens, on first drawer intent on compact
  screens), the parsed list node is reused across navigations with its scroll position, a fragment
  failure links to the directory page, and the directory pages (`/a/<account>/blogs/`) server-render
  the full list and filter with JavaScript.
- Latest-post search: title/blog/host matching, multi-word tokenized matching, counts, empty state,
  clear button, Escape, `beforematch`, `<mark>` highlights (including normalized matches),
  `hidden="until-found"` rows, and image cleanup.
- Blog directory filtering by name and host, counts, empty state, Escape, selected-blog stability,
  and the reset that follows a navigation.
- Compact drawer: popover mode, focus movement, inert background, Escape/close/backdrop dismissal,
  focus return, resize cleanup, and the closed fixed drawer after navigation and browser Back.
- Sidebar scroll: the blog-list position survives navigation on wide and compact layouts.
- Theme: system preference, persistence, pre-paint bootstrap, `pageshow`, `storage` events, survival
  across a `ClientRouter` navigation, the stored theme during `astro:after-swap`, and media-scoped
  `theme-color` metas that follow explicit overrides.
- Article reader on the home and blog pages: stored-article loading, sanitization (including
  sandboxed allowlisted embeds and placeholder links for the rest), per-article JSON lookup by
  URL-key hash, fallback states (including the blank-article and truncation notices), close paths,
  modifier clicks, history behavior, and image cleanup.
- No-JavaScript fallback on wide and compact screens: the sidebar shell with its directory-page
  link, the complete server-rendered directory page, working links, the hidden compact toggle,
  hidden search/filter/theme controls, broken thumbnails degrading to the placeholder surface, the
  open account menu never covering the focused directory link, and the note that explains the
  unavailable search and reader. The same directory link stays reachable while the main bundle is
  loading, fails, or its sidebar init throws. Basic accessibility hooks on both pages.
- Accessibility: landmarks and labels on both pages, the skip-link landing clearing the sticky app
  bar, the drawer complementary/dialog roles on a neutral element, reduced-motion disabling of
  view and micro-transitions, and 44px coarse-pointer directory targets.
- Print: the open reader article paginates in full (PDF page count and end-of-article text),
  app chrome stays off the page, and dark themes still print on a light background.
- Long-list rendering: offscreen post rows and directory entries skip rendering via
  `content-visibility`, the home list scrolls to the bottom and back with a stable height, search
  filtering and `beforematch` reveal keep working, and the drawer still reveals a selected blog
  deep in the directory.
- Locales: English at `/a/<account>/`, Arabic at `/ar/a/<account>/`, `lang`/`dir`, translated labels,
  locale-prefixed links, the language switch across a `ClientRouter` navigation, Arabic plural counts
  and descriptions, mixed-language `lang` tagging, the Arabic font stack on English pages, the
  locale-correct footer font credit, and the RTL drawer and reader sitting flush with the viewport.
- Content Security Policy: the generated `dist/_headers` contract, theme/search/reader/drawer
  behavior under the injected CSP with zero violations, and broken-image removal without inline
  handlers.
- Routing/SEO surfaces: localized 404 pages with recovery links in both locales, the generated
  `sitemap.xml`/`robots.txt`, `_redirects` canonicalization rules, and `og:image`/twitter/Blog
  JSON-LD share metadata on blog pages.

Tests read the generated `src/data/accounts.json` through `tests/e2e/support.ts`. `pnpm run test:unit`
and every E2E entry point run `pnpm run seed` first, so expectations follow the deterministic demo
`personal`/`work` fixture rather than a locally fetched snapshot.

## Run

```sh
pnpm run typecheck          # astro check
pnpm run test:unit          # node:test unit suite
pnpm run test:e2e           # full Playwright suite
pnpm run test:e2e:parity    # every case not tagged @red
pnpm run test:e2e:red       # only cases tagged @red
```

The suites and the Playwright config are TypeScript. `tests/types/contracts.ts` holds compile-time
type assertions and is covered by the default type check.

The migration's phase-1 cases keep their `@red` tag as a frozen record. They all pass now, so
`test:e2e:red` is a regression check rather than a list of pending work. Do not add a new `@red` tag
unless a current PRD row owns it. Untagged cases are characterization tests and must pass at every
phase boundary.

Long migrations and large features use a maintainer-local `phased-work` agent skill. The skill
itself is not in this repository (a fresh clone has no `.opencode/` directory); what contributors
need is the lifecycle it drives, summarized here: the effort is scoped in a gitignored `PRD.md`
with an `audit/` workspace for evidence; work proceeds one sub-phase per session; behavior changes
are test-first — add the test tagged `@red`, confirm it fails for the expected reason, implement,
and keep the same test passing unedited; a `@red` tag may only be added while a current PRD row
owns it, and the tag stays as a frozen regression record after the phase lands; after the final
gate (full suite green), `PRD.md` and `audit/` are retired. A missing `PRD.md`/`audit/` workspace
simply means no phased effort is active.

The Playwright config builds with `pnpm run build:cached`, starts the preview server on port `4399`,
and reuses an existing server outside CI. Set `E2E_PORT` to use another port.

## Browser

The config prefers a system Chromium at `/usr/bin/chromium`, `/usr/bin/chromium-browser`, or
`/usr/bin/google-chrome`. If none exists, install the Playwright browser once:

```sh
pnpm exec playwright install chromium
```

## Artifacts

Failures write screenshots, traces, and the HTML report to `test-results/` and `playwright-report/`.
Both directories are gitignored.
