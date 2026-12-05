import { test, expect } from './fixtures.ts';
import {
  blogUrl,
  firstReaderRow,
  gotoLatest,
  latestUrl,
  mockArticles,
  sampleBlogWithItems,
  urlKey,
} from './support.ts';

test.describe('locales and direction', () => {
  test('English stays the default at the default account home with an LTR document', async ({ page }) => {
    await gotoLatest(page);

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#latest-heading')).toHaveText('Latest posts');
    await expect(page.locator('#lang-switch')).toHaveAttribute('href', latestUrl('ar'));
  });

  test('serves an Arabic home page with translated copy and RTL direction', async ({
    page,
  }) => {
    const response = await page.goto(latestUrl('ar'), { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);

    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#latest-heading')).toHaveText('أحدث المقالات');
    await expect(page.locator('#blogs-heading')).toHaveText('المدونات');
    await expect(page.locator('#lang-switch')).toHaveAttribute('href', latestUrl());
    await expect(page.getByLabel('ابحث في المقالات بالعنوان أو اسم المدونة')).toBeVisible();

    const href = await page
      .locator('#blog-list .blog-link')
      .first()
      .getAttribute('href');
    expect(href).toMatch(/^\/ar\/a\/[^/]+\/blog\/[^/]+\/$/);
  });

  test('Arabic blog pages keep their own locale prefix in navigation', async ({ page }) => {
    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id, 'ar'), {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.locator('#blog-title')).toHaveText(blog.title);
    await expect(page.locator('#back-to-latest')).toHaveAttribute('href', latestUrl('ar'));
    await expect(page.locator('#lang-switch')).toHaveAttribute(
      'href',
      blogUrl(blog.id)
    );
    await expect(page.locator('#blog-status-text')).toContainText('في هذه الخلاصة');
  });

  test('the language switch keeps the route and survives a client navigation', async ({
    page,
  }) => {
    await gotoLatest(page);
    await page.evaluate(() => {
      window.__i18nMarker = 'kept';
    });

    await page.locator('#lang-switch').click();

    await expect(page).toHaveURL(latestUrl('ar'));
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#latest-heading')).toHaveText('أحدث المقالات');
    expect(await page.evaluate(() => window.__i18nMarker)).toBe('kept');

    await page.locator('#lang-switch').click();

    await expect(page).toHaveURL(latestUrl());
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#latest-heading')).toHaveText('Latest posts');
  });

  test('search counts use Arabic plural forms', async ({ page }) => {
    await page.goto(latestUrl('ar'), { waitUntil: 'domcontentloaded' });
    await page.locator('#post-list .row').first().waitFor({ state: 'attached' });

    await page.locator('#q').fill('zzzz-no-such-post-zzzz');

    await expect(page.locator('#count')).toHaveText('لا مقالات');
    await expect(page.locator('#empty-state')).toHaveText(
      'لا توجد مقالات تطابق هذه المرشحات.'
    );
  });

  test('the Arabic reader uses localized chrome', async ({ page }) => {
    await page.goto(latestUrl('ar'), { waitUntil: 'domcontentloaded' });
    await page.locator('#post-list .row').first().waitFor({ state: 'attached' });

    const row = firstReaderRow(page);
    const info = await row.evaluate((element) => {
      const link = element.querySelector('a.title');
      if (!link) throw new Error('missing title link');
      return {
        blogId: element.dataset.blogId || '',
        href: link.getAttribute('href') ?? '',
      };
    });

    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<p>نص المقالة المخزنة.</p>',
    });
    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-body')).toContainText('نص المقالة المخزنة.');
    await expect(page.locator('#reader-close')).toHaveAttribute(
      'aria-label',
      'إغلاق المقالة'
    );
    await expect(page.locator('#reader-original')).toContainText('فتح المقالة الأصلية');
  });
});

test.describe('RTL drawer', () => {
  // Position assertions are about the final drawer, not the slide animation.
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('opens the compact drawer from the inline-start (right) edge', async ({
    page,
  }) => {
    await page.goto(latestUrl('ar'), { waitUntil: 'domcontentloaded' });

    const sidebar = page.locator('#blog-sidebar');
    await page.locator('#sidebar-toggle').click();
    await expect
      .poll(() => sidebar.evaluate((element) => element.matches(':popover-open')))
      .toBe(true);

    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    // The drawer animates in; wait for the transform to settle before
    // measuring its anchored edge.
    await expect
      .poll(() =>
        sidebar.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return rect.left + rect.width;
        })
      )
      .toBeGreaterThan(clientWidth - 20);
    const box = await sidebar.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('missing sidebar box');

    // Anchored to the inline-start (right) edge, minus any scrollbar gutter,
    // so it must not sit flush with the left edge like the LTR drawer.
    expect(box.x).toBeGreaterThan(0);
    expect(box.x + box.width).toBeGreaterThan(clientWidth - 20);
    await expect(page.locator('#sidebar-close')).toHaveAttribute(
      'aria-label',
      'إغلاق المدونات'
    );
  });
});
