import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import {
  blogUrl,
  gotoBlog,
  gotoLatest,
  latestUrl,
  mockImages,
  sampleBlogWithItems,
} from './support.ts';

const blog = sampleBlogWithItems();

const sidebarLink = (page: Page) =>
  page.locator(`#blog-list .blog-link[href="${blogUrl(blog.id)}"]`);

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

    const href = await page.locator('#blog-list .blog-link').first().getAttribute('href');

    expect(href).toMatch(/^\/a\/[^/]+\/blog\/[^/]+\/$/);
  });

  test(
    'the current blog is marked aria-current on direct load',
    { tag: '@red' },
    async ({ page }) => {
      await gotoBlog(page, blog.id);

      const current = page.locator(
        '#blog-list .blog-link[aria-current]:not([aria-current="false"])',
      );

      await expect(current).toHaveCount(1);
      await expect(current).toHaveAttribute('href', blogUrl(blog.id));
    },
  );

  test('navigating from home does not reload the document', async ({ page }) => {
    await gotoLatest(page);
    await page.evaluate(() => {
      window.__auditMarker = 'kept';
    });

    await clickBlogLink(page);

    expect(await page.evaluate(() => window.__auditMarker)).toBe('kept');
  });

  test('navigation updates the document title and canonical', { tag: '@red' }, async ({ page }) => {
    await openBlogFromHome(page);

    expect(await page.title()).toContain(blog.title);

    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical?.endsWith(blogUrl(blog.id))).toBe(true);
  });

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

  test('focus lands on the main landmark after navigating home', async ({ page }) => {
    await gotoBlog(page, blog.id);

    await page.locator('.brand').click();

    await expect(page).toHaveURL(latestUrl());
    await expect(page.locator('#main-content')).toBeFocused();
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  });

  test('first load does not steal focus', async ({ page }) => {
    await gotoLatest(page);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);

    await gotoBlog(page, blog.id);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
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

test.describe('navigation lifecycle', () => {
  test('DOM and listener counts stay bounded across repeated navigations', async ({ page }) => {
    test.setTimeout(120_000);
    await mockImages(page);

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.enable');

    const counters = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      await page.waitForTimeout(50);
      await cdp.send('HeapProfiler.collectGarbage');
      return cdp.send('Memory.getDOMCounters');
    };

    await gotoLatest(page);

    // Count page-load events from a listener registered after the app's own,
    // so a rising count proves each navigation's init has already run.
    await page.evaluate(() => {
      window.__pageLoads = 0;
      document.addEventListener('astro:page-load', () => {
        window.__pageLoads = (window.__pageLoads ?? 0) + 1;
      });
    });

    const pageLoads = () => page.evaluate(() => window.__pageLoads ?? 0);

    const navigateAndWaitInit = async (click: () => Promise<void>) => {
      const before = await pageLoads();
      await click();
      await page.waitForFunction((count) => (window.__pageLoads ?? 0) > count, before);
    };

    // One cycle is two ClientRouter navigations: home -> blog -> home.
    const cycle = async () => {
      await navigateAndWaitInit(() => sidebarLink(page).click());
      await expect(page.locator('#blog-title')).toHaveText(blog.title);
      await navigateAndWaitInit(() => page.locator('.brand').click());
      await expect(page).toHaveURL(latestUrl());
      await expect(page.locator('#post-list .row').first()).toBeVisible();
    };

    // Warm up (6 navigations), take the baseline on the home page, then run
    // 24 more navigations for 30 in total and measure again on the home page.
    for (let i = 0; i < 3; i += 1) await cycle();
    const baseline = await counters();

    for (let i = 0; i < 12; i += 1) await cycle();
    const after = await counters();

    console.log(
      `#68 DOM counters baseline=${JSON.stringify(baseline)} after30=${JSON.stringify(after)}`,
    );

    expect(
      after.jsEventListeners,
      `jsEventListeners grew from ${baseline.jsEventListeners} to ${after.jsEventListeners}`,
    ).toBeLessThanOrEqual(baseline.jsEventListeners + 10);
    expect(after.nodes, `nodes grew from ${baseline.nodes} to ${after.nodes}`).toBeLessThanOrEqual(
      Math.ceil(baseline.nodes * 1.05) + 50,
    );
  });
});
