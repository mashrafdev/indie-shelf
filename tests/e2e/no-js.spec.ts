import { test, expect } from './fixtures.ts';
import { blogUrl, data, sampleBlogWithItems } from './support.ts';

test.use({ javaScriptEnabled: false });

test.describe('no-JavaScript fallback', () => {
  test('still renders the latest posts and the static sidebar', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('html')).not.toHaveClass(/\bjs\b/);
    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#post-list .row')).toHaveCount(data.posts.length);
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(data.blogs.length);
    await expect(page.locator('#blog-sidebar')).toBeVisible();
    expect(await page.content()).toContain('JavaScript is off');
  });

  test(
    'a no-JS blog page lists items and the back link',
    { tag: '@red' },
    async ({ page }) => {
      const blog = sampleBlogWithItems();
      await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

      await expect(page.locator('#blog-items .row').first()).toBeAttached();
      await expect(page.locator('#back-to-latest')).toBeVisible();
    }
  );

  test(
    'no-JS sidebar links navigate to /blog/<id>/',
    { tag: '@red' },
    async ({ page }) => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const hrefs = await page
        .locator('#blog-list .blog-link')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

      expect(hrefs.length).toBeGreaterThan(0);
      expect(hrefs.every((href) => /^\/blog\/[^/]+\/$/.test(href || ''))).toBe(true);
    }
  );
});

test.describe('no-JavaScript compact layout', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test(
    'hides the drawer toggle when JavaScript is off',
    { tag: '@red' },
    async ({ page }) => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      await expect(page.locator('#sidebar-toggle')).toBeHidden();
      await expect(page.locator('#blog-sidebar')).toBeVisible();

      const blog = sampleBlogWithItems();
      await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

      await expect(page.locator('#sidebar-toggle')).toBeHidden();
      await expect(page.locator('#blog-sidebar')).toBeVisible();
    }
  );

  test(
    'the no-JS note describes the links that still work',
    { tag: '@red' },
    async ({ page }) => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      // Playwright's text matcher skips NOSCRIPT elements, so read the note's inner element.
      const note = page.locator('.sidebar noscript p');

      await expect(note).toContainText(/JavaScript is off/);
      await expect(note).toContainText(/links still open/i);
    }
  );
});
