import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { accountCounts, defaultAccount } from './account-support.ts';
import { blogUrl, data, gotoBlog, gotoLatest, latestUrl, sampleBlogWithItems } from './support.ts';

const blogCount = accountCounts(defaultAccount).blogs;
const directoryPageUrl = `/a/${defaultAccount.id}/blogs/`;
const fragmentPath = `/a/${defaultAccount.id}/directory/`;

function countFragmentRequests(page: Page): () => number {
  let count = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === fragmentPath) count += 1;
  });
  return () => count;
}

async function waitForDirectory(page: Page): Promise<void> {
  await expect(page.locator('#blog-list .blog-link')).toHaveCount(blogCount);
}

test.describe('lazy blog directory (#66)', () => {
  test('loads the directory from one shared fragment on desktop', async ({ page }) => {
    const fragmentRequests = countFragmentRequests(page);

    await gotoLatest(page);
    await waitForDirectory(page);

    expect(fragmentRequests()).toBe(1);
    await expect(page.locator('.blog-nav')).not.toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('#blog-list-loading')).toBeHidden();
    await expect(page.locator('#blog-list-error')).toBeHidden();
    await expect(page.locator('#blog-count')).toHaveText(`${blogCount} blogs`);
  });

  test('page HTML ships only the shell and the fragment carries the list', async ({ page }) => {
    const blog = sampleBlogWithItems();

    const pageResponse = await page.request.get(blogUrl(blog.id));
    expect(pageResponse.status()).toBe(200);
    const html = await pageResponse.text();
    expect(html).toContain('id="blog-list-loading"');
    expect(html).not.toContain('class="blog-link"');
    expect(html).not.toContain('data-host=');
    expect(html).not.toContain('data-blog-key=');
    // Post rows keep their own data-blog-id; the sidebar shell must not.
    const aside = html.slice(html.indexOf('id="blog-sidebar"'), html.indexOf('id="main-content"'));
    expect(aside).not.toContain('data-blog-id=');

    const fragmentResponse = await page.request.get(fragmentPath);
    expect(fragmentResponse.status()).toBe(200);
    const fragment = await fragmentResponse.text();
    expect(fragment).toContain('id="blog-list"');
    expect(fragment.match(/class="blog-link"/g)).toHaveLength(blogCount);
    expect(fragment).toContain('data-host=');
    expect(fragment).not.toContain('data-blog-key=');
    expect(fragment).not.toContain('data-blog-id=');
    expect(fragment).not.toContain('aria-current');
    // The blog page's own content is a few KB; the directory it used to
    // embed is larger than the whole shell page that replaces it.
    expect(html.length).toBeLessThan(fragment.length + html.length / 2);
  });

  test('filter counts, host matching, and the empty state work after lazy load', async ({
    page,
  }) => {
    await gotoLatest(page);
    await waitForDirectory(page);

    await page.locator('#blog-filter').fill('notes01.example');
    await expect(page.locator('#blog-count')).toHaveText(`1 of ${blogCount} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(1);
    await expect(page.locator('#blog-list-empty')).toBeHidden();

    await page.locator('#blog-filter').fill('Field Notes 02');
    await expect(page.locator('#blog-count')).toHaveText(`1 of ${blogCount} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(1);

    await page.locator('#blog-filter').fill('zzzz-no-such-blog-zzzz');
    await expect(page.locator('#blog-count')).toHaveText(`0 of ${blogCount} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(0);
    await expect(page.locator('#blog-list-empty')).toBeVisible();
  });

  test('the Arabic directory filters by host after lazy load', async ({ page }) => {
    await gotoLatest(page, latestUrl('ar'));
    await waitForDirectory(page);

    await page.locator('#blog-filter').fill('notes01.example');

    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(1);
    await expect(page.locator('#blog-count')).toContainText('1');
    await expect(page.locator('#blog-list .blog-link').first()).toHaveAttribute(
      'href',
      `/ar/a/${defaultAccount.id}/blog/notes01-example/`,
    );
  });

  test('aria-current is set from the URL after insert and after navigation', async ({ page }) => {
    const blog = sampleBlogWithItems();

    await gotoBlog(page, blog.id);
    await waitForDirectory(page);

    const current = page.locator('#blog-list .blog-link[aria-current="true"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute('href', blogUrl(blog.id));

    const other = page.locator('#blog-list .blog-link').nth(1);
    const otherHref = (await other.getAttribute('href')) ?? '';
    await other.click();
    await expect(page).toHaveURL(otherHref);
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute('href', otherHref);

    await page.locator('.brand').click();
    await expect(page).toHaveURL(latestUrl());
    await expect(current).toHaveCount(0);
  });

  test('the parsed directory node is reused across navigations', async ({ page }) => {
    const fragmentRequests = countFragmentRequests(page);

    await gotoLatest(page);
    await waitForDirectory(page);

    await page.evaluate(() => {
      const list = document.querySelector('#blog-list');
      (window as unknown as { __directoryNode?: Element | null }).__directoryNode = list;
      const nav = document.querySelector('.blog-nav');
      if (nav) nav.scrollTop = 400;
    });

    // Click a link already visible at that scroll offset by coordinates:
    // a locator click would scroll the nav back to the top first.
    const target = await page.locator('.blog-nav').evaluate((nav) => {
      const bounds = nav.getBoundingClientRect();
      for (const link of nav.querySelectorAll('.blog-link')) {
        const rect = link.getBoundingClientRect();
        if (rect.top >= bounds.top + 4 && rect.bottom <= bounds.bottom - 4) {
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
      return null;
    });
    expect(target).not.toBeNull();
    if (!target) throw new Error('no visible sidebar link');
    await page.mouse.click(target.x, target.y);
    await expect(page.locator('#blog-title')).toBeVisible();
    await waitForDirectory(page);

    const reused = await page.evaluate(() => {
      const stored = (window as unknown as { __directoryNode?: Element | null }).__directoryNode;
      return stored !== null && stored === document.querySelector('#blog-list');
    });
    expect(reused).toBe(true);
    expect(fragmentRequests()).toBe(1);
    await expect
      .poll(() => page.locator('.blog-nav').evaluate((element) => element.scrollTop))
      .toBe(400);

    await page.locator('.brand').click();
    await expect(page.locator('#post-list .row').first()).toBeVisible();
    await waitForDirectory(page);
    expect(fragmentRequests()).toBe(1);
  });

  test('a fragment failure shows an error link to the directory page', async ({ page }) => {
    await page.route(/\/directory\/$/, (route) => route.abort());

    // Not gotoLatest: it waits for the directory this test breaks.
    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });
    await page.locator('#post-list .row').first().waitFor({ state: 'attached' });

    const error = page.locator('#blog-list-error');
    await expect(error).toBeVisible();
    const link = error.locator('a');
    await expect(link).toHaveAttribute('href', directoryPageUrl);

    await page.unroute(/\/directory\/$/);
    await link.click();

    await expect(page).toHaveURL(directoryPageUrl);
    await waitForDirectory(page);
  });

  test('the directory page filters with JavaScript', async ({ page }) => {
    await page.goto(directoryPageUrl, { waitUntil: 'domcontentloaded' });
    await waitForDirectory(page);

    await expect(page.locator('#directory-heading')).toBeVisible();

    await page.locator('#blog-filter').fill('shared.example');
    await expect(page.locator('#blog-count')).toHaveText(`1 of ${blogCount} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(1);
  });
});

test.describe('lazy blog directory on compact screens (#66)', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('fetches only on first drawer intent', async ({ page }) => {
    const fragmentRequests = countFragmentRequests(page);

    await gotoLatest(page);
    await page.waitForTimeout(300);

    expect(fragmentRequests()).toBe(0);
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(0);

    await page.locator('#sidebar-toggle').click();
    await expect
      .poll(() =>
        page.locator('#blog-sidebar').evaluate((element) => element.matches(':popover-open')),
      )
      .toBe(true);
    await waitForDirectory(page);

    expect(fragmentRequests()).toBe(1);
    await expect(page.locator('#blog-list .blog-link').first()).toBeVisible();
  });
});

