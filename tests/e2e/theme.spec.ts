import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { blogUrl, gotoLatest, sampleBlogWithItems } from './support.ts';

const THEME_KEY = 'indie-shelf-theme';
const storedTheme = (page: Page) => page.evaluate((key) => localStorage.getItem(key), THEME_KEY);

test.describe('theme with a light system preference', () => {
  test.use({ colorScheme: 'light' });

  test('toggles through the system preference and persists the override', async ({ page }) => {
    await gotoLatest(page);

    const meta = page.locator('meta[name="color-scheme"]');
    const toggle = page.locator('#theme-toggle');

    await expect(meta).toHaveAttribute('content', 'light dark');
    await expect(toggle).toHaveAccessibleName('Use dark');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
      'light dark',
    );

    await toggle.click();

    await expect(meta).toHaveAttribute('content', 'dark');
    expect(await storedTheme(page)).toBe('dark');
    await expect(toggle).toHaveAccessibleName('Use light');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
      'dark',
    );

    await toggle.click();

    await expect(meta).toHaveAttribute('content', 'light dark');
    expect(await storedTheme(page)).toBeNull();
    await expect(toggle).toHaveAccessibleName('Use dark');
  });

  test('applies a stored override before the page body runs', async ({ page }) => {
    await page.addInitScript((key) => {
      localStorage.setItem(key, 'dark');
      document.addEventListener('DOMContentLoaded', () => {
        window.__initialColorScheme = (
          document.querySelector('meta[name="color-scheme"]') as HTMLMetaElement | null
        )?.content;
      });
    }, THEME_KEY);

    await gotoLatest(page);

    expect(await page.evaluate(() => window.__initialColorScheme)).toBe('dark');
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
    expect(await storedTheme(page)).toBe('dark');
  });

  test('moves an override stored under the previous brand key', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('webring-daily-theme', 'dark');
    });

    await gotoLatest(page);

    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
    expect(await storedTheme(page)).toBe('dark');
    expect(await page.evaluate(() => localStorage.getItem('webring-daily-theme'))).toBeNull();
  });

  test('ignores an invalid stored value', async ({ page }) => {
    await page.addInitScript((key) => {
      localStorage.setItem(key, 'sepia');
    }, THEME_KEY);

    await gotoLatest(page);

    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
      'content',
      'light dark',
    );

    await page.locator('#theme-toggle').click();

    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
    expect(await storedTheme(page)).toBe('dark');
  });
});

test.describe('theme with a dark system preference', () => {
  test.use({ colorScheme: 'dark' });

  test('uses the dark system theme and clears the override when returning to it', async ({
    page,
  }) => {
    await gotoLatest(page);

    const meta = page.locator('meta[name="color-scheme"]');
    const toggle = page.locator('#theme-toggle');

    await expect(meta).toHaveAttribute('content', 'light dark');
    await expect(toggle).toHaveAccessibleName('Use light');

    await toggle.click();

    await expect(meta).toHaveAttribute('content', 'light');
    expect(await storedTheme(page)).toBe('light');
    await expect(toggle).toHaveAccessibleName('Use dark');

    await toggle.click();

    await expect(meta).toHaveAttribute('content', 'light dark');
    expect(await storedTheme(page)).toBeNull();
  });

  test('applies a stored light override', async ({ page }) => {
    await page.addInitScript((key) => {
      localStorage.setItem(key, 'light');
    }, THEME_KEY);

    await gotoLatest(page);

    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'light');
    expect(await storedTheme(page)).toBe('light');

    await page.locator('#theme-toggle').click();

    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
      'content',
      'light dark',
    );
    expect(await storedTheme(page)).toBeNull();
  });
});

