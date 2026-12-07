import { test, expect } from './fixtures.ts';
import {
  accountBlogPath,
  accountById,
  accountCounts,
  accountHomePath,
  blogItemsForAccount,
  blogsForAccount,
  defaultAccount,
} from './account-support.ts';
import {
  blogIdFromHref,
  blogUrl,
  data,
  firstReaderRow,
  firstWord,
  latestUrl,
  sampleBlogWithItems,
  toSearchKey,
} from './support.ts';

const directoryPagePath = (id: string): string => `/a/${id}/blogs/`;

test.use({ javaScriptEnabled: false });

test.describe('no-JavaScript fallback', () => {
  test('still renders the latest posts and the static sidebar', async ({ page }) => {
    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('html')).not.toHaveClass(/\bjs\b/);
    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#post-list .row')).toHaveCount(data.posts.length);
    // The directory is a lazy fragment (#66); without JavaScript the
    // shell links to the server-rendered directory page instead.
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(0);
    await expect(page.locator('#blog-sidebar')).toBeVisible();
    await expect(
      page.locator(`.sidebar noscript a[href="${directoryPagePath(defaultAccount.id)}"]`),
    ).toBeVisible();
    expect(await page.content()).toContain('JavaScript is off');
  });

  test('a no-JS blog page lists items and the back link', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('#blog-items .row').first()).toBeAttached();
    await expect(page.locator('#back-to-latest')).toBeVisible();
  });

  test(
    'no-JS sidebar links navigate to the account blog route',
    { tag: '@red' },
    async ({ page }) => {
      await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

      await page
        .locator(`.sidebar noscript a[href="${directoryPagePath(defaultAccount.id)}"]`)
        .click();
      await expect(page).toHaveURL(directoryPagePath(defaultAccount.id));

      const hrefs = await page
        .locator('#blog-list .blog-link')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

      expect(hrefs.length).toBe(data.blogs.length);
      expect(hrefs.every((href) => /^\/a\/[^/]+\/blog\/[^/]+\/$/.test(href || ''))).toBe(true);
    },
  );
});

test.describe('no-JavaScript compact layout', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('hides the drawer toggle when JavaScript is off', { tag: '@red' }, async ({ page }) => {
    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('#sidebar-toggle')).toBeHidden();
    await expect(page.locator('#blog-sidebar')).toBeVisible();

    const blog = sampleBlogWithItems();
    await page.goto(blogUrl(blog.id), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('#sidebar-toggle')).toBeHidden();
    await expect(page.locator('#blog-sidebar')).toBeVisible();
  });

  test('the no-JS note describes the links that still work', { tag: '@red' }, async ({ page }) => {
    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    // Playwright's text matcher skips NOSCRIPT elements, so read the note's inner element.
    const note = page.locator('.sidebar noscript p');

    await expect(note).toContainText(/JavaScript is off/);
    await expect(note).toContainText(/links still open/i);
  });
});

test.describe('no-JavaScript account switcher', () => {
  test('the collection switcher works without JavaScript', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');

    const response = await page.goto(accountHomePath(defaultAccount.id), {
      waitUntil: 'domcontentloaded',
    });
    expect(response?.status(), `GET ${accountHomePath(defaultAccount.id)}`).toBe(200);

    const switcher = page.locator('#account-switch');
    await expect(switcher).toBeVisible();
    expect(await switcher.evaluate((element) => element.tagName)).toBe('DETAILS');

    const menu = page.locator('#account-menu');
    await expect(menu).toBeHidden();

    await page.locator('#account-switch summary').click();
    await expect(menu).toBeVisible();

    const workLink = page.locator(`.account-link[data-account-id="${work.id}"]`);
    await expect(workLink).toHaveAttribute('href', accountHomePath(work.id));
    await workLink.click();

    await expect(page).toHaveURL(accountHomePath(work.id));
    await expect(page.locator('#post-list .row')).toHaveCount(accountCounts(work).posts);

    // The shell links to the work directory page, which lists its blogs.
    await page.locator(`.sidebar noscript a[href="${directoryPagePath(work.id)}"]`).click();
    await expect(page).toHaveURL(directoryPagePath(work.id));
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(accountCounts(work).blogs);

    const blog = blogsForAccount(work)[0];
    if (!blog) throw new Error('Work account has no blog');
    const blogLink = page.locator(
      `#blog-list .blog-link[href="${accountBlogPath(work.id, blog.id)}"]`,
    );
    await expect(blogLink).toHaveAttribute('href', accountBlogPath(work.id, blog.id));
    await blogLink.click();

    await expect(page).toHaveURL(accountBlogPath(work.id, blog.id));
    await expect(page.locator('#blog-items .row')).toHaveCount(
      blogItemsForAccount(work, blog.id).length,
    );
    await expect(page.locator('#back-to-latest')).toBeVisible();
  });
});

