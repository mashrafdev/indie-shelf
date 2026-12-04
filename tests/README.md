# Tests

## Layers

- `tests/unit/` runs `node:test` against the plain-JS helpers in `src/lib/`.
- `tests/e2e/` is the Playwright smoke suite for the built static site. It exercises the same HTML,
  CSS, and browser modules that production serves, including the `ClientRouter` navigation between
  the latest view and `/blog/<id>/` pages.

## E2E coverage

- Initial latest-view render, snapshot counts, canonical metadata, and LCP thumbnail behavior.
- Blog routes: a prerendered `/blog/<id>/` page per blog, per-blog title/description/canonical,
  server-rendered items, the back link, unknown-ID 404s, and the retired `?blog=` and
  `/feeds/<id>.json` surfaces.
- Navigation: sidebar links, server-rendered `aria-current`, no full document reload, title and
  canonical updates, heading focus, browser Back, and the absence of a `?blog=` query.
- Latest-post search: title/blog matching, counts, empty state, clear button, Escape, `beforematch`,
  highlights, and image cleanup.
- Blog directory filtering by name and host, counts, empty state, Escape, and selected-blog
  stability.
- Compact drawer: popover mode, focus movement, inert background, Escape/close/backdrop dismissal,
  focus return, and resize cleanup.
- Article reader on the home and blog pages: stored-article loading, sanitization, URL-hash lookup,
  fallback states, close paths, modifier clicks, and image cleanup.
- Theme: system preference, persistence, pre-paint bootstrap, `pageshow`, `storage` events, and
  survival across a `ClientRouter` navigation.
- No-JavaScript fallback and basic accessibility hooks.

Tests read `src/data/posts.json` through `tests/e2e/support.js`, so expectations follow the
committed snapshot.

## Run

```sh
npm run test:unit          # node:test unit suite
npm run test:e2e           # full Playwright suite
npm run test:e2e:parity    # every case not tagged @red
npm run test:e2e:red       # only cases tagged @red
```

A case tagged `@red` belongs to a phase that has not landed yet; the tag is removed once the owning
phase is complete. Untagged cases are characterization tests and must pass at every phase boundary.

The Playwright config builds with `npm run build:cached`, starts the preview server on port `4399`,
and reuses an existing server outside CI. Set `E2E_PORT` to use another port.

## Browser

The config prefers a system Chromium at `/usr/bin/chromium`, `/usr/bin/chromium-browser`, or
`/usr/bin/google-chrome`. If none exists, install the Playwright browser once:

```sh
npx playwright install chromium
```

## Artifacts

Failures write screenshots, traces, and the HTML report to `test-results/` and `playwright-report/`.
Both directories are gitignored.
