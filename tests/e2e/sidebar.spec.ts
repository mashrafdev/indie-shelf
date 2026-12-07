import { test, expect } from './fixtures.ts';
import type { Locator, Page } from '@playwright/test';
import { getBlogEntries } from '../../src/lib/blogs.ts';
import {
  blogIdFromHref,
  blogUrl,
  data,
  gotoBlog,
  gotoLatest,
  latestUrl,
  sampleBlogWithItems,
  waitForDirectory,
} from './support.ts';

const isPopoverOpen = (sidebar: Locator) =>
  sidebar.evaluate((element) => element.matches(':popover-open'));

type FocusState = {
  key: string;
  insideSidebar: boolean;
  isBody: boolean;
};

async function focusState(page: Page): Promise<FocusState> {
  return page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    const sidebar = document.querySelector('#blog-sidebar');
    return {
      key: active?.id || active?.getAttribute('href')?.match(/\/blog\/([^/]+)\//)?.[1] || '',
      insideSidebar: Boolean(active && sidebar?.contains(active)),
      isBody: active === document.body,
    };
  });
}

async function sidebarFocusables(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sidebar = document.querySelector('#blog-sidebar');
    if (!sidebar) return [];
    const selector =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return [...sidebar.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => {
        if (element.tabIndex < 0) return false;
        const style = getComputedStyle(element);
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          element.getClientRects().length > 0
        );
      })
      .map(
        (element) =>
          element.id ||
          element.getAttribute('href')?.match(/\/blog\/([^/]+)\//)?.[1] ||
          element.tagName,
      );
  });
}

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
  await waitForDirectory(page);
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

  test('slides the closed drawer off the inline-end edge in both directions', async ({ page }) => {
    const drawerShift = (): Promise<string> =>
      page.evaluate(() =>
        getComputedStyle(document.querySelector('#blog-sidebar') as Element)
          .getPropertyValue('--drawer-shift')
          .trim(),
      );

    await gotoLatest(page);
    await expect.poll(drawerShift).toBe('-100%');

    await gotoLatest(page, latestUrl('ar'));
    await expect.poll(drawerShift).toBe('100%');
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

    await page.mouse.click(Math.min(viewport.width - 5, box.x + box.width + 10), box.y + 120);

    await expect.poll(() => isPopoverOpen(sidebar)).toBe(false);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });

  test('traps Tab focus inside the open drawer', async ({ page }) => {
    // A full keyboard cycle over every blog link is many round-trips.
    test.setTimeout(60_000);
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    await page.locator('#sidebar-toggle').click();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);
    await expect(page.locator('#blog-filter')).toBeFocused();
    await waitForDirectory(page);

    const focusables = await sidebarFocusables(page);
    expect(focusables.length).toBeGreaterThan(2);
    const firstKey = focusables[0];
    const lastKey = focusables[focusables.length - 1];
    // DOM/tab order: close button, then the filter, then the blog links.
    expect(firstKey).toBe('sidebar-close');
    expect(focusables[1]).toBe('blog-filter');

    // Tab from the last focusable wraps to the first instead of leaking
    // focus to <body> or the browser chrome.
    await page.locator('#blog-list .blog-link').last().focus();
    await expect.poll(async () => (await focusState(page)).key).toBe(lastKey);
    await page.keyboard.press('Tab');
    await expect.poll(async () => (await focusState(page)).key).toBe(firstKey);
    expect((await focusState(page)).insideSidebar).toBe(true);

    // Shift+Tab from the first focusable wraps to the last.
    await page.keyboard.press('Shift+Tab');
    await expect.poll(async () => (await focusState(page)).key).toBe(lastKey);
    expect((await focusState(page)).insideSidebar).toBe(true);

    // A full Tab cycle visits every focusable, never lands on <body> or
    // outside the drawer, and returns to the first element.
    await page.locator('#sidebar-close').focus();
    for (let step = 0; step < focusables.length; step += 1) {
      await page.keyboard.press('Tab');
      const state = await focusState(page);
      expect(state.isBody).toBe(false);
      expect(state.insideSidebar).toBe(true);
    }
    expect((await focusState(page)).key).toBe(firstKey);

    // Focus lost to <body> is pulled back to the filter on the next Tab,
    // matching the focus target used when the drawer opens.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect((await focusState(page)).isBody).toBe(true);
    await page.keyboard.press('Tab');
    await expect(page.locator('#blog-filter')).toBeFocused();

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect((await focusState(page)).isBody).toBe(true);
    await page.keyboard.press('Shift+Tab');
    const recovered = await focusState(page);
    expect(recovered.isBody).toBe(false);
    expect(recovered.insideSidebar).toBe(true);
  });

  test(
    'choosing a blog closes the drawer and focuses the blog heading',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);

      const sidebar = page.locator('#blog-sidebar');
      await page.locator('#sidebar-toggle').click();
      await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);
      await waitForDirectory(page);

      const firstLink = page.locator('#blog-list .blog-link').first();
      const blogId = blogIdFromHref(await firstLink.getAttribute('href'));

      await firstLink.click();

      await expect.poll(() => isPopoverOpen(sidebar)).toBe(false);
      await expect(page).toHaveURL(blogUrl(blogId));
      await expect(page.locator('#blog-items .row').first()).toBeAttached();
      await expect(page.locator('#blog-title')).toBeFocused();
    },
  );

  test(
    'keeps the compact drawer closed and fixed after choosing a blog',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);

      await page.locator('#sidebar-toggle').click();
      await expect.poll(() => isPopoverOpen(page.locator('#blog-sidebar'))).toBe(true);
      await waitForDirectory(page);

      const firstLink = page.locator('#blog-list .blog-link').first();
      const blogId = blogIdFromHref(await firstLink.getAttribute('href'));

      await firstLink.click();
      await expect(page.locator('#blog-title')).toBeFocused();
      await expect(page).toHaveURL(blogUrl(blogId));

      await expectCompactDrawerBooted(page);
    },
  );

  test('restores the compact drawer after browser Back', { tag: '@red' }, async ({ page }) => {
    await gotoLatest(page);

    const firstLink = page.locator('#blog-list .blog-link').first();
    await page.locator('#sidebar-toggle').click();
    await expect.poll(() => isPopoverOpen(page.locator('#blog-sidebar'))).toBe(true);
    await waitForDirectory(page);

    await firstLink.click();
    await expect(page.locator('#blog-title')).toBeFocused();

    await page.goBack();
    await page.locator('#post-list .row').first().waitFor({ state: 'attached' });

    await expectCompactDrawerBooted(page);
  });

  test(
    'keeps the sidebar scroll position on compact screens',
    { tag: '@red' },
    async ({ page }) => {
      await gotoLatest(page);

      const toggle = page.locator('#sidebar-toggle');
      const nav = page.locator('.blog-nav');

      await toggle.click();
      await expect(page.locator('#blog-filter')).toBeFocused();
      await waitForDirectory(page);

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
    },
  );

  test('leaving the compact layout removes the popover mode', async ({ page }) => {
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    const toggle = page.locator('#sidebar-toggle');

    await toggle.click();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);

    await page.setViewportSize({ width: 1200, height: 900 });

    await expect
      .poll(() => sidebar.evaluate((element) => element.hasAttribute('popover')))
      .toBe(false);
    await expect
      .poll(() => sidebar.evaluate((element) => element.getAttribute('role')))
      .toBe('complementary');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeHidden();
    await expect(page.locator('#main-content')).toHaveJSProperty('inert', false);
    await expect(page.locator('html')).not.toHaveClass(/\bdrawer-open\b/);
  });
});

