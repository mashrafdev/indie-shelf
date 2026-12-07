import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { blogUrl, firstWord, gotoBlog, gotoLatest, toSearchKey } from './support.ts';

const blogKeys = (page: Page): Promise<string[]> =>
  page
    .locator('#blog-list > li')
    .evaluateAll<string[], HTMLElement>((items) => items.map((item) => item.dataset.blogKey || ''));

const expectedBlogMatches = (keys: string[], term: string): number => {
  const tokens = toSearchKey(term).split(' ').filter(Boolean);
  return keys.filter((key) => tokens.every((token) => key.includes(token))).length;
};

// The visible name is the title source; the search key ends with the host.
const firstBlogTitle = (page: Page): Promise<string> =>
  page
    .locator('#blog-list .blog-link .blog-name')
    .first()
    .textContent()
    .then((text) => (text ?? '').trim());

const firstBlogHost = async (page: Page): Promise<string> => {
  const [firstKey = ''] = await blogKeys(page);
  return firstKey.slice(firstKey.lastIndexOf(' ') + 1);
};

test.describe('blog directory filter', () => {
  test('filters blogs by name and reports the visible count', async ({ page }) => {
    await gotoLatest(page);

    const keys = await blogKeys(page);
    const title = await firstBlogTitle(page);
    const term = firstWord(title);
    const matches = expectedBlogMatches(keys, term);

    await page.locator('#blog-filter').fill(term);

    await expect(page.locator('#blog-count')).toHaveText(`${matches} of ${keys.length} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(matches);
    await expect(page.locator('#blog-list-empty')).toBeHidden();
  });

  test('filters blogs by site host', async ({ page }) => {
    await gotoLatest(page);

    const keys = await blogKeys(page);
    const term = await firstBlogHost(page);
    expect(term).not.toBe('');

    const matches = expectedBlogMatches(keys, term);
    await page.locator('#blog-filter').fill(term);

    await expect(page.locator('#blog-count')).toHaveText(`${matches} of ${keys.length} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(matches);
  });

  test('matches multi-word filters in any order (#26)', async ({ page }) => {
    await gotoLatest(page);

    const keys = await blogKeys(page);
    const matches = expectedBlogMatches(keys, 'Notes Field');
    expect(matches).toBeGreaterThan(0);

    await page.locator('#blog-filter').fill('Notes Field');

    await expect(page.locator('#blog-count')).toHaveText(`${matches} of ${keys.length} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(matches);
  });

  test('shows the empty state and clears on Escape', async ({ page }) => {
    await gotoLatest(page);

    const keys = await blogKeys(page);
    const filter = page.locator('#blog-filter');

    await filter.fill('zzzz-no-such-blog-zzzz');
    await expect(page.locator('#blog-count')).toHaveText(`0 of ${keys.length} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(0);
    await expect(page.locator('#blog-list-empty')).toBeVisible();

    await filter.press('Escape');

    await expect(filter).toHaveValue('');
    await expect(page.locator('#blog-count')).toHaveText(`${keys.length} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(keys.length);
    await expect(page.locator('#blog-list-empty')).toBeHidden();
  });

  test('does not change the selected blog while filtering', { tag: '@red' }, async ({ page }) => {
    await gotoLatest(page);

    const firstLink = page.locator('#blog-list .blog-link').first();
    const blogId = (await firstLink.getAttribute('data-blog-id')) ?? '';
    const currentLink = page.locator(`#blog-list .blog-link[data-blog-id="${blogId}"]`);

    await gotoBlog(page, blogId);
    await expect(currentLink).toHaveAttribute('aria-current', /^(true|page)$/);

    await page.locator('#blog-filter').fill('zzzz-no-such-blog-zzzz');

    await expect(currentLink).toHaveAttribute('aria-current', /^(true|page)$/);
    await expect(page.locator('#blog-list-empty')).toBeVisible();
    await expect(page).toHaveURL(blogUrl(blogId));
  });

  test('the filter resets after navigation', { tag: '@red' }, async ({ page }) => {
    await gotoLatest(page);

    const firstLink = page.locator('#blog-list .blog-link').first();
    const title = await firstBlogTitle(page);

    await page.locator('#blog-filter').fill(firstWord(title));
    await expect(page.locator('#blog-list > li:not([hidden])')).not.toHaveCount(0);

    await firstLink.click();
    await expect(page.locator('#blog-title')).toHaveText(title ?? '');

    await page.goBack({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#post-list .row').first()).toBeVisible();

    await expect(page.locator('#blog-filter')).toHaveValue('');
  });

  // The directory repeats on every page, so entries carry only what the
  // runtime reads: the title is the visible name, the host rides in the
  // search key, and the icon box is sized by CSS alone.
  test('directory entries carry no redundant attributes', async ({ page }) => {
    await gotoLatest(page);

    const links = page.locator('#blog-list .blog-link');
    await expect(links.first()).not.toHaveAttribute('data-blog-title');
    await expect(links.first()).not.toHaveAttribute('data-site-url');

    // Assert on the served HTML so every entry is covered; the seed
    // fixture has no icons, so the icon check guards real-data builds.
    const response = await page.request.get(page.url());
    const html = await response.text();
    expect(html).not.toContain('data-blog-title=');
    expect(html).not.toContain('data-site-url=');
    expect(html).not.toMatch(/<img class="blog-icon"[^>]*\b(?:width|height)=/);
  });
});
