import { test, expect } from './fixtures.js';
import { firstWord, gotoLatest, hostOf, mockFeed, toSearchKey } from './support.js';

const blogKeys = (page) =>
  page
    .locator('#blog-list > li')
    .evaluateAll((items) => items.map((item) => item.dataset.blogKey || ''));

const expectedBlogMatches = (keys, term) => {
  const needle = toSearchKey(term);
  return keys.filter((key) => key.includes(needle)).length;
};

test.describe('blog directory filter', () => {
  test('filters blogs by name and reports the visible count', async ({ page }) => {
    await gotoLatest(page);

    const keys = await blogKeys(page);
    const firstLink = page.locator('#blog-list .blog-link').first();
    const title = await firstLink.getAttribute('data-blog-title');
    const term = firstWord(title);
    const matches = expectedBlogMatches(keys, term);

    await page.locator('#blog-filter').fill(term);

    await expect(page.locator('#blog-count')).toHaveText(
      `${matches} of ${keys.length} blogs`
    );
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(matches);
    await expect(page.locator('#blog-list-empty')).toBeHidden();
  });

  test('filters blogs by site host', async ({ page }) => {
    await gotoLatest(page);

    const keys = await blogKeys(page);
    const firstLink = page.locator('#blog-list .blog-link').first();
    const siteUrl = await firstLink.getAttribute('data-site-url');
    const term = hostOf(siteUrl);
    expect(term).not.toBe('');

    const matches = expectedBlogMatches(keys, term);
    await page.locator('#blog-filter').fill(term);

    await expect(page.locator('#blog-count')).toHaveText(
      `${matches} of ${keys.length} blogs`
    );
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

  test('does not change the selected blog while filtering', async ({ page }) => {
    await gotoLatest(page);

    const firstLink = page.locator('#blog-list .blog-link').first();
    const blogId = await firstLink.getAttribute('data-blog-id');
    await mockFeed(page, blogId, []);

    await gotoLatest(page, `/?blog=${blogId}`);
    await expect(page.locator('#blog-view')).toBeVisible();
    await expect(firstLink).toHaveAttribute('aria-current', 'true');

    await page.locator('#blog-filter').fill('zzzz-no-such-blog-zzzz');

    await expect(firstLink).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#blog-view')).toBeVisible();
    await expect(page.locator('#latest-view')).toBeHidden();
    await expect(page.locator('#blog-list-empty')).toBeVisible();
  });
});
