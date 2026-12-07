/**
 * Cloudflare `_redirects` rules (issues #15, #16).
 *
 * Two families live here:
 * 1. Routes Astro can only emit as meta-refresh stubs in a static build
 *    (root and legacy `/blog/<id>/`). Edge redirects return a real 301 and
 *    preserve the query string; the stub pages remain as a fallback for
 *    non-Cloudflare static hosting.
 * 2. Canonicalization of non-canonical URL variants to the trailing-slash
 *    URL every canonical link points at.
 *
 * Variant coverage, by mechanism:
 * - Missing trailing slash (`/a/<account>`, `/a/<account>/blog/<blog>`,
 *   and the `/ar/` mirrors): the `_redirects` rules below, backed by
 *   Workers assets `html_handling: "force-trailing-slash"` in
 *   wrangler.jsonc, which also covers any future directory route.
 * - `index.html` spellings (`/a/<account>/index.html`, …): the
 *   `_redirects` rules below (`force-trailing-slash` maps them to the
 *   directory URL as well).
 * - `/a/<account>/blogs` directory spellings: rules are emitted ahead of
 *   the directory route (#66) so it canonicalizes the day it lands.
 * - Double slashes (`//a//<account>//`), dot segments, and
 *   percent-encoded spellings (`notes01%2Dexample`): not expressible in
 *   `_redirects` (placeholders match single decoded segments). Browsers
 *   and the Workers asset layer normalize dot segments and duplicate
 *   slashes before routing; percent-encoded variants resolve to the same
 *   asset and are covered by the canonical link tag. Verify on the
 *   deployed edge after deploy; preview serves every spelling as 200.
 */
export function cloudflareRedirects(defaultId: string): string {
  const account = encodeURIComponent(defaultId);
  return [
    // Root and locale-root redirects to the default account.
    `/ /a/${account}/ 301`,
    `/ar /ar/a/${account}/ 301`,
    `/ar/ /ar/a/${account}/ 301`,
    `/index.html /a/${account}/ 301`,
    `/ar/index.html /ar/a/${account}/ 301`,
    // Legacy blog routes land on the canonical slash URL in one hop.
    `/blog/:blog /a/${account}/blog/:blog/ 301`,
    `/blog/:blog/ /a/${account}/blog/:blog/ 301`,
    `/blog/:blog/index.html /a/${account}/blog/:blog/ 301`,
    `/ar/blog/:blog /ar/a/${account}/blog/:blog/ 301`,
    `/ar/blog/:blog/ /ar/a/${account}/blog/:blog/ 301`,
    `/ar/blog/:blog/index.html /ar/a/${account}/blog/:blog/ 301`,
    // Canonical trailing-slash enforcement for account routes.
    `/a/:account /a/:account/ 301`,
    `/a/:account/index.html /a/:account/ 301`,
    `/a/:account/blog/:blog /a/:account/blog/:blog/ 301`,
    `/a/:account/blog/:blog/index.html /a/:account/blog/:blog/ 301`,
    `/a/:account/blogs /a/:account/blogs/ 301`,
    `/a/:account/blogs/index.html /a/:account/blogs/ 301`,
    `/ar/a/:account /ar/a/:account/ 301`,
    `/ar/a/:account/index.html /ar/a/:account/ 301`,
    `/ar/a/:account/blog/:blog /ar/a/:account/blog/:blog/ 301`,
    `/ar/a/:account/blog/:blog/index.html /ar/a/:account/blog/:blog/ 301`,
    `/ar/a/:account/blogs /ar/a/:account/blogs/ 301`,
    `/ar/a/:account/blogs/index.html /ar/a/:account/blogs/ 301`,
    '',
  ].join('\n');
}
