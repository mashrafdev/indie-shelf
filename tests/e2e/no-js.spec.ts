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
  blogUrl,
  data,
  firstReaderRow,
  firstWord,
  latestUrl,
  sampleBlogWithItems,
  toSearchKey,
} from './support.ts';

test.use({ javaScriptEnabled: false });

test.describe('no-JavaScript fallback', () => {
  test('still renders the latest posts and the static sidebar', async ({ page }) => {
    await page.goto(latestUrl(), { waitUntil: 'domcontentloaded' });

    await expect(page.locator('html')).not.toHaveClass(/\bjs\b/);
    await expect(page.locator('#latest-view')).toBeVisible();
    await expect(page.locator('#post-list .row')).toHaveCount(data.posts.length);
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(data.blogs.length);
    await expect(page.locator('#blog-sidebar')).toBeVisible();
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

      const hrefs = await page
        .locator('#blog-list .blog-link')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

      expect(hrefs.length).toBeGreaterThan(0);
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
    await expect(page.locator('#blog-list .blog-link')).toHaveCount(accountCounts(work).blogs);

    const blog = blogsForAccount(work)[0];
    if (!blog) throw new Error('Work account has no blog');
    const blogLink = page.locator(`#blog-list .blog-link[data-blog-id="${blog.id}"]`);
    await expect(blogLink).toHaveAttribute('href', accountBlogPath(work.id, blog.id));
    await blogLink.click();

    await expect(page).toHaveURL(accountBlogPath(work.id, blog.id));
    await expect(page.locator('#blog-items .row')).toHaveCount(
      blogItemsForAccount(work, blog.id).length,
    );
    await expect(page.locator('#back-to-latest')).toBeVisible();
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

    const firstLink = page.locator('#blog-list .blog-link').first();
    await expect(firstLink).toBeVisible();

    const blogId = (await firstLink.getAttribute('data-blog-id')) ?? '';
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

    const firstLink = page.locator('#blog-list .blog-link').first();
    await expect(firstLink).toBeVisible({ timeout: 3000 });
    await expect(page.locator('html')).not.toHaveClass(/\bjs-ready\b/);

    const blogId = (await firstLink.getAttribute('data-blog-id')) ?? '';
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

    // The sidebar never became a drawer, so the directory stays reachable.
    await expect(page.locator('#blog-list .blog-link').first()).toBeVisible();

    // The reader still opens.
    await page.locator('#clear-search').click();
    await firstReaderRow(page).locator('a.title').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
  });
});
