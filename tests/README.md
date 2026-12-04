# Tests

## Current scope: end-to-end

`tests/e2e/` is the smoke suite for the page refactor. It runs against the built static site through Playwright, so it covers the same HTML, CSS, and browser modules that production serves.

The suite covers:

- Initial latest-view render, snapshot counts, canonical metadata, and LCP thumbnail behavior.
- Latest-post search: title/blog matching, counts, empty state, clear button, Escape, `beforematch`, highlights, and image cleanup.
- Blog directory filtering by name and host, counts, empty state, Escape, and selected-blog stability.
- Compact drawer: popover mode, focus movement, inert background, Escape/close/backdrop dismissal, focus return, and resize cleanup.
- Blog view: URL/history sync, direct `?blog=` loads, invalid IDs, feed loading, loading/empty/error states, caching, and persisted `pageshow`.
- Article reader: stored-article loading, sanitization, URL-hash lookup, fallback states, close paths, modifier clicks, and feed-rendered rows.
- Theme: system preference, persistence, pre-paint bootstrap, `pageshow`, and `storage` events.
- No-JavaScript fallback and basic accessibility hooks.

## Run

```sh
npm run test:e2e
```

The Playwright config builds with `npm run build:cached`, starts the preview server on port `4399`, and reuses an existing server outside CI. Set `E2E_PORT` to use another port.

## Browser

The config prefers a system Chromium at `/usr/bin/chromium`, `/usr/bin/chromium-browser`, or `/usr/bin/google-chrome`. If none exists, install the Playwright browser once:

```sh
npx playwright install chromium
```

## Artifacts

Failures write screenshots, traces, and the HTML report to `test-results/` and `playwright-report/`. Both directories are gitignored.

## Next layers

Integration tests for the future `src/lib/` helpers and unit tests for pure formatting/search/URL functions come after the e2e smoke suite is stable.