test.describe('theme-color metas (#49)', () => {
  test.use({ colorScheme: 'light' });

  const lightMeta = (page: Page) =>
    page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]');
  const darkMeta = (page: Page) =>
    page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]');

  test('emits media-scoped theme-color metas matching the theme backgrounds', async ({
    page,
  }) => {
    await gotoLatest(page);

    await expect(lightMeta(page)).toHaveAttribute('content', '#f4f1e7');
    await expect(darkMeta(page)).toHaveAttribute('content', '#11130e');
  });

  test('an explicit override retints both theme-color metas', async ({ page }) => {
    await gotoLatest(page);

    await page.locator('#theme-toggle').click();

    await expect(lightMeta(page)).toHaveAttribute('content', '#11130e');
    await expect(darkMeta(page)).toHaveAttribute('content', '#11130e');

    await page.locator('#theme-toggle').click();

    await expect(lightMeta(page)).toHaveAttribute('content', '#f4f1e7');
    await expect(darkMeta(page)).toHaveAttribute('content', '#11130e');
  });

  test('applies a stored override to theme-color before the page body runs', async ({
    page,
  }) => {
    await page.addInitScript((key) => {
      localStorage.setItem(key, 'dark');
      document.addEventListener('DOMContentLoaded', () => {
        window.__initialThemeColors = [
          ...document.querySelectorAll('meta[name="theme-color"]'),
        ].map((meta) => (meta as HTMLMetaElement).content);
      });
    }, THEME_KEY);

    await gotoLatest(page);

    expect(await page.evaluate(() => window.__initialThemeColors)).toEqual([
      '#11130e',
      '#11130e',
    ]);
    await expect(lightMeta(page)).toHaveAttribute('content', '#11130e');
  });
});

test.describe('theme sync events', () => {
  test.use({ colorScheme: 'light' });

  test('re-reads the theme on a persisted pageshow', async ({ page }) => {
    await gotoLatest(page);

    await page.evaluate(
      ({ key }) => {
        localStorage.setItem(key, 'dark');
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      },
      { key: THEME_KEY },
    );

    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
  });

  test('re-reads the theme on a storage event', async ({ page }) => {
    await gotoLatest(page);

    await page.evaluate(
      ({ key }) => {
        localStorage.setItem(key, 'dark');
        window.dispatchEvent(new StorageEvent('storage', { key }));
      },
      { key: THEME_KEY },
    );

    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
  });
});

test.describe('theme across navigation', () => {
  test.use({ colorScheme: 'light' });

  test('an explicit theme survives a ClientRouter navigation', async ({ page }) => {
    await page.addInitScript((key) => {
      localStorage.setItem(key, 'dark');
    }, THEME_KEY);

    await gotoLatest(page);
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');

    const blog = sampleBlogWithItems();
    await page.locator(`#blog-list .blog-link[href="${blogUrl(blog.id)}"]`).click();
    await expect(page.locator('#blog-title')).toHaveText(blog.title);

    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
  });

  test(
    'applies an explicit theme during the swap, before page-load',
    { tag: '@red' },
    async ({ page }) => {
      await page.addInitScript((key) => {
        localStorage.setItem(key, 'dark');
      }, THEME_KEY);

      await gotoLatest(page);
      await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');

      await page.evaluate(() => {
        window.__swapTheme = null;
        document.addEventListener(
          'astro:after-swap',
          () => {
            window.__swapTheme = (
              document.querySelector('meta[name="color-scheme"]') as HTMLMetaElement | null
            )?.content;
          },
          { once: true },
        );
      });

      const blog = sampleBlogWithItems();
      await page.locator(`#blog-list .blog-link[href="${blogUrl(blog.id)}"]`).click();
      await expect(page.locator('#blog-title')).toHaveText(blog.title);

      await expect.poll(() => page.evaluate(() => window.__swapTheme)).toBe('dark');
    },
  );

  test('a blog page does not flash the wrong theme', { tag: '@red' }, async ({ page }) => {
    await page.addInitScript((key) => {
      localStorage.setItem(key, 'dark');
      document.addEventListener('DOMContentLoaded', () => {
        window.__blogInitialColorScheme = (
          document.querySelector('meta[name="color-scheme"]') as HTMLMetaElement | null
        )?.content;
      });
    }, THEME_KEY);

    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

    expect(await page.evaluate(() => window.__blogInitialColorScheme)).toBe('dark');
  });
});
