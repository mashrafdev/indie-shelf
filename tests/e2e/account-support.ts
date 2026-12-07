import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import { getBlogEntries } from '../../src/lib/blogs.ts';
import { localizePath } from '../../src/lib/i18n.ts';
import type { Locale } from '../../src/lib/i18n.ts';
import type { Blog, BlogDirectoryEntry, FeedItem, FeedSnapshot } from '../../src/lib/types.ts';
import { waitForDirectory } from './support.ts';

/** One account in the generated demo fixture. */
export interface AccountFixture {
  id: string;
  name: string;
  blogs: BlogDirectoryEntry[];
  posts: FeedSnapshot[];
}

export interface AccountsFixture {
  generatedAt: string;
  defaultId: string;
  accounts: AccountFixture[];
}

export const accountsFixture = JSON.parse(
  readFileSync(new URL('../../src/data/accounts.json', import.meta.url), 'utf8'),
) as AccountsFixture;

export const accounts = accountsFixture.accounts;

export function accountById(id: string): AccountFixture {
  const account = accounts.find((entry) => entry.id === id);
  if (!account) throw new Error(`Unknown account fixture: ${id}`);
  return account;
}

export const defaultAccount = accountById(accountsFixture.defaultId);

export const secondaryAccount = accounts.find((account) => account.id !== defaultAccount.id);

export const accountSummaries = accounts.map(({ id, name }) => ({ id, name }));

export const accountHomePath = (id: string, locale: Locale = 'en'): string =>
  localizePath(locale, `/a/${encodeURIComponent(id)}/`);

export const accountBlogPath = (id: string, blogId: string, locale: Locale = 'en'): string =>
  localizePath(locale, `/a/${encodeURIComponent(id)}/blog/${encodeURIComponent(blogId)}/`);

export const articleHash = (key: string): string =>
  createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 32);

export const accountArticlePath = (id: string, blogId: string, key: string): string =>
  `/articles/${encodeURIComponent(id)}/${encodeURIComponent(blogId)}/${articleHash(key)}.json`;

export function accountCounts(account: AccountFixture): {
  blogs: number;
  posts: number;
  items: number;
} {
  return {
    blogs: getBlogEntries(account).length,
    posts: account.posts.length,
    items: account.posts.reduce((total, post) => total + post.items.length, 0),
  };
}

export function blogsForAccount(account: AccountFixture): Blog[] {
  return getBlogEntries(account);
}

const siteKey = (value: string): string => value.trim().replace(/\/+$/, '').toLowerCase();

export function blogItemsForAccount(account: AccountFixture, blogId: string): FeedItem[] {
  const blog = blogsForAccount(account).find((entry) => entry.id === blogId);
  if (!blog) throw new Error(`Unknown blog ${blogId} in account ${account.id}`);

  const key = siteKey(blog.siteUrl || blog.feedUrl);
  const items: FeedItem[] = [];
  const seen = new Set<string>();

  for (const post of account.posts) {
    if (siteKey(post.siteUrl || post.feedUrl) !== key) continue;
    for (const item of post.items) {
      if (seen.has(item.link)) continue;
      seen.add(item.link);
      items.push(item);
    }
  }

  return items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export function sampleAccountBlog(account: AccountFixture): Blog & { items: FeedItem[] } {
  for (const blog of blogsForAccount(account)) {
    const items = blogItemsForAccount(account, blog.id);
    if (items.length) return { ...blog, items };
  }
  throw new Error(`Account ${account.id} has no blog with stored items`);
}

export function sharedBlog(): Blog {
  const other = secondaryAccount;
  if (!other) throw new Error('Fixture needs a secondary account');

  const shared = blogsForAccount(defaultAccount).find((blog) =>
    blogsForAccount(other).some((entry) => entry.id === blog.id),
  );
  if (!shared) throw new Error('Fixture needs a blog shared by two accounts');
  return shared;
}

export async function gotoAccountHome(
  page: Page,
  id: string,
  locale: Locale = 'en',
): Promise<void> {
  await page.goto(accountHomePath(id, locale), { waitUntil: 'domcontentloaded' });
  await page.locator('#post-list .row').first().waitFor({ state: 'attached' });
  const viewport = page.viewportSize();
  if (!viewport || viewport.width > 1024) await waitForDirectory(page);
}

export async function gotoAccountBlog(
  page: Page,
  id: string,
  blogId: string,
  locale: Locale = 'en',
): Promise<void> {
  await page.goto(accountBlogPath(id, blogId, locale), { waitUntil: 'domcontentloaded' });
  await page.locator('#blog-items .row').first().waitFor({ state: 'attached' });
  const viewport = page.viewportSize();
  if (!viewport || viewport.width > 1024) await waitForDirectory(page);
}

export async function mockAccountArticles(
  page: Page,
  accountId: string,
  blogId: string,
  items: Record<string, string>,
  options: { status?: number } = {},
): Promise<void> {
  const { status = 200 } = options;

  const byHash = new Map(
    Object.entries(items).map(([key, html]) => [articleHash(key), html] as const),
  );

  await page.route(`**/articles/${accountId}/${blogId}/*.json`, async (route: Route) => {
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
  });
}
