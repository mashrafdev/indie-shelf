import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import {
  blogIdFromHref,
  blogUrl,
  data,
  gotoBlog,
  gotoLatest,
  mockImages,
  sampleBlogWithItems,
  waitForDirectory,
} from './support.ts';

const contentVisibilityOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => getComputedStyle(element).contentVisibility);

async function scrollListToBottom(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const step = Math.max(200, window.innerHeight * 0.8);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

test.describe('long-list rendering (#67)', () => {
  test('post rows and directory items skip offscreen rendering', async ({ page }) => {
    await gotoLatest(page);

    await expect.poll(() => contentVisibilityOf(page, '#post-list .row')).toBe('auto');
    await expect.poll(() => contentVisibilityOf(page, '#blog-list > li')).toBe('auto');

    const intrinsic = await page
      .locator('#post-list .row')
      .first()
      .evaluate((element) => getComputedStyle(element).containIntrinsicSize);
    expect(intrinsic).toContain('auto');

    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);
    await expect.poll(() => contentVisibilityOf(page, '#blog-items .row')).toBe('auto');
  });

  test('home list scrolls to the bottom and back with a stable height', async ({ page }) => {
    // Broken thumbnails remove themselves and shrink their row; mock images
    // so height changes can only come from skipped-row sizing.
    await mockImages(page);
    await gotoLatest(page);

    const rows = page.locator('#post-list .row');
    const lastRow = rows.last();
    await expect(rows).toHaveCount(data.posts.length);

    const initialHeight = await page.evaluate(() => document.documentElement.scrollHeight);

    await scrollListToBottom(page);
    await expect(lastRow).toBeVisible();
    const lastRect = await lastRow.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, viewport: window.innerHeight };
    });
    expect(lastRect.top).toBeLessThan(lastRect.viewport);
    expect(lastRect.bottom).toBeGreaterThan(0);

    const afterFirstPass = await page.evaluate(() => document.documentElement.scrollHeight);
    // Skipped rows start at their intrinsic-size estimate (tuned to the real
    // median row height); once rendered the browser remembers the true size,
    // so the total may drift only slightly while estimates are replaced.
    expect(Math.abs(afterFirstPass - initialHeight)).toBeLessThanOrEqual(initialHeight * 0.05);

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(rows.first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

    await scrollListToBottom(page);
    const afterSecondPass = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(Math.abs(afterSecondPass - afterFirstPass)).toBeLessThanOrEqual(2);
  });

  test('search filtering and find-in-page reveal survive skipped rows', async ({ page }) => {
    const supported = await page.evaluate(() => 'onbeforematch' in HTMLElement.prototype);
    test.skip(!supported, 'hidden="until-found" is not supported in this browser');

    await gotoLatest(page);
    await page.locator('#q').fill('zzzz-no-such-post-zzzz');

    const hiddenRow = page.locator('#post-list .row[hidden]').first();
    await expect(hiddenRow).toHaveAttribute('hidden', 'until-found');
    // Filtered rows must stay hidden for find-in-page: the until-found
    // content-visibility must not be overridden by the row skipping rule.
    await expect
      .poll(() => hiddenRow.evaluate((element) => getComputedStyle(element).contentVisibility))
      .toBe('hidden');
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(0);

    await hiddenRow.evaluate((row) => {
      row.dispatchEvent(new Event('beforematch', { bubbles: true }));
    });

    await expect(page.locator('#q')).toHaveValue('');
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(data.posts.length);
    await expect.poll(() => contentVisibilityOf(page, '#post-list .row')).toBe('auto');
  });
});

test.describe('selected-blog reveal with skipped directory items (#67)', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('opening the drawer reveals a selected blog deep in the directory', async ({ page }) => {
    await gotoLatest(page);

    // Compact screens fetch the directory on drawer intent (#66).
    await page.locator('#sidebar-toggle').click();
    await waitForDirectory(page);
    const deepBlogId = blogIdFromHref(
      await page.locator('#blog-list .blog-link').last().getAttribute('href'),
    );
    expect(deepBlogId).toBeTruthy();

    await page.goto(blogUrl(deepBlogId), { waitUntil: 'domcontentloaded' });
    await page.locator('#blog-title').waitFor({ state: 'attached' });

    await page.locator('#sidebar-toggle').click();
    await expect(page.locator('#blog-filter')).toBeFocused();

    const selected = page.locator('#blog-list .blog-link[aria-current="true"]');
    await expect(selected).toHaveCount(1);
    await expect
      .poll(async () =>
        selected.evaluate((element) => {
          const nav = element.closest('.blog-nav');
          if (!nav) return false;
          const navRect = nav.getBoundingClientRect();
          const rect = element.getBoundingClientRect();
          return rect.top >= navRect.top - 1 && rect.bottom <= navRect.bottom + 1;
        }),
      )
      .toBe(true);
  });
});
