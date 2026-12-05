import { test, expect } from './fixtures.ts';
import type { Locator, Page } from '@playwright/test';
import { blogUrl, gotoBlog, gotoLatest, sampleBlogWithItems } from './support.ts';

const isPopoverOpen = (sidebar: Locator) =>
  sidebar.evaluate((element) => element.matches(':popover-open'));

async function clickVisibleSidebarLink(page: Page) {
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
}

async function expectCompactDrawerBooted(page: Page) {
  const sidebar = page.locator('#blog-sidebar');
  const toggle = page.locator('#sidebar-toggle');
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('no viewport');

  await expect(page.locator('html')).toHaveClass(/\bjs\b/);
  await expect(sidebar).toHaveAttribute('popover', 'manual');
  await expect(sidebar).toBeHidden();

  await toggle.click();
  await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);
  await expect
    .poll(async () => {
      const state = await sidebar.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          position: getComputedStyle(element).position,
          x: rect.x,
          y: rect.y,
          height: rect.height,
        };
      });
      return (
        state.position === 'fixed' &&
        Math.abs(state.x) < 1 &&
        Math.abs(state.y) < 1 &&
        Math.abs(state.height - viewport.height) < 1
      );
    })
    .toBe(true);
}

test.describe('compact drawer', () => {
  // Position assertions are about the final drawer, not the slide animation.
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('starts closed as a manual popover dialog', async ({ page }) => {
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    const toggle = page.locator('#sidebar-toggle');

    await expect(sidebar).toHaveAttribute('popover', 'manual');
    await expect(sidebar).toHaveAttribute('role', 'dialog');
    await expect(sidebar).toBeHidden();
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle.locator('.sidebar-toggle-text')).toHaveText('Blogs');
  });

  test('opens, focuses the filter, and closes with Escape', async ({ page }) => {
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    const toggle = page.locator('#sidebar-toggle');
    const main = page.locator('#main-content');
    const appBar = page.locator('.app-bar');

    await toggle.click();

    await expect(sidebar).toBeVisible();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle.locator('.sidebar-toggle-text')).toHaveText('Hide blogs');
    await expect(page.locator('#blog-filter')).toBeFocused();
    await expect(page.locator('html')).toHaveClass(/\bdrawer-open\b/);
    await expect(main).toHaveJSProperty('inert', true);
    await expect(appBar).toHaveJSProperty('inert', true);

    await page.keyboard.press('Escape');

    await expect.poll(() => isPopoverOpen(sidebar)).toBe(false);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
    await expect(page.locator('html')).not.toHaveClass(/\bdrawer-open\b/);
    await expect(main).toHaveJSProperty('inert', false);
    await expect(appBar).toHaveJSProperty('inert', false);
  });

  test('closes with the close button and returns focus', async ({ page }) => {
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    const toggle = page.locator('#sidebar-toggle');

    await toggle.click();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);

    await page.locator('#sidebar-close').click();

    await expect.poll(() => isPopoverOpen(sidebar)).toBe(false);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });

  test('closes when the backdrop is clicked', async ({ page }) => {
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    const toggle = page.locator('#sidebar-toggle');

    await toggle.click();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);

    const box = await sidebar.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    if (!box || !viewport) throw new Error('missing box or viewport');

    await page.mouse.click(
      Math.min(viewport.width - 5, box.x + box.width + 10),
      box.y + 120
    );

    await expect.poll(() => isPopoverOpen(sidebar)).toBe(false);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });

  test(
    'choosing a blog closes the drawer and focuses the blog heading',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);

      const firstLink = page.locator('#blog-list .blog-link').first();
      const blogId = (await firstLink.getAttribute('data-blog-id')) ?? '';

      const sidebar = page.locator('#blog-sidebar');
      await page.locator('#sidebar-toggle').click();
      await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);

      await firstLink.click();

      await expect.poll(() => isPopoverOpen(sidebar)).toBe(false);
      await expect(page).toHaveURL(blogUrl(blogId));
      await expect(page.locator('#blog-items .row').first()).toBeAttached();
      await expect(page.locator('#blog-title')).toBeFocused();
    }
  );

  test(
    'keeps the compact drawer closed and fixed after choosing a blog',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);

      const firstLink = page.locator('#blog-list .blog-link').first();
      const blogId = (await firstLink.getAttribute('data-blog-id')) ?? '';

      await page.locator('#sidebar-toggle').click();
      await expect.poll(() => isPopoverOpen(page.locator('#blog-sidebar'))).toBe(true);

      await firstLink.click();
      await expect(page.locator('#blog-title')).toBeFocused();
      await expect(page).toHaveURL(blogUrl(blogId));

      await expectCompactDrawerBooted(page);
    }
  );

  test(
    'restores the compact drawer after browser Back',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);

      const firstLink = page.locator('#blog-list .blog-link').first();
      await page.locator('#sidebar-toggle').click();
      await expect.poll(() => isPopoverOpen(page.locator('#blog-sidebar'))).toBe(true);

      await firstLink.click();
      await expect(page.locator('#blog-title')).toBeFocused();

      await page.goBack();
      await page.locator('#post-list .row').first().waitFor({ state: 'attached' });

      await expectCompactDrawerBooted(page);
    }
  );

  test(
    'keeps the sidebar scroll position on compact screens',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);

      const sidebar = page.locator('#blog-sidebar');
      const toggle = page.locator('#sidebar-toggle');
      const nav = page.locator('.blog-nav');

      await toggle.click();
      await expect(page.locator('#blog-filter')).toBeFocused();

      const saved = await nav.evaluate((element) => {
        element.scrollTop = 600;
        return element.scrollTop;
      });
      expect(saved).toBeGreaterThan(0);

      await clickVisibleSidebarLink(page);
      await page.locator('#blog-title').waitFor();

      await toggle.click();
      await expect(page.locator('#blog-filter')).toBeFocused();
      await expect
        .poll(() => page.locator('.blog-nav').evaluate((element) => element.scrollTop))
        .toBe(saved);
    }
  );

  test('leaving the compact layout removes the popover mode', async ({ page }) => {
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    const toggle = page.locator('#sidebar-toggle');

    await toggle.click();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);

    await page.setViewportSize({ width: 1200, height: 900 });

    await expect.poll(() => sidebar.evaluate((element) => element.hasAttribute('popover'))).toBe(
      false
    );
    await expect.poll(() => sidebar.evaluate((element) => element.hasAttribute('role'))).toBe(
      false
    );
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeHidden();
    await expect(page.locator('#main-content')).toHaveJSProperty('inert', false);
    await expect(page.locator('html')).not.toHaveClass(/\bdrawer-open\b/);
  });
});

