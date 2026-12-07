import { accountBlogPath, accountDirectoryPath, accountPath } from './accounts.ts';
import { getBlogEntries } from './blogs.ts';
import { LOCALES, localizePath, type Locale } from './i18n.ts';
import type { AccountsSnapshot } from './types.ts';

/**
 * Build-time sitemap and robots generation (issue #19). URLs come from
 * the same route model the pages are generated from (account homes and
 * blog pages per account), so a new route family appears here by adding
 * it to `canonicalPaths` — redirect stubs (`/`, `/ar/`, `/blog/<id>/`)
 * and the 404 page never do.
 */

/**
 * Locale-neutral canonical paths for every indexable route: account
 * homes, per-account directory pages (`/a/<account>/blogs/`, issue #66),
 * and blog pages. The `/directory/` fragment routes are partials fetched
 * by the sidebar, never indexable pages, so they stay out.
 */
export function canonicalPaths(snapshot: AccountsSnapshot): string[] {
  const paths: string[] = [];
  for (const account of snapshot.accounts) {
    paths.push(accountPath(account.id));
    paths.push(accountDirectoryPath(account.id));
    for (const blog of getBlogEntries(account)) {
      paths.push(accountBlogPath(account.id, blog.id));
    }
  }
  return paths;
}

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const absolute = (site: string, path: string): string => new URL(path, site).href;

/**
 * One `<url>` per canonical path per locale, each carrying hreflang
 * alternates for both locales plus x-default, mirroring the link tags
 * BaseLayout emits. `lastmod` is the snapshot generation date.
 */
export function buildSitemapXml(snapshot: AccountsSnapshot, site: string): string {
  const lastmod = snapshot.generatedAt.slice(0, 10);
  const entries: string[] = [];

  for (const path of canonicalPaths(snapshot)) {
    const alternates = LOCALES.map(
      (locale: Locale) =>
        `    <xhtml:link rel="alternate" hreflang="${locale}" href="${escapeXml(absolute(site, localizePath(locale, path)))}"/>`,
    );
    alternates.push(
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(absolute(site, localizePath('en', path)))}"/>`,
    );

    for (const locale of LOCALES) {
      entries.push(
        [
          '  <url>',
          `    <loc>${escapeXml(absolute(site, localizePath(locale, path)))}</loc>`,
          ...(lastmod ? [`    <lastmod>${escapeXml(lastmod)}</lastmod>`] : []),
          ...alternates,
          '  </url>',
        ].join('\n'),
      );
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildRobotsTxt(site: string): string {
  return ['User-agent: *', 'Allow: /', '', `Sitemap: ${absolute(site, '/sitemap.xml')}`, ''].join(
    '\n',
  );
}
