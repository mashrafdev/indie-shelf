import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Page, Locator, Route } from '@playwright/test';
import { readAccounts } from '../../src/lib/boundaries.ts';
import { getBlogEntries } from '../../src/lib/blogs.ts';
import { localizePath, type Locale } from '../../src/lib/i18n.ts';
import { toSearchKey as searchKeyOf } from '../../src/lib/search.ts';
import type { Blog, FeedItem, FeedSnapshot } from '../../src/lib/types.ts';

const accountsFixture = readAccounts(
  JSON.parse(readFileSync(new URL('../../src/data/accounts.json', import.meta.url), 'utf8')),
);

const defaultFixture =
  accountsFixture.accounts.find((account) => account.id === accountsFixture.defaultId) ??
  accountsFixture.accounts[0];
if (!defaultFixture) throw new Error('Generated accounts fixture is empty');

/** The default account owns every `/a/<id>/` route the E2E suite exercises. */
export const defaultAccountId = defaultFixture.id;

/** Default-account content, matching the formerly unprefixed snapshot. */
export const data = {
  generatedAt: accountsFixture.generatedAt,
  blogs: defaultFixture.blogs,
  posts: defaultFixture.posts,
};

export const latestUrl = (locale: Locale = 'en'): string =>
  localizePath(locale, `/a/${encodeURIComponent(defaultAccountId)}/`);

// The runtime's own folding (including Arabic letter variants), so test
// expectations cannot drift from the keys the browser computes.
export const toSearchKey = (value: unknown): string => searchKeyOf(String(value || ''));

/** Wait until the lazy directory fragment has been inserted (#66). */
export async function waitForDirectory(page: Page): Promise<void> {
  await page.locator('#blog-list .blog-link').first().waitFor({ state: 'attached' });
}

/** The blog id a directory href points at; sidebar links carry no data-blog-id. */
export const blogIdFromHref = (href: string | null | undefined): string =>
  href?.match(/\/blog\/([^/]+)\//)?.[1] ?? '';

export const hostOf = (value: string): string => {
  try {
    return new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
};

export const urlKey = (
  value: string,
  base = process.env.E2E_BASE_URL || `http://127.0.0.1:${process.env.E2E_PORT || '4399'}/`,
): string => {
  const url = new URL(value, base);
  url.hash = '';
  return url.href;
};

export const firstWord = (value: unknown): string =>
  String(value || '')
    .trim()
    .split(/\s+/)[0] || '';

export const escapeHtml = (value: unknown): string =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

/**
 * Fulfill every image request with a local pixel. Rows remove broken images,
 * so a remote 404 would otherwise make thumbnail assertions nondeterministic.
 */
export async function mockImages(page: Page): Promise<void> {
  await page.route('**/*', (route) =>
    route.request().resourceType() === 'image'
      ? route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng })
      : route.continue(),
  );
}

// Wide screens fetch the directory on load, so wait for it there; compact
// screens fetch on drawer intent, and waiting would deadlock those tests.
async function waitForDirectoryIfWide(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport || viewport.width > 1024) await waitForDirectory(page);
}

export async function gotoLatest(page: Page, path = latestUrl()): Promise<void> {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page.locator('#post-list .row').first().waitFor({ state: 'attached' });
  await waitForDirectoryIfWide(page);
}

export const blogUrl = (id: string, locale: Locale = 'en'): string =>
  localizePath(
    locale,
    `/a/${encodeURIComponent(defaultAccountId)}/blog/${encodeURIComponent(id)}/`,
  );

export async function gotoBlog(page: Page, id: string, locale: Locale = 'en'): Promise<void> {
  await page.goto(blogUrl(id, locale), { waitUntil: 'domcontentloaded' });
  await page.locator('#blog-items .row').first().waitFor({ state: 'attached' });
  await waitForDirectoryIfWide(page);
}

const siteKey = (value: unknown): string =>
  String(value || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();

export function sampleBlogWithItems(): Blog & { items: FeedItem[] } {
  const blogs = getBlogEntries(data);
  const postBySite = new Map<string, FeedSnapshot>();

  for (const post of data.posts) {
    const key = siteKey(post.siteUrl || post.feedUrl);
    if (key && !postBySite.has(key)) postBySite.set(key, post);
  }

  for (const blog of blogs) {
    const post = postBySite.get(siteKey(blog.siteUrl || blog.feedUrl));
    if (post?.items.length) {
      return { ...blog, items: post.items };
    }
  }

  throw new Error('Snapshot has no blog with stored items');
}

export function firstReaderRow(page: Page): Locator {
  return page.locator('#post-list .row[data-blog-id]:has(a.title[href^="http"])').first();
}

/** Per-article file hash (#69), mirroring the build and browser digests. */
export const articleHash = (key: string): string =>
  createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 32);

export async function mockArticles(
  page: Page,
  blogId: string,
  items: Record<string, string>,
  options: { status?: number } = {},
): Promise<void> {
  const { status = 200 } = options;
  const byHash = new Map(
    Object.entries(items).map(([key, html]) => [articleHash(key), html] as const),
  );

  await page.route(
    `**/articles/${encodeURIComponent(defaultAccountId)}/${blogId}/*.json`,
    async (route: Route) => {
      if (status !== 200) {
        await route.fulfill({ status, contentType: 'text/plain', body: 'article error' });
        return;
      }
      const pathname = new URL(route.request().url()).pathname;
      const hash =
        pathname
          .split('/')
          .pop()
          ?.replace(/\.json$/, '') ?? '';
      const html = byHash.get(hash);
      if (html === undefined) {
        await route.fulfill({ status: 404, contentType: 'text/plain', body: 'no article' });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ html }),
      });
    },
  );
}
