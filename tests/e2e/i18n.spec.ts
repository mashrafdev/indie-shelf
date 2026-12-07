import { test, expect } from './fixtures.ts';
import { accountHomePath } from './account-support.ts';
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
  test('English stays the default at the default account home with an LTR document', async ({
    page,
  }) => {
    await gotoLatest(page);

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#latest-heading')).toHaveText('Latest posts');
    await expect(page.locator('#lang-switch')).toHaveAttribute('href', latestUrl('ar'));
  });

  test('serves an Arabic home page with translated copy and RTL direction', async ({ page }) => {
    const response = await page.goto(latestUrl('ar'), { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);

    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#latest-heading')).toHaveText('أحدث المقالات');
    await expect(page.locator('#blogs-heading')).toHaveText('المدونات');
    await expect(page.locator('#lang-switch')).toHaveAttribute('href', latestUrl());
    await expect(page.getByLabel('ابحث في المقالات بالعنوان أو اسم المدونة')).toBeVisible();

    const href = await page.locator('#blog-list .blog-link').first().getAttribute('href');
    expect(href).toMatch(/^\/ar\/a\/[^/]+\/blog\/[^/]+\/$/);
  });

  test('Arabic blog pages keep their own locale prefix in navigation', async ({ page }) => {
    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id, 'ar'), {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.locator('#blog-title')).toHaveText(blog.title);
    await expect(page.locator('#back-to-latest')).toHaveAttribute('href', latestUrl('ar'));
    await expect(page.locator('#lang-switch')).toHaveAttribute('href', blogUrl(blog.id));
    await expect(page.locator('#blog-status-text')).toContainText('في هذه الخلاصة');
  });

  test('the language switch keeps the route and survives a client navigation', async ({ page }) => {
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
    await expect(page.locator('#empty-state')).toHaveText('لا توجد مقالات تطابق هذه المرشحات.');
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
    await expect(page.locator('#reader-close')).toHaveAttribute('aria-label', 'إغلاق المقالة');
    await expect(page.locator('#reader-original')).toContainText('فتح المقالة الأصلية');
  });
});

test.describe('RTL drawer', () => {
  // Position assertions are about the final drawer, not the slide animation.
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('opens the compact drawer from the inline-start (right) edge', async ({ page }) => {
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
        }),
      )
      .toBeGreaterThan(clientWidth - 20);
    const box = await sidebar.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('missing sidebar box');

    // Anchored to the inline-start (right) edge, minus any scrollbar gutter,
    // so it must not sit flush with the left edge like the LTR drawer.
    expect(box.x).toBeGreaterThan(0);
    expect(box.x + box.width).toBeGreaterThan(clientWidth - 20);
    await expect(page.locator('#sidebar-close')).toHaveAttribute('aria-label', 'إغلاق المدونات');
  });

  test('the RTL drawer sits flush with the viewport edge (#58)', async ({ page }) => {
    await page.goto(latestUrl('ar'), { waitUntil: 'domcontentloaded' });

    const sidebar = page.locator('#blog-sidebar');
    await page.locator('#sidebar-toggle').click();
    await expect
      .poll(() => sidebar.evaluate((element) => element.matches(':popover-open')))
      .toBe(true);

    // The classic-scrollbar gutter must not leave a gap at the anchored
    // (right) edge: the drawer background reaches the viewport edge.
    await expect
      .poll(async () => {
        const box = await sidebar.boundingBox();
        return box ? box.x + box.width : 0;
      })
      .toBeGreaterThan(388);
    const box = await sidebar.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('missing sidebar box');
    expect(Math.abs(box.x + box.width - 390)).toBeLessThanOrEqual(1.5);
  });

  test('the full-screen RTL reader covers the content viewport exactly (#58)', async ({
    page,
  }) => {
    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id, 'ar'), { waitUntil: 'domcontentloaded' });
    await page.locator('#blog-items .row').first().waitFor({ state: 'attached' });

    const row = page.locator('#blog-items .row[data-blog-id]:has(a.title[href^="http"])').first();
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

    const geometry = await page.locator('#reader').evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, right: rect.right, innerWidth: window.innerWidth };
    });
    // No scrollbar-width shift: the sheet starts at the left edge and
    // its right edge lands within one classic-scrollbar width of the
    // viewport edge (the reserved gutter strip may show the backdrop,
    // but nothing is clipped off either side as before).
    expect(Math.abs(geometry.x)).toBeLessThanOrEqual(1.5);
    expect(geometry.right).toBeGreaterThanOrEqual(geometry.innerWidth - 17);
    expect(geometry.right).toBeLessThanOrEqual(geometry.innerWidth + 1.5);
  });
});

