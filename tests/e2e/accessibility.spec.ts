import { test, expect } from './fixtures.ts';
import { blogUrl, gotoLatest, sampleBlogWithItems } from './support.ts';

test.describe('accessibility smoke checks', () => {
  test('exposes labels, landmarks, and dialog hooks', async ({ page }) => {
    await gotoLatest(page);

    await expect(page.getByRole('main')).toHaveAttribute('id', 'main-content');
    await expect(page.getByRole('navigation', { name: 'All blogs' })).toBeVisible();
    await expect(page.getByRole('search', { name: 'Search posts' })).toBeVisible();
    await expect(page.getByLabel('Search posts by title, blog name, or host')).toBeVisible();
    await expect(page.getByLabel('Filter blogs by name or site')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Latest posts' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Blogs' })).toBeVisible();
    await expect(page.locator('#reader')).toHaveAttribute('aria-labelledby', 'reader-title');
    await expect(page.locator('#latest-view')).toHaveAttribute('aria-labelledby', 'latest-heading');
  });

  test('the skip link landing clears the sticky app bar (#53)', async ({ page }) => {
    await gotoLatest(page);

    await page.keyboard.press('Tab');
    await expect(page.locator('a.skip-link')).toBeFocused();
    await page.keyboard.press('Enter');

    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#main-content');

    // Fragment scrolling aligns the target with the viewport top; without
    // scroll-padding the sticky app bar covers the landing spot.
    await expect
      .poll(async () => {
        const [barBox, mainBox] = await Promise.all([
          page.locator('.app-bar').boundingBox(),
          page.locator('#main-content').boundingBox(),
        ]);
        if (!barBox || !mainBox) return Number.NEGATIVE_INFINITY;
        return mainBox.y - (barBox.y + barBox.height);
      })
      .toBeGreaterThanOrEqual(-1);
  });

  test('gives post rows a heading and a reachable source link', async ({ page }) => {
    await gotoLatest(page);

    const firstRow = page.locator('#post-list .row').first();
    await expect(firstRow.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(firstRow.getByRole('link').first()).toHaveAttribute('href', /.+/);
  });
});

test.describe('drawer element and roles (#55)', () => {
  test('the wide sidebar is a complementary landmark on a neutral element', async ({ page }) => {
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    expect(await sidebar.evaluate((element) => element.tagName)).toBe('DIV');
    await expect(sidebar).toHaveAttribute('role', 'complementary');
    await expect(page.getByRole('complementary', { name: 'Blogs' })).toBeVisible();
  });

  test.describe('compact drawer', () => {
    test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

    test('the open drawer is a modal dialog with an accessible name', async ({ page }) => {
      await gotoLatest(page);

      await page.locator('#sidebar-toggle').click();

      const dialog = page.getByRole('dialog', { name: 'Blogs' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(await dialog.evaluate((element) => element.tagName)).toBe('DIV');
    });
  });
});

test.describe('reduced motion (#56)', () => {
  test.use({ reducedMotion: 'reduce' });

  test('micro-transitions and view transitions are disabled', async ({ page }) => {
    await gotoLatest(page);

    const durations = await page.evaluate(() => {
      const pick = (selector: string) => {
        const element = document.querySelector(selector);
        return element ? getComputedStyle(element).transitionDuration : 'missing';
      };
      return {
        toggle: pick('#theme-toggle'),
        row: pick('#post-list .row'),
        chevron: pick('.account-switch-chevron'),
        arrow: pick('.row-arrow svg'),
        blogLink: pick('.blog-link'),
        brandMark: pick('.brand-mark'),
      };
    });

    for (const [name, value] of Object.entries(durations)) {
      const parts = value.split(',').map((part) => part.trim());
      expect(parts, `${name} transition durations`).toEqual(parts.map(() => '0s'));
    }

    const viewTransitionRule = await page.evaluate(() => {
      const visit = (rules: CSSRuleList): string[] => {
        const found: string[] = [];
        for (const rule of rules) {
          if (rule instanceof CSSMediaRule) {
            if (rule.conditionText.includes('prefers-reduced-motion')) {
              found.push(...visit(rule.cssRules));
            }
          } else if (
            rule instanceof CSSStyleRule &&
            rule.selectorText.includes('view-transition')
          ) {
            found.push(rule.style.getPropertyValue('animation-name'));
          }
        }
        return found;
      };
      const found: string[] = [];
      for (const sheet of document.styleSheets) {
        try {
          found.push(...visit(sheet.cssRules));
        } catch {
          // Cross-origin sheets cannot be read; the site ships one same-origin sheet.
        }
      }
      return found;
    });

    expect(viewTransitionRule.length).toBeGreaterThan(0);
    expect(viewTransitionRule).toContain('none');
  });
});

test.describe('coarse-pointer targets (#57)', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('directory links get the enlarged 44px touch target', async ({ page }) => {
    await gotoLatest(page);

    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);

    const link = page.locator('#blog-list .blog-link').first();
    await page.locator('#sidebar-toggle').click();
    await expect(link).toBeVisible();

    const metrics = await link.evaluate((element) => ({
      minBlockSize: getComputedStyle(element).minBlockSize,
      height: element.getBoundingClientRect().height,
    }));
    expect(metrics.minBlockSize).toBe('44px');
    expect(metrics.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('accessibility on a blog page', () => {
  test('a blog page has one h1 and labelled landmarks', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByRole('main')).toHaveAttribute('id', 'main-content');
    await expect(page.getByRole('navigation', { name: 'All blogs' })).toBeVisible();
  });

  test(
    'the reader dialog has an accessible name on a blog page',
    { tag: '@red' },
    async ({ page }) => {
      const blog = sampleBlogWithItems();
      await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

      await expect(page.locator('#reader')).toHaveAttribute('aria-labelledby', /^(?!\s*$).+/);
    },
  );

  test('the skip link targets main content on both pages', { tag: '@red' }, async ({ page }) => {
    await gotoLatest(page);
    await expect(page.locator('a.skip-link')).toHaveAttribute('href', '#main-content');
    await expect(page.locator('#main-content')).toHaveCount(1);

    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('a.skip-link')).toHaveAttribute('href', '#main-content');
    await expect(page.locator('#main-content')).toHaveCount(1);
  });
});