test.describe('no-JavaScript dead controls (#62)', () => {
  test('search, filter, and theme controls are hidden without JavaScript', async ({ page }) => {
    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('#q')).toBeHidden();
    await expect(page.locator('#blog-filter')).toBeHidden();
    await expect(page.locator('#theme-toggle')).toBeHidden();

    // The static counts and links that work without JavaScript stay.
    // The directory itself is one click away on its server-rendered page
    // (#66): the shell links to it without any script.
    await expect(page.locator('#count')).toBeVisible();
    await expect(page.locator('#blog-count')).toBeVisible();
    await expect(page.locator('#lang-switch')).toBeVisible();
    const browseAll = page.locator('#blog-sidebar a[href$="/blogs/"]:visible').first();
    await expect(browseAll).toBeVisible();
    await browseAll.click();
    await expect(page.locator('#blog-list .blog-link').first()).toBeVisible();
  });

  test.describe('compact layout', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('the dead controls stay hidden on mobile', async ({ page }) => {
      await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

      await expect(page.locator('#q')).toBeHidden();
      await expect(page.locator('#blog-filter')).toBeHidden();
      await expect(page.locator('#theme-toggle')).toBeHidden();
      await expect(page.locator('#blog-sidebar')).toBeVisible();
    });
  });
});

test.describe('broken thumbnails without JavaScript (#63)', () => {
  test('a failed thumbnail degrades to the placeholder surface, not a broken-image box', async ({
    page,
  }) => {
    await page.route('**/*', (route) =>
      route.request().resourceType() === 'image'
        ? route.fulfill({ status: 404, contentType: 'text/plain', body: 'missing' })
        : route.fallback(),
    );

    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    const thumb = page.locator('#post-list img.thumb').first();
    await expect(thumb).toBeAttached();
    await expect
      .poll(() =>
        thumb.evaluate((image) => {
          const img = image as HTMLImageElement;
          return img.complete && img.naturalWidth === 0;
        }),
      )
      .toBe(true);

    const overlay = await thumb.evaluate((image) => {
      const style = getComputedStyle(image, '::after');
      return {
        content: style.content,
        background: style.backgroundColor,
        position: style.position,
      };
    });
    expect(overlay.position).toBe('absolute');
    expect(overlay.background).toBe('rgb(229, 223, 209)');

    // The broken-image glyph sits at the box center; the placeholder
    // overlay must cover it, so the center pixel is the placeholder color.
    const shot = await thumb.screenshot();
    const centerPixel = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d context');
      context.drawImage(image, 0, 0);
      const [r, g, b] = context.getImageData(
        Math.floor(canvas.width / 2),
        Math.floor(canvas.height / 2),
        1,
        1,
      ).data;
      return [r, g, b];
    }, shot.toString('base64'));
    expect(Math.abs(centerPixel[0] - 229)).toBeLessThanOrEqual(3);
    expect(Math.abs(centerPixel[1] - 223)).toBeLessThanOrEqual(3);
    expect(Math.abs(centerPixel[2] - 209)).toBeLessThanOrEqual(3);
  });
});

test.describe('account menu focus without JavaScript (#64)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('tabbing past the open menu lands on a visible blog link', async ({ page }) => {
    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    await page.locator('#account-switch summary').click();
    await expect(page.locator('#account-menu')).toBeVisible();

    // Tab until focus reaches the blog directory, checking every stop:
    // no focused element may sit underneath the still-open menu. (The
    // blog filter is hidden without JavaScript and the directory list
    // lives on its own page (#62, #66), so the shell's browse-all link
    // is the landing spot.)
    const obscuredStops: string[] = [];
    let focusedDirectoryHref = '';
    for (let step = 0; step < 12 && !focusedDirectoryHref; step += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        if (!active || active === document.body) return { key: '', href: '', obscured: false };
        const rect = active.getBoundingClientRect();
        const atCenter = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        const href =
          active instanceof HTMLAnchorElement && active.getAttribute('href')?.endsWith('/blogs/')
            ? active.href
            : '';
        return {
          key: active.id || active.className,
          href,
          // An ancestor hit (the paragraph wrapping an inline link) is
          // not an obstruction; anything else painted over the center is.
          obscured: !(
            atCenter === active ||
            active.contains(atCenter) ||
            atCenter?.contains(active)
          ),
        };
      });
      if (stop.obscured) obscuredStops.push(stop.key);
      focusedDirectoryHref = stop.href;
    }
    expect(focusedDirectoryHref).not.toBe('');
    expect(obscuredStops).toEqual([]);

    const geometry = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement;
      const menu = document.querySelector('#account-menu') as HTMLElement;
      const rect = active.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const atCenter = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      return {
        linkTop: rect.top,
        menuBottom: menuRect.bottom,
        centerHitsLink:
          atCenter === active || active.contains(atCenter) || atCenter?.contains(active),
        menuOpen: (document.querySelector('#account-switch') as HTMLDetailsElement).open,
      };
    });

    expect(geometry.menuOpen).toBe(true);
    expect(geometry.linkTop).toBeGreaterThanOrEqual(geometry.menuBottom - 1);
    expect(geometry.centerHitsLink).toBe(true);
  });
});