test.describe('pluralized count strings (#45)', () => {
  test('the Arabic two-blog home description uses the dual form', async ({ page }) => {
    await page.goto(accountHomePath('work', 'ar'), { waitUntil: 'domcontentloaded' });

    const description = await page
      .locator('meta[name="description"]')
      .getAttribute('content');
    expect(description).toContain('مدونتين شخصيتين');
    expect(description).not.toContain('2 مدونة شخصية');
  });

  test('the Arabic filtered count pluralizes on the two-blog total', async ({ page }) => {
    await page.goto(accountHomePath('work', 'ar'), { waitUntil: 'domcontentloaded' });
    await page.locator('#blog-list .blog-link').first().waitFor({ state: 'attached' });

    await page.locator('#blog-filter').fill('zzzz-no-such-blog-zzzz');
    await expect(page.locator('#blog-count')).toHaveText('0 من مدونتين');

    const host = await page
      .locator('#blog-list > li')
      .first()
      .evaluate((item) => item.dataset.host || '');
    expect(host).not.toBe('');
    await page.locator('#blog-filter').fill(host);
    await expect(page.locator('#blog-count')).toHaveText('1 من مدونتين');
  });
});

test.describe('content language and fonts (#46, #47, #48)', () => {
  test('Arabic content gets an Arabic font stack on English pages (#46)', async ({ page }) => {
    await gotoLatest(page);

    const stacks = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.lang = 'ar';
      probe.textContent = 'مدونة عربية';
      document.body.append(probe);
      const probeStyle = getComputedStyle(probe);
      const result = {
        body: getComputedStyle(document.body).fontFamily,
        probe: probeStyle.fontFamily,
        probeSpacing: probeStyle.letterSpacing,
      };
      probe.remove();
      return result;
    });

    expect(stacks.body).toContain('Noto Naskh Arabic');
    expect(stacks.probe.startsWith('"Noto Naskh Arabic"')).toBe(true);
    expect(stacks.probeSpacing).toBe('normal');
  });

  test('Latin content carries lang="en" on Arabic pages (#47)', async ({ page }) => {
    await page.goto(latestUrl('ar'), { waitUntil: 'domcontentloaded' });
    await page.locator('#post-list .row').first().waitFor({ state: 'attached' });

    await expect(page.locator('#blog-list .blog-name').first()).toHaveAttribute('lang', 'en');
    await expect(page.locator('#post-list a.title').first()).toHaveAttribute('lang', 'en');
    await expect(page.locator('#post-list .desc').first()).toHaveAttribute('lang', 'en');
    await expect(page.locator('#post-list .row-source-name').first()).toHaveAttribute(
      'lang',
      'en',
    );

    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id, 'ar'), { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#blog-title')).toHaveAttribute('lang', 'en');
  });

  test('Latin content needs no lang attribute on English pages (#47)', async ({ page }) => {
    await gotoLatest(page);

    await expect(page.locator('#post-list a.title').first()).not.toHaveAttribute('lang', /.*/);
    await expect(page.locator('#blog-list .blog-name').first()).not.toHaveAttribute('lang', /.*/);
  });

  test('the reader tags the article body language (#47)', async ({ page }) => {
    await gotoLatest(page);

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
      [urlKey(info.href)]: '<p>نص المقالة المخزنة بالعربية.</p>',
    });
    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-body')).toContainText('نص المقالة المخزنة بالعربية.');
    await expect(page.locator('#reader-body')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('#reader-title')).not.toHaveAttribute('lang', /.*/);
  });

  test('the Arabic reader tags an English article body (#47)', async ({ page }) => {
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
      [urlKey(info.href)]: '<p>Stored English article body text.</p>',
    });
    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-body')).toContainText('Stored English article body text.');
    await expect(page.locator('#reader-body')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#reader-title')).toHaveAttribute('lang', 'en');
  });

  test('the footer credits the font each locale actually uses (#48)', async ({ page }) => {
    await gotoLatest(page);

    const englishLink = page.locator('.footer-credit a');
    await expect(englishLink).toHaveText('IBM Plex Mono');
    await expect(englishLink).toHaveAttribute('href', /ibmplexmono/);

    await page.goto(latestUrl('ar'), { waitUntil: 'domcontentloaded' });

    const arabicLink = page.locator('.footer-credit a');
    await expect(arabicLink).toHaveText('Noto Naskh Arabic');
    await expect(arabicLink).toHaveAttribute('href', /notonaskharabic/);
    await expect(page.locator('.footer-credit')).not.toContainText('IBM Plex Mono');
  });
});