test.describe('breakpoint resize focus', () => {
  test.use({ reducedMotion: 'reduce' });

  test('preserves focus when resizing across the drawer breakpoint', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    const toggle = page.locator('#sidebar-toggle');
    const firstLink = page.locator('#blog-list .blog-link').first();
    const firstBlogId = blogIdFromHref(await firstLink.getAttribute('href'));

    // Wide → compact: focus inside the static sidebar moves to the toggle
    // instead of dropping to <body> when the sidebar hides.
    await firstLink.focus();
    await expect(firstLink).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await focusState(page)).key).toBe('sidebar-toggle');
    expect((await focusState(page)).isBody).toBe(false);
    await expect(sidebar).toBeHidden();

    // Compact → wide with the drawer open: focus returns to the same
    // element instead of dropping to <body> when the popover hides.
    await toggle.click();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);
    await expect(page.locator('#blog-filter')).toBeFocused();
    await firstLink.focus();
    await expect(firstLink).toBeFocused();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect.poll(async () => (await focusState(page)).key).toBe(firstBlogId);
    expect((await focusState(page)).insideSidebar).toBe(true);
    expect((await focusState(page)).isBody).toBe(false);

    // Focus outside the sidebar is left alone by a resize.
    await page.locator('#q').focus();
    await expect(page.locator('#q')).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => sidebar.evaluate((element) => element.hasAttribute('popover')))
      .toBe(true);
    await expect(page.locator('#q')).toBeFocused();
  });

  test('restores the filter focus when the open drawer widens', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoLatest(page);

    const sidebar = page.locator('#blog-sidebar');
    await page.locator('#sidebar-toggle').click();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);
    await expect(page.locator('#blog-filter')).toBeFocused();

    await page.setViewportSize({ width: 1440, height: 1000 });

    await expect(page.locator('#blog-filter')).toBeFocused();
    expect((await focusState(page)).isBody).toBe(false);

    // The close button only exists in the drawer; widening with it focused
    // falls back to the filter instead of dropping focus to <body>.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#sidebar-toggle').click();
    await expect.poll(() => isPopoverOpen(sidebar)).toBe(true);
    await page.locator('#sidebar-close').focus();
    await expect(page.locator('#sidebar-close')).toBeFocused();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(page.locator('#blog-filter')).toBeFocused();
    expect((await focusState(page)).isBody).toBe(false);
  });

  test('moves toggle focus into the sidebar when widening', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoLatest(page);

    await page.locator('#sidebar-toggle').focus();
    await expect(page.locator('#sidebar-toggle')).toBeFocused();

    await page.setViewportSize({ width: 1440, height: 1000 });

    await expect(page.locator('#blog-filter')).toBeFocused();
    expect((await focusState(page)).isBody).toBe(false);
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

  test('reveals the selected blog in the directory on a fresh wide load (#39)', async ({
    page,
  }) => {
    const blogs = getBlogEntries(data);
    const deepBlog = blogs[30] ?? blogs[blogs.length - 1];
    if (!deepBlog) throw new Error('no blogs in fixture');

    await gotoBlog(page, deepBlog.id);

    const selected = page.locator(`#blog-list .blog-link[href="${blogUrl(deepBlog.id)}"]`);
    await expect(selected).toHaveAttribute('aria-current', 'true');
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const nav = document.querySelector('.blog-nav');
          const current = document.querySelector('.blog-link[aria-current="true"]');
          if (!nav || !current) return false;
          const navRect = nav.getBoundingClientRect();
          const rect = current.getBoundingClientRect();
          return rect.top >= navRect.top - 1 && rect.bottom <= navRect.bottom + 1;
        }),
      )
      .toBe(true);
    expect(
      await page.locator('.blog-nav').evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(0);
  });

  test('keeps the sidebar scroll position on wide screens', { tag: '@red' }, async ({ page }) => {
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
  });
});

test.describe('sidebar selection without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  // The directory is a shared fragment now (#66), so a no-JS blog page
  // ships only the shell: selection is set from the URL by the browser
  // module, and no-JS readers reach the full directory through the
  // shell's directory-page link instead of an inline list.
  test(
    'the shell links to the directory page instead of marking a selection',
    { tag: '@red' },
    async ({ page }) => {
      const blog = sampleBlogWithItems();
      await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#blog-items .row').first()).toBeAttached();

      await expect(page.locator('#blog-list .blog-link')).toHaveCount(0);
      await expect(
        page.locator('#blog-list .blog-link[aria-current]:not([aria-current="false"])'),
      ).toHaveCount(0);

      const directoryLink = page.locator('.sidebar noscript a[href$="/blogs/"]');
      await expect(directoryLink).toBeVisible();
      await directoryLink.click();

      const blogLink = page.locator(`#blog-list .blog-link[href="${blogUrl(blog.id)}"]`);
      await expect(blogLink).toBeVisible();
      await blogLink.click();
      await expect(page).toHaveURL(blogUrl(blog.id));
    },
  );
});
