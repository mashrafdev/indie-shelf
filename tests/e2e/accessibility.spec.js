import { test, expect } from './fixtures.js';
import { gotoLatest } from './support.js';

test.describe('accessibility smoke checks', () => {
  test('exposes labels, landmarks, and dialog hooks', async ({ page }) => {
    await gotoLatest(page);

    await expect(page.getByRole('main')).toHaveAttribute('id', 'main-content');
    await expect(page.getByRole('navigation', { name: 'All blogs' })).toBeVisible();
    await expect(
      page.getByRole('search', { name: 'Search posts' })
    ).toBeVisible();
    await expect(page.getByLabel('Search posts by title or blog name')).toBeVisible();
    await expect(page.getByLabel('Filter blogs by name or site')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Latest posts' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Blogs' })).toBeVisible();
    await expect(page.locator('#reader')).toHaveAttribute(
      'aria-labelledby',
      'reader-title'
    );
    await expect(page.locator('#blog-view')).toHaveAttribute(
      'aria-labelledby',
      'blog-title'
    );
    await expect(page.locator('#latest-view')).toHaveAttribute(
      'aria-labelledby',
      'latest-heading'
    );
  });

  test('gives post rows a heading and a reachable source link', async ({ page }) => {
    await gotoLatest(page);

    const firstRow = page.locator('#post-list .row').first();
    await expect(firstRow.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(firstRow.getByRole('link').first()).toHaveAttribute('href', /.+/);
  });
});
