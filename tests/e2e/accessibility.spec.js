import { test, expect } from './fixtures.js';
import { blogUrl, gotoLatest, sampleBlogWithItems } from './support.js';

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

test.describe('accessibility on a blog page', () => {
  test(
    'a blog page has one h1 and labelled landmarks',
    { tag: '@red' },
    async ({ page }) => {
      const blog = sampleBlogWithItems();
      await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.getByRole('main')).toHaveAttribute('id', 'main-content');
      await expect(page.getByRole('navigation', { name: 'All blogs' })).toBeVisible();
    }
  );

  test(
    'the reader dialog has an accessible name on a blog page',
    { tag: '@red' },
    async ({ page }) => {
      const blog = sampleBlogWithItems();
      await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

      await expect(page.locator('#reader')).toHaveAttribute(
        'aria-labelledby',
        /^(?!\s*$).+/
      );
    }
  );

  test(
    'the skip link targets main content on both pages',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);
      await expect(page.locator('a.skip-link')).toHaveAttribute(
        'href',
        '#main-content'
      );
      await expect(page.locator('#main-content')).toHaveCount(1);

      const blog = sampleBlogWithItems();
      await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

      await expect(page.locator('a.skip-link')).toHaveAttribute(
        'href',
        '#main-content'
      );
      await expect(page.locator('#main-content')).toHaveCount(1);
    }
  );
});
