# Security Policy

## Reporting a vulnerability

Please report security issues privately through GitHub private vulnerability
reporting: <https://github.com/mashrafdev/indie-shelf/security/advisories/new>

Do not open a public issue for a suspected vulnerability. Include the affected
URL or file, reproduction steps, and the impact you observed. Reports are
acknowledged as soon as the maintainer next reviews the repository, and fixes
ship through the normal deploy pipeline once verified.

## Supported versions

Only the current `main` branch (and the production deployment built from it)
is supported. Indie Shelf is a static site generated at build time from a
self-hosted Miniflux instance; there are no maintained release branches.

## Scope notes

- Miniflux API tokens are build-time secrets held in CI secrets; they never
  reach the deployed site. If you believe a token was exposed, say so in the
  report so it can be rotated.
- Feed content is untrusted input and is sanitized at build time and again in
  the browser reader. Sanitizer bypasses are in scope.
- The deployed site's response headers (CSP, HSTS, framing) are generated at
  build time; header regressions are in scope.
