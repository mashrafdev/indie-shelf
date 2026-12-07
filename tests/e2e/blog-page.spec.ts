import { test, expect } from './fixtures.ts';
import { getBlogEntries } from '../../src/lib/blogs.ts';
import { blogUrl, data, gotoBlog, latestUrl, sampleBlogWithItems } from './support.ts';

const sampleBlogs = (count = 5) => getBlogEntries(data).slice(0, count);

test.describe('blog page', () => {
  test(
    'serves /a/<account>/blog/<id>/ for a blog in the snapshot',
    { tag: '@red' },
    async ({ page }) => {
      for (const blog of sampleBlogs()) {
        const response = await page.goto(blogUrl(blog.id), {
          waitUntil: 'domcontentloaded',
        });
        expect(response?.status()).toBe(200);
        await expect(page.locator('#blog-items')).toBeVisible();
      }
    },
  );

  test(
    'renders the blog title, site link, feed link, and item count',
    { tag: '@red' },
    async ({ page }) => {
      const blog = sampleBlogWithItems();
      await gotoBlog(page, blog.id);

      await expect(page.locator('#blog-title')).toHaveText(blog.title);
      await expect(page.locator('#blog-site-link')).toHaveAttribute('href', blog.siteUrl);
      await expect(page.locator('#blog-feed-link')).toHaveAttribute('href', blog.feedUrl);
      await expect(page.locator('#blog-status-text')).toHaveText(/\d+ items?/);
    },
  );

  test('renders stored items in the HTML response', { tag: '@red' }, async ({ request }) => {
    const blog = sampleBlogWithItems();
    const response = await request.get(blogUrl(blog.id));

    expect(response.status()).toBe(200);
    expect(await response.text()).toContain('class="row"');
  });

  test('sets a blog-specific title and canonical', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);

    expect(await page.title()).toContain(blog.title);

    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical).not.toBeNull();
    expect(canonical?.endsWith(blogUrl(blog.id))).toBe(true);
  });

  test('returns 404 for an unknown blog id', async ({ request }) => {
    const response = await request.get(blogUrl('not-a-real-blog'));
    expect(response.status()).toBe(404);
  });

  test('no longer serves the ?blog= view', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await page.goto(`${latestUrl()}?blog=${encodeURIComponent(blog.id)}`, {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#blog-view')).toHaveCount(0);
  });

  test('no longer serves /feeds/<id>.json', { tag: '@red' }, async ({ request }) => {
    const blog = sampleBlogWithItems();
    const response = await request.get(`/feeds/${encodeURIComponent(blog.id)}.json`);

    expect(response.status()).toBe(404);
  });

  test('blog header links are never empty or nameless (#41)', async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);

    const headerLinks = page.locator('.blog-detail-header a');
    const count = await headerLinks.count();
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      const link = headerLinks.nth(index);
      const href = await link.getAttribute('href');
      expect(href, `header link ${index} href`).toBeTruthy();
      expect(href).not.toBe('#');
      await expect(link).toHaveAccessibleName(/.+/);
    }
    await expect(page.locator('#blog-site-link')).toHaveAttribute('href', blog.siteUrl);
    await expect(page.locator('#blog-feed-link')).toHaveAttribute('href', blog.feedUrl);
  });

  test('post rows never render dead # links (#36)', async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);
    await expect(page.locator('#blog-items a.title[href="#"]')).toHaveCount(0);
    await expect(page.locator('#blog-items a[href=""]')).toHaveCount(0);

    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });
    await page.locator('#post-list .row').first().waitFor({ state: 'attached' });
    await expect(page.locator('#post-list a.title[href="#"]')).toHaveCount(0);
    await expect(page.locator('#post-list a.row-source[href="#"]')).toHaveCount(0);
    await expect(page.locator('#post-list a[href=""]')).toHaveCount(0);
  });

  test('back link points to the account home', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);

    await expect(page.locator('#back-to-latest')).toHaveAttribute('href', latestUrl());
  });
});
