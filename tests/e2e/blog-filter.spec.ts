import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { blogUrl, firstWord, gotoBlog, gotoLatest, hostOf, toSearchKey } from './support.ts';

const blogKeys = (page: Page): Promise<string[]> =>
  page
    .locator('#blog-list > li')
    .evaluateAll<string[], HTMLElement>((items) =>
      items.map((item) => item.dataset.blogKey || '')
    );

const expectedBlogMatches = (keys: string[], term: string): number => {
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
    const term = hostOf(siteUrl ?? '');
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

  test(
    'does not change the selected blog while filtering',
    { tag: '@red' },
    async ({ page }) => {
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
    }
  );

  test('the filter resets after navigation', { tag: '@red' }, async ({ page }) => {
    await gotoLatest(page);

    const firstLink = page.locator('#blog-list .blog-link').first();
    const title = await firstLink.getAttribute('data-blog-title');

    await page.locator('#blog-filter').fill(firstWord(title));
    await expect(page.locator('#blog-list > li:not([hidden])')).not.toHaveCount(0);

    await firstLink.click();
    await expect(page.locator('#blog-title')).toHaveText(title ?? '');

    await page.goBack({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#post-list .row').first()).toBeVisible();

    await expect(page.locator('#blog-filter')).toHaveValue('');
  });
});
