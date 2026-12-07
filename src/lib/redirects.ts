/**
 * Cloudflare `_redirects` rules for the routes Astro can only emit as
 * meta-refresh stubs in a static build. Edge redirects return a real 301 and
 * preserve the query string; the generated stub pages remain as a fallback
 * for non-Cloudflare static hosting.
 */
export function cloudflareRedirects(defaultId: string): string {
  const account = encodeURIComponent(defaultId);
  return [
    `/ /a/${account}/ 301`,
    `/ar /ar/a/${account}/ 301`,
    `/ar/ /ar/a/${account}/ 301`,
    `/blog/:blog /a/${account}/blog/:blog 301`,
    `/blog/:blog/ /a/${account}/blog/:blog/ 301`,
    `/ar/blog/:blog /ar/a/${account}/blog/:blog 301`,
    `/ar/blog/:blog/ /ar/a/${account}/blog/:blog/ 301`,
    '',
  ].join('\n');
}
