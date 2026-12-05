import { test, expect } from './fixtures.ts';
import { defaultAccount } from './account-support.ts';
import { data, gotoLatest, latestUrl, mockImages } from './support.ts';

test.describe('initial render', () => {
  test('renders the latest view from the cached snapshot', async ({ page }) => {
    await gotoLatest(page);

    await expect(page).toHaveTitle(`${defaultAccount.name} · Webring Daily`);
    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#blog-view')).toBeHidden();

    await expect(page.locator('#post-list .row')).toHaveCount(data.posts.length);
    await expect(page.locator('#count')).toHaveText(`${data.posts.length} posts`);

    const firstPost = data.posts[0];
    const firstRow = page.locator('#post-list .row').first();
    await expect(firstRow.locator('a.title')).toHaveText(firstPost.title);
    await expect(firstRow.locator('a.title')).toHaveAttribute('href', firstPost.link);
    await expect(firstRow.locator('.row-source-name')).toHaveText(firstPost.site);
    await expect(firstRow.locator('.meta time')).toHaveAttribute(
      'datetime',
      firstPost.date ?? ''
    );

    await expect(page.locator('#blog-list .blog-link')).toHaveCount(data.blogs.length);
    await expect(page.locator('#blog-count')).toHaveText(`${data.blogs.length} blogs`);
    await expect(page.locator('#blog-list-empty')).toBeHidden();

    await expect(page.locator('html')).toHaveClass(/\bjs\b/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://webring-daily.mashrafdev.workers.dev${latestUrl()}`
    );
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      new RegExp(`${data.blogs.length} personal blogs`)
    );
    await expect(page.locator('.app-status')).toContainText('Updated');
    await expect(page.locator('.footer-credit')).toContainText('Updated');
  });

  test('promotes only the first nearby thumbnail and lazy-loads the rest', async ({
    page,
  }) => {
    await mockImages(page);
    await gotoLatest(page);

    const firstImageIndex = data.posts.findIndex(
      (post) => typeof post.image === 'string' && post.image.trim()
    );
    const laterImageIndex = data.posts.findIndex(
      (post, index) =>
        index > firstImageIndex && typeof post.image === 'string' && post.image.trim()
    );

    if (firstImageIndex >= 0 && firstImageIndex < 6) {
      const promoted = page.locator('#post-list .row').nth(firstImageIndex).locator('img.thumb');
      await expect(promoted).toHaveAttribute('fetchpriority', 'high');
      expect(await promoted.evaluate((image) => image.getAttribute('loading'))).toBeNull();
    }

    if (laterImageIndex > firstImageIndex) {
      const lazy = page.locator('#post-list .row').nth(laterImageIndex).locator('img.thumb');
      await expect(lazy).toHaveAttribute('loading', 'lazy');
      expect(await lazy.evaluate((image) => image.getAttribute('fetchpriority'))).toBeNull();
    }
  });

  test('keeps the skip link and main landmark hooks', async ({ page }) => {
    await gotoLatest(page);

    await expect(page.locator('.skip-link')).toHaveAttribute('href', '#main-content');
    await expect(page.locator('main#main-content')).toHaveAttribute('tabindex', '-1');
    await expect(page.locator('#blogs-heading')).toHaveText('Blogs');
    await expect(page.locator('#latest-heading')).toHaveText('Latest posts');
  });
});