test.describe('directory page without JavaScript (#66)', () => {
  test.use({ javaScriptEnabled: false });

  test('the shell links to a complete server-rendered directory page', async ({ page }) => {
    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('#blog-sidebar')).toBeVisible();
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(0);

    const link = page.locator(`.sidebar noscript a[href="${directoryPageUrl}"]`);
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(directoryPageUrl);
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(blogCount);
    await expect(page.locator('#directory-heading')).toBeVisible();

    const hrefs = await page
      .locator('#blog-list .blog-link')
      .evaluateAll((links) => links.map((item) => item.getAttribute('href') ?? ''));
    expect(hrefs.every((href) => /^\/a\/[^/]+\/blog\/[^/]+\/$/.test(href))).toBe(true);

    const blog = sampleBlogWithItems();
    await page.locator(`#blog-list .blog-link[href="${blogUrl(blog.id)}"]`).click();
    await expect(page).toHaveURL(blogUrl(blog.id));
    await expect(page.locator('#blog-items .row').first()).toBeAttached();
  });

  test('the Arabic directory page lists every blog', async ({ page }) => {
    const response = await page.goto(`/ar${directoryPageUrl}`, {
      waitUntil: 'domcontentloaded',
    });

    expect(response?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(data.blogs.length);
  });
});