test.describe('wide layout', () => {
  test('keeps the sidebar static and hides the drawer toggle', async ({ page }) => {
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');

    await expect(sidebar).toBeVisible();
    await expect(sidebar).not.toHaveAttribute('popover', /.*/);
    await expect(page.locator('#sidebar-toggle')).toBeHidden();
    await expect(page.locator('#main-content')).toHaveJSProperty('inert', false);
  });

  test(
    'keeps the sidebar scroll position on wide screens',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);

      const nav = page.locator('.blog-nav');
      const saved = await nav.evaluate((element) => {
        element.scrollTop = 400;
        return element.scrollTop;
      });
      expect(saved).toBeGreaterThan(0);

      await clickVisibleSidebarLink(page);
      await page.locator('#blog-title').waitFor();

      await expect
        .poll(() => page.locator('.blog-nav').evaluate((element) => element.scrollTop))
        .toBe(saved);
    }
  );
});

test.describe('sidebar selection without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test(
    'selected state comes from the URL, not from a click handler',
    { tag: '@red' },
    async ({ page }) => {
      const blog = sampleBlogWithItems();
      await gotoBlog(page, blog.id);

      const current = page.locator(
        '#blog-list .blog-link[aria-current]:not([aria-current="false"])'
      );

      await expect(current).toHaveCount(1);
      await expect(current).toHaveAttribute('data-blog-id', blog.id);
    }
  );
});
