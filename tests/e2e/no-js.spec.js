import { test, expect } from './fixtures.js';
import { data } from './support.js';

test.use({ javaScriptEnabled: false });

test.describe('no-JavaScript fallback', () => {
  test('still renders the latest posts and the static sidebar', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('html')).not.toHaveClass(/\bjs\b/);
    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#blog-view')).toBeHidden();
    await expect(page.locator('#post-list .row')).toHaveCount(data.posts.length);
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(data.blogs.length);
    await expect(page.locator('#blog-sidebar')).toBeVisible();
    expect(await page.content()).toContain('JavaScript is off');
  });
});