test.describe('directory while the main bundle is unavailable', () => {
  test.use({ javaScriptEnabled: true, viewport: { width: 390, height: 844 } });

  test('directory links stay reachable when the main bundle fails to load', async ({ page }) => {
    await page.route('**/_astro/*.js', (route) => route.abort());

    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    // The inline boot script ran, but the bundle that arms the drawer did not.
    await expect(page.locator('html')).toHaveClass(/\bjs\b/);
    await expect(page.locator('html')).not.toHaveClass(/\bjs-ready\b/);
    await expect(page.locator('#sidebar-toggle')).toBeHidden();

    // The lazy fragment can never load without the bundle, so the
    // loading placeholder's directory link is the reachable path (#66).
    const directoryLink = page.locator(
      `#blog-list-loading a[href="${directoryPagePath(defaultAccount.id)}"]`,
    );
    await expect(directoryLink).toBeVisible();
    await directoryLink.click();

    await expect(page).toHaveURL(directoryPagePath(defaultAccount.id));
    const firstLink = page.locator('#blog-list .blog-link').first();
    await expect(firstLink).toBeVisible();

    const blogId = blogIdFromHref(await firstLink.getAttribute('href'));
    expect(blogId).not.toBe('');

    await firstLink.click();

    await expect(page).toHaveURL(blogUrl(blogId));
    await expect(page.locator('#blog-items .row').first()).toBeAttached();
  });

  test('directory links stay reachable while the main bundle is still loading', async ({
    page,
  }) => {
    await page.route('**/_astro/*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 6000));
      try {
        await route.continue();
      } catch {
        // The click below navigates away before the delayed bundle arrives.
      }
    });

    await page.goto(latestUrl(), { waitUntil: 'commit' });

    const directoryLink = page.locator(
      `#blog-list-loading a[href="${directoryPagePath(defaultAccount.id)}"]`,
    );
    await expect(directoryLink).toBeVisible({ timeout: 3000 });
    await expect(page.locator('html')).not.toHaveClass(/\bjs-ready\b/);

    await directoryLink.click();
    await expect(page).toHaveURL(directoryPagePath(defaultAccount.id));

    const firstLink = page.locator('#blog-list .blog-link').first();
    await expect(firstLink).toBeVisible();

    const blogId = blogIdFromHref(await firstLink.getAttribute('href'));
    expect(blogId).not.toBe('');

    await firstLink.click();

    await expect(page).toHaveURL(blogUrl(blogId));
    await expect(page.locator('#blog-items .row').first()).toBeAttached();
  });
});

test.describe('init-step isolation', () => {
  test.use({ javaScriptEnabled: true, viewport: { width: 390, height: 844 } });

  test('a failing sidebar init does not disable search or the reader', async ({ page }) => {
    await page.addInitScript(() => {
      const original = document.querySelector.bind(document);
      document.querySelector = ((selector: string) => {
        if (selector === '#blog-sidebar') throw new Error('forced sidebar init failure');
        return original(selector);
      }) as typeof document.querySelector;
    });

    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    // Search filtering still works even though initSidebar threw.
    const term = firstWord(data.posts[0].title);
    const needle = toSearchKey(term);
    const matches = data.posts.filter((post) =>
      toSearchKey(`${post.title} ${post.site}`).includes(needle),
    ).length;

    await page.locator('#q').fill(term);

    await expect(page.locator('#count')).toHaveText(
      `${matches} ${matches === 1 ? 'post' : 'posts'}`,
    );
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(matches);

    // The sidebar never became a drawer, so the directory stays reachable
    // through the loading placeholder's directory-page link.
    await expect(
      page.locator(`#blog-list-loading a[href="${directoryPagePath(defaultAccount.id)}"]`),
    ).toBeVisible();

    // The reader still opens.
    await page.locator('#clear-search').click();
    await firstReaderRow(page).locator('a.title').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
  });
});
