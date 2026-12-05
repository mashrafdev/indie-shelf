import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { blogUrl, gotoBlog, gotoLatest, latestUrl, sampleBlogWithItems } from './support.ts';

const blog = sampleBlogWithItems();

const sidebarLink = (page: Page) =>
  page.locator(`#blog-list .blog-link[data-blog-id="${blog.id}"]`);

async function clickBlogLink(page: Page) {
  await sidebarLink(page).click();
  await expect(page.locator('#blog-title')).toHaveText(blog.title);
}

async function openBlogFromHome(page: Page) {
  await gotoLatest(page);
  await clickBlogLink(page);
}

test.describe('navigation', () => {
  test('sidebar links point at /a/<account>/blog/<id>/', { tag: '@red' }, async ({ page }) => {
    await gotoLatest(page);

    const href = await page
      .locator('#blog-list .blog-link')
      .first()
      .getAttribute('href');

    expect(href).toMatch(/^\/a\/[^/]+\/blog\/[^/]+\/$/);
  });

  test(
    'the current blog is marked aria-current on direct load',
    { tag: '@red' },
    async ({ page }) => {
      await gotoBlog(page, blog.id);

      const current = page.locator(
        '#blog-list .blog-link[aria-current]:not([aria-current="false"])'
      );

      await expect(current).toHaveCount(1);
      await expect(current).toHaveAttribute('data-blog-id', blog.id);
    }
  );

  test('navigating from home does not reload the document', async ({ page }) => {
    await gotoLatest(page);
    await page.evaluate(() => {
      window.__auditMarker = 'kept';
    });

    await clickBlogLink(page);

    expect(await page.evaluate(() => window.__auditMarker)).toBe('kept');
  });

  test(
    'navigation updates the document title and canonical',
    { tag: '@red' },
    async ({ page }) => {
      await openBlogFromHome(page);

      expect(await page.title()).toContain(blog.title);

      const canonical = await page
        .locator('link[rel="canonical"]')
        .getAttribute('href');
      expect(canonical?.endsWith(blogUrl(blog.id))).toBe(true);
    }
  );

  test('browser Back returns to the latest list', async ({ page }) => {
    await openBlogFromHome(page);

    await page.goBack({ waitUntil: 'domcontentloaded' });

    await expect(page.locator('#post-list .row').first()).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(latestUrl());
  });

  test('focus lands on the blog heading after navigation', async ({ page }) => {
    await openBlogFromHome(page);

    await expect(page.locator('#blog-title')).toBeFocused();
  });

  test('no ?blog= parameter is produced by navigation', { tag: '@red' }, async ({ page }) => {
    await openBlogFromHome(page);

    expect(new URL(page.url()).search).toBe('');
  });

  test('the blog page still renders its items after a ClientRouter navigation', async ({
    page,
  }) => {
    await openBlogFromHome(page);

    await expect(page.locator('#blog-items .row').first()).toBeAttached();
  });
});
