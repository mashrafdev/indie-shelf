import { test, expect } from './fixtures.js';
import {
  gotoLatest,
  hostOf,
  mockFeed,
  onePixelPng,
  syntheticFeedItems,
} from './support.js';

const currentBlogId = (page) => new URL(page.url()).searchParams.get('blog');

test.describe('blog browser', () => {
  test('opens a blog, loads its feed, and updates the URL and title', async ({ page }) => {
    await gotoLatest(page);

    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    const blogTitle = await link.getAttribute('data-blog-title');
    const siteUrl = await link.getAttribute('data-site-url');
    const feedUrl = await link.getAttribute('data-feed-url');

    await mockFeed(page, blogId, syntheticFeedItems());
    await page.route('https://example.com/first.png', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng })
    );

    await link.click();

    await expect.poll(() => currentBlogId(page)).toBe(blogId);
    await expect(page).toHaveTitle(`${blogTitle} · Webring Daily`);
    await expect(page.locator('#blog-view')).toBeVisible();
    await expect(page.locator('#latest-view')).toBeHidden();
    await expect(page.locator('#blog-title')).toHaveText(blogTitle);
    await expect(page.locator('#blog-title')).toBeFocused();
    await expect(link).toHaveAttribute('aria-current', 'true');

    await expect(page.locator('#blog-status-text')).toHaveText('2 items in this feed');
    await expect(page.locator('#blog-items .row')).toHaveCount(2);
    await expect(page.locator('#blog-empty-state')).toBeHidden();
    await expect(page.locator('#feed-progress')).toBeHidden();
    await expect(page.locator('#blog-status-link')).toBeHidden();

    const firstRow = page.locator('#blog-items .row').first();
    await expect(firstRow).toHaveAttribute('data-blog-id', blogId);
    await expect(firstRow.locator('a.title')).toHaveText('Synthetic first item');
    await expect(firstRow.locator('a.title')).toHaveAttribute(
      'href',
      'https://example.com/first'
    );
    await expect(firstRow.locator('.meta time')).toHaveText('Dec 1, 2026');
    await expect(firstRow.locator('.meta time')).toHaveAttribute(
      'datetime',
      '2026-12-01T00:00:00.000Z'
    );
    await expect(firstRow.locator('.desc')).toHaveText('First synthetic summary.');
    await expect(firstRow.locator('img.thumb')).toHaveAttribute(
      'src',
      'https://example.com/first.png'
    );
    await expect(firstRow.locator('img.thumb')).toHaveAttribute('loading', 'eager');

    const secondRow = page.locator('#blog-items .row').nth(1);
    await expect(secondRow.locator('a.title')).toHaveText('Synthetic second item');
    await expect(secondRow.locator('a.title')).toHaveAttribute(
      'href',
      'https://example.com/second'
    );
    await expect(secondRow.locator('.meta')).toHaveCount(0);
    await expect(secondRow.locator('.desc')).toHaveCount(0);
    await expect(secondRow.locator('img')).toHaveCount(0);

    await expect(page.locator('#blog-site-part')).toBeVisible();
    await expect(page.locator('#blog-site-link')).toHaveAttribute('href', siteUrl);
    await expect(page.locator('#blog-site-link')).toHaveText(hostOf(siteUrl));
    await expect(page.locator('#blog-feed-part')).toBeVisible();
    await expect(page.locator('#blog-feed-link')).toHaveAttribute('href', feedUrl);
    await expect(page.locator('#blog-feed-link')).toHaveText(feedUrl);
    await expect(page.locator('#blog-meta-empty')).toBeHidden();
  });

  test('returns to latest and restores the blog on browser Back', async ({ page }) => {
    await gotoLatest(page);

    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    await mockFeed(page, blogId, syntheticFeedItems());

    await link.click();
    await expect(page.locator('#blog-status-text')).toHaveText('2 items in this feed');

    await page.locator('#back-to-latest').click();

    await expect.poll(() => currentBlogId(page)).toBeNull();
    await expect(page).toHaveTitle('Webring Daily');
    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#blog-view')).toBeHidden();
    await expect(page.locator('#latest-heading')).toBeFocused();
    await expect(link).not.toHaveAttribute('aria-current', 'true');

    await page.goBack();

    await expect.poll(() => currentBlogId(page)).toBe(blogId);
    await expect(page.locator('#blog-view')).toBeVisible();
    await expect(page.locator('#latest-view')).toBeHidden();
    await expect(page.locator('#blog-title')).toBeFocused();
  });

  test('loads a blog directly from ?blog=', async ({ page }) => {
    await gotoLatest(page);

    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    const blogTitle = await link.getAttribute('data-blog-title');
    await mockFeed(page, blogId, syntheticFeedItems());

    await gotoLatest(page, `/?blog=${blogId}`);

    await expect(page.locator('#blog-view')).toBeVisible();
    await expect(page.locator('#latest-view')).toBeHidden();
    await expect(page.locator('#blog-title')).toHaveText(blogTitle);
    await expect(link).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#blog-status-text')).toHaveText('2 items in this feed');
  });

  test('removes an invalid ?blog= value', async ({ page }) => {
    await gotoLatest(page, '/?blog=not-a-real-blog');

    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#blog-view')).toBeHidden();
    await expect.poll(() => currentBlogId(page)).toBeNull();
  });

  test('shows the empty state for an empty feed', async ({ page }) => {
    await gotoLatest(page);

    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    await mockFeed(page, blogId, []);

    await gotoLatest(page, `/?blog=${blogId}`);

    await expect(page.locator('#blog-status-text')).toHaveText('0 items in this feed');
    await expect(page.locator('#blog-items .row')).toHaveCount(0);
    await expect(page.locator('#blog-empty-state')).toBeVisible();
    await expect(page.locator('#feed-progress')).toBeHidden();
    await expect(page.locator('#blog-view')).not.toHaveAttribute('aria-busy', 'true');
  });

  test('shows the error state and the direct feed link', async ({ page }) => {
    await gotoLatest(page);

    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    const feedUrl = await link.getAttribute('data-feed-url');
    await mockFeed(page, blogId, [], { status: 500 });

    await gotoLatest(page, `/?blog=${blogId}`);

    await expect(page.locator('#blog-status-text')).toHaveText(
      'Could not load this feed right now.'
    );
    await expect(page.locator('#blog-status-link')).toBeVisible();
    await expect(page.locator('#blog-status-link')).toHaveAttribute('href', feedUrl);
    await expect(page.locator('#blog-items .row')).toHaveCount(0);
    await expect(page.locator('#blog-empty-state')).toBeHidden();
    await expect(page.locator('#feed-progress')).toBeHidden();
  });

  test('shows the loading progress while the feed is pending', async ({ page }) => {
    await gotoLatest(page);

    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    await mockFeed(page, blogId, syntheticFeedItems(), { delay: 600 });

    await link.click();

    await expect(page.locator('#feed-progress')).toBeVisible();
    await expect(page.locator('#blog-view')).toHaveAttribute('aria-busy', 'true');

    await expect(page.locator('#blog-status-text')).toHaveText('2 items in this feed');
    await expect(page.locator('#feed-progress')).toBeHidden();
    await expect(page.locator('#blog-view')).not.toHaveAttribute('aria-busy', 'true');
  });

  test('caches feed items for the rest of the visit', async ({ page }) => {
    await gotoLatest(page);

    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    let requests = 0;

    await page.route(`**/feeds/${blogId}.json`, async (route) => {
      requests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ generatedAt: '', items: syntheticFeedItems() }),
      });
    });

    await link.click();
    await expect(page.locator('#blog-status-text')).toHaveText('2 items in this feed');

    await page.locator('#back-to-latest').click();
    await expect(page.locator('#latest-view')).toBeVisible();

    await link.click();
    await expect(page.locator('#blog-status-text')).toHaveText('2 items in this feed');
    expect(requests).toBe(1);
  });

  test('syncs the view when pageshow is persisted', async ({ page }) => {
    await gotoLatest(page);

    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    await mockFeed(page, blogId, syntheticFeedItems());

    await link.click();
    await expect(page.locator('#blog-view')).toBeVisible();

    await page.evaluate(() => {
      history.pushState({}, '', '/');
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });

    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#blog-view')).toBeHidden();
    await expect.poll(() => currentBlogId(page)).toBeNull();
  });

  test('serves the real per-blog feed endpoint', async ({ page, request }) => {
    await gotoLatest(page);
    const link = page.locator('#blog-list .blog-link').first();
    const blogId = await link.getAttribute('data-blog-id');
    const blogTitle = await link.getAttribute('data-blog-title');

    const response = await request.get(`/feeds/${blogId}.json`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');

    const payload = await response.json();
    expect(payload).toHaveProperty('generatedAt');
    expect(payload.blog.title).toBe(blogTitle);
    expect(Array.isArray(payload.items)).toBe(true);
  });
});
