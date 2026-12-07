import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import {
  blogIdFromHref,
  blogUrl,
  firstWord,
  gotoBlog,
  gotoLatest,
  toSearchKey,
  waitForDirectory,
} from './support.ts';

// Keys are computed in the browser from the visible name and data-host
// (#66); recompute them the same way instead of reading a shipped key.
const blogKeys = async (page: Page): Promise<string[]> => {
  await waitForDirectory(page);
  const entries = await page
    .locator('#blog-list > li')
    .evaluateAll<Array<{ name: string; host: string }>, HTMLElement>((items) =>
      items.map((item) => ({
        name: item.querySelector('.blog-name')?.textContent ?? '',
        host: item.dataset.host ?? '',
      })),
    );
  return entries.map((entry) => toSearchKey(`${entry.name} ${entry.host}`));
};

const expectedBlogMatches = (keys: string[], term: string): number => {
  const tokens = toSearchKey(term).split(' ').filter(Boolean);
  return keys.filter((key) => tokens.every((token) => key.includes(token))).length;
};

// The visible name is the title source; the host rides in data-host.
const firstBlogTitle = (page: Page): Promise<string> =>
  page
    .locator('#blog-list .blog-link .blog-name')
    .first()
    .textContent()
    .then((text) => (text ?? '').trim());

const firstBlogHost = async (page: Page): Promise<string> => {
  await waitForDirectory(page);
  return (await page.locator('#blog-list > li').first().getAttribute('data-host')) ?? '';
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
    const blogId = blogIdFromHref(await firstLink.getAttribute('href'));
    const currentLink = page.locator(`#blog-list .blog-link[href="${blogUrl(blogId)}"]`);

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

  // The directory ships once as a shared fragment, so entries carry only
  // what the runtime reads: the title is the visible name, the host rides
  // in data-host (the search key is computed in the browser), the blog id
  // rides in the href, and the icon box is sized by CSS alone.
  test('directory entries carry no redundant attributes', async ({ page }) => {
    await gotoLatest(page);
    await waitForDirectory(page);

    const links = page.locator('#blog-list .blog-link');
    await expect(links.first()).not.toHaveAttribute('data-blog-title');
    await expect(links.first()).not.toHaveAttribute('data-site-url');
    await expect(links.first()).not.toHaveAttribute('data-blog-id');
    await expect(page.locator('#blog-list > li').first()).not.toHaveAttribute('data-blog-key');
    await expect(page.locator('#blog-list > li').first()).toHaveAttribute('data-host', /.+/);

    // Assert on the served fragment so every entry is covered; the seed
    // fixture has no icons, so the icon check guards real-data builds.
    const fragmentUrl =
      (await page.locator('#blog-sidebar').getAttribute('data-fragment-url')) ?? '';
    expect(fragmentUrl).not.toBe('');
    const response = await page.request.get(fragmentUrl);
    const html = await response.text();
    expect(html).not.toContain('data-blog-title=');
    expect(html).not.toContain('data-site-url=');
    expect(html).not.toContain('data-blog-id=');
    expect(html).not.toContain('data-blog-key=');
    expect(html).toContain('data-host=');
    expect(html).not.toMatch(/<img class="blog-icon"[^>]*\b(?:width|height)=/);
  });
});
