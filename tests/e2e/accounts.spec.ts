import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import {
  accountArticlePath,
  accountBlogPath,
  accountById,
  accountCounts,
  accountHomePath,
  accounts,
  blogItemsForAccount,
  blogsForAccount,
  defaultAccount,
  mockAccountArticles,
  sampleAccountBlog,
  sharedBlog,
} from './account-support.ts';
import { firstWord, hostOf, toSearchKey, urlKey, waitForDirectory } from './support.ts';

const PRODUCTION_ORIGIN = 'https://indieshelf.mashrafdev.workers.dev';

function redirectTarget(html: string): string {
  const meta = html.match(/<meta[^>]+http-equiv=["']refresh["'][^>]*>/i)?.[0] ?? '';
  return meta.match(/url=([^"'>\s]+)/i)?.[1] ?? '';
}

test.describe('account collections', () => {
  test('redirects the root to the default account', { tag: '@red' }, async ({ request }) => {
    const english = await request.get('/', { maxRedirects: 0 });
    expect(english.status()).toBe(200);
    expect(redirectTarget(await english.text())).toBe(accountHomePath(defaultAccount.id));

    const arabic = await request.get('/ar/', { maxRedirects: 0 });
    expect(arabic.status()).toBe(200);
    expect(redirectTarget(await arabic.text())).toBe(accountHomePath(defaultAccount.id, 'ar'));
  });

  test('serves an account home at its prefixed route', { tag: '@red' }, async ({ page }) => {
    for (const account of accounts) {
      const response = await page.goto(accountHomePath(account.id), {
        waitUntil: 'domcontentloaded',
      });

      expect(response?.status()).toBe(200);
      await expect(page.locator('#latest-view')).toBeVisible();
      await expect(page.locator('#post-list .row')).toHaveCount(accountCounts(account).posts);
      await expect(page.locator('#blog-list .blog-link')).toHaveCount(accountCounts(account).blogs);
    }
  });

  test('serves account blog pages', { tag: '@red' }, async ({ page }) => {
    for (const account of accounts) {
      const blog = sampleAccountBlog(account);
      const response = await page.goto(accountBlogPath(account.id, blog.id), {
        waitUntil: 'domcontentloaded',
      });

      expect(response?.status()).toBe(200);
      await expect(page.locator('#blog-title')).toHaveText(blog.title);
      await expect(page.locator('#blog-items .row')).toHaveCount(blog.items.length);
    }
  });

  test('mirrors account routes in Arabic', { tag: '@red' }, async ({ page }) => {
    for (const account of accounts) {
      const home = await page.goto(accountHomePath(account.id, 'ar'), {
        waitUntil: 'domcontentloaded',
      });

      expect(home?.status()).toBe(200);
      await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.locator('#post-list .row')).toHaveCount(accountCounts(account).posts);

      const blog = sampleAccountBlog(account);
      const blogPage = await page.goto(accountBlogPath(account.id, blog.id, 'ar'), {
        waitUntil: 'domcontentloaded',
      });

      expect(blogPage?.status()).toBe(200);
      await expect(page.locator('#blog-items .row')).toHaveCount(blog.items.length);
    }
  });

  test('sets account metadata', { tag: '@red' }, async ({ page }) => {
    for (const account of accounts) {
      const homePath = accountHomePath(account.id);
      const home = await page.goto(homePath, { waitUntil: 'domcontentloaded' });

      expect(home?.status()).toBe(200);
      expect(await page.title()).toContain(account.name);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        'content',
        new RegExp(account.name),
      );
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `${PRODUCTION_ORIGIN}${homePath}`,
      );
      await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute(
        'href',
        `${PRODUCTION_ORIGIN}${homePath}`,
      );
      await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute(
        'href',
        `${PRODUCTION_ORIGIN}${accountHomePath(account.id, 'ar')}`,
      );
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
        'href',
        `${PRODUCTION_ORIGIN}${homePath}`,
      );

      const blog = sampleAccountBlog(account);
      const blogPath = accountBlogPath(account.id, blog.id);
      const blogPage = await page.goto(blogPath, { waitUntil: 'domcontentloaded' });

      expect(blogPage?.status()).toBe(200);
      const title = await page.title();
      expect(title).toContain(account.name);
      expect(title).toContain(blog.title);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        'content',
        new RegExp(blog.host.replace(/\./g, '\\.')),
      );
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `${PRODUCTION_ORIGIN}${blogPath}`,
      );
      await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute(
        'href',
        `${PRODUCTION_ORIGIN}${accountBlogPath(account.id, blog.id, 'ar')}`,
      );
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
        'href',
        `${PRODUCTION_ORIGIN}${blogPath}`,
      );
    }
  });

  test('returns 404 for unknown account and blog ids', { tag: '@red' }, async ({ request }) => {
    const knownHome = await request.get(accountHomePath(defaultAccount.id));
    expect(knownHome.status()).toBe(200);

    const knownBlog = sampleAccountBlog(defaultAccount);
    const knownBlogPage = await request.get(accountBlogPath(defaultAccount.id, knownBlog.id));
    expect(knownBlogPage.status()).toBe(200);

    expect((await request.get('/a/not-a-real-account/')).status()).toBe(404);
    expect((await request.get('/ar/a/not-a-real-account/')).status()).toBe(404);
    expect(
      (await request.get(accountBlogPath(defaultAccount.id, 'not-a-real-blog'))).status(),
    ).toBe(404);
  });

  test('lists collections and marks the current one', { tag: '@red' }, async ({ page }) => {
    for (const locale of ['en', 'ar'] as const) {
      const response = await page.goto(accountHomePath(defaultAccount.id, locale), {
        waitUntil: 'domcontentloaded',
      });

      expect(response?.status()).toBe(200);
      await expect(page.locator('#account-switch')).toBeVisible();
      await expect(page.locator('#account-menu')).toBeAttached();
      await expect(page.locator('.account-link[data-account-id]')).toHaveCount(accounts.length);
      await expect(page.locator('.account-switch-name')).toContainText(defaultAccount.name);

      for (const account of accounts) {
        const link = page.locator(`.account-link[data-account-id="${account.id}"]`);
        await expect(link).toHaveAttribute('href', accountHomePath(account.id, locale));
        if (account.id === defaultAccount.id) {
          await expect(link).toHaveAttribute('aria-current', 'true');
        } else {
          await expect(link).not.toHaveAttribute('aria-current', 'true');
        }
      }
    }
  });
});

async function expectPage(page: Page, path: string): Promise<void> {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
  expect(response?.status(), `GET ${path}`).toBe(200);
}

async function firstReaderInfo(
  page: Page,
  scope: '#post-list' | '#blog-items',
): Promise<{ blogId: string; href: string; title: string }> {
  return page
    .locator(`${scope} .row[data-blog-id]:has(a.title[href^="http"])`)
    .first()
    .evaluate((element) => {
      const link = element.querySelector('a.title');
      if (!link) throw new Error('missing title link');
      return {
        blogId: (element as HTMLElement).dataset.blogId ?? '',
        href: link.getAttribute('href') ?? '',
        title: link.textContent?.trim() ?? '',
      };
    });
}

function personalOnlySearchTerm(): string {
  const work = accountById('work');
  const workBlogIds = new Set(blogsForAccount(work).map((blog) => blog.id));

  for (const blog of blogsForAccount(defaultAccount)) {
    if (workBlogIds.has(blog.id)) continue;

    const term = firstWord(blog.title);
    const needle = toSearchKey(term);
    if (!needle) continue;

    const matchesIn = (account: typeof defaultAccount): number =>
      account.posts.filter((post) => toSearchKey(`${post.title} ${post.site}`).includes(needle))
        .length;

    if (matchesIn(work) === 0 && matchesIn(defaultAccount) > 0) return term;
  }

  throw new Error('Fixture has no search term unique to the default account');
}

test.describe('account isolation and navigation', () => {
  test("keeps each account's data isolated", { tag: '@red' }, async ({ page }) => {
    for (const account of accounts) {
      await expectPage(page, accountHomePath(account.id));

      const counts = accountCounts(account);
      await expect(page.locator('#post-list .row')).toHaveCount(counts.posts);
      await expect(page.locator('#blog-list .blog-link')).toHaveCount(counts.blogs);
      await expect(page.locator('#count')).toHaveText(`${counts.posts} posts`);
      await expect(page.locator('#blog-count')).toHaveText(`${counts.blogs} blogs`);
    }
  });

  test('scopes search and filtering to the account', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');
    const term = personalOnlySearchTerm();

    await expectPage(page, accountHomePath(work.id));
    await page.locator('#q').fill(term);

    await expect(page.locator('#count')).toHaveText('0 posts');
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(0);
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#post-list .row')).toHaveCount(accountCounts(work).posts);

    const personalOnlyBlog = blogsForAccount(defaultAccount).find(
      (blog) => !blogsForAccount(work).some((entry) => entry.id === blog.id),
    );
    if (!personalOnlyBlog) throw new Error('Fixture has no blog unique to the default account');

    const workKeys = blogsForAccount(work).map((blog) =>
      toSearchKey(`${blog.title} ${hostOf(blog.siteUrl)}`),
    );
    const host = hostOf(personalOnlyBlog.siteUrl);
    const matches = workKeys.filter((key) => key.includes(toSearchKey(host))).length;

    await page.locator('#q').fill('');
    await page.locator('#blog-filter').fill(host);

    await expect(page.locator('#blog-count')).toHaveText(`${matches} of ${workKeys.length} blogs`);
    await expect(page.locator('#blog-list > li:not([hidden])')).toHaveCount(matches);
    await expect(page.locator('#blog-list-empty')).toBeVisible();
    await expect(page.locator('#post-list .row')).toHaveCount(accountCounts(work).posts);
  });

  test('scopes a shared blog by account', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');
    const personal = accountById(defaultAccount.id);
    const shared = sharedBlog();
    const personalItems = blogItemsForAccount(personal, shared.id);
    const workItems = blogItemsForAccount(work, shared.id);

    expect(workItems.length).toBeGreaterThan(0);
    expect(personalItems.length).toBeGreaterThan(workItems.length);

    await expectPage(page, accountBlogPath(personal.id, shared.id));
    await expect(page.locator('#blog-items .row')).toHaveCount(personalItems.length);

    await expectPage(page, accountBlogPath(work.id, shared.id));
    await expect(page.locator('#blog-items .row')).toHaveCount(workItems.length);
    await expect(page.locator('#blog-items .row a.title').first()).toHaveText(
      workItems[0].title.trim(),
    );

    const personalOnlyTitle = personalItems[workItems.length].title.trim();
    await expect(page.locator('#blog-items a.title', { hasText: personalOnlyTitle })).toHaveCount(
      0,
    );
  });

  test('keeps navigation inside the account', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');
    const workBlogs = blogsForAccount(work);
    const blog = workBlogs[workBlogs.length - 1];
    if (!blog) throw new Error('Work account has no blog');

    await expectPage(page, accountHomePath(work.id));
    await waitForDirectory(page);
    const link = page.locator(`#blog-list .blog-link[href="${accountBlogPath(work.id, blog.id)}"]`);
    await link.click();

    await expect(page).toHaveURL(accountBlogPath(work.id, blog.id));
    await expect(page.locator('#blog-title')).toHaveText(blog.title);
    await waitForDirectory(page);

    const hrefs = await page
      .locator('#blog-list .blog-link')
      .evaluateAll((links) => links.map((item) => item.getAttribute('href') ?? ''));
    expect(hrefs.length).toBe(workBlogs.length);
    for (const href of hrefs) {
      expect(href.startsWith(`/a/${work.id}/blog/`)).toBe(true);
    }

    await page.locator('#back-to-latest').click();
    await expect(page).toHaveURL(accountHomePath(work.id));
    await expect(page.locator('#latest-view')).toBeVisible();
  });

  test('switches collections in the current locale', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');

    for (const locale of ['en', 'ar'] as const) {
      await expectPage(page, accountHomePath(defaultAccount.id, locale));
      await page.locator('#account-switch summary').click();

      const target = page.locator(`.account-link[data-account-id="${work.id}"]`);
      await expect(target).toHaveAttribute('href', accountHomePath(work.id, locale));
      await target.click();

      await expect(page).toHaveURL(accountHomePath(work.id, locale));
      await expect(page.locator('#post-list .row')).toHaveCount(accountCounts(work).posts);
    }
  });

  test('keeps a shared blog when switching accounts (#18)', async ({ page }) => {
    const work = accountById('work');
    const blog = sharedBlog();

    await expectPage(page, accountBlogPath(defaultAccount.id, blog.id));
    const target = page.locator(`.account-link[data-account-id="${work.id}"]`);
    await expect(target).toHaveAttribute('href', accountBlogPath(work.id, blog.id));

    await page.locator('#account-switch summary').click();
    await target.click();

    await expect(page).toHaveURL(accountBlogPath(work.id, blog.id));
    await expect(page.locator('#blog-title')).toHaveText(blog.title);
  });

  test('falls back to the account home for unshared blogs (#18)', async ({ page }) => {
    const work = accountById('work');
    const workBlogIds = new Set(blogsForAccount(work).map((blog) => blog.id));
    const unshared = blogsForAccount(defaultAccount).find((blog) => !workBlogIds.has(blog.id));
    if (!unshared) throw new Error('Fixture has no unshared blog');

    await expectPage(page, accountBlogPath(defaultAccount.id, unshared.id));
    await expect(page.locator(`.account-link[data-account-id="${work.id}"]`)).toHaveAttribute(
      'href',
      accountHomePath(work.id),
    );
  });

  test('keeps the account when switching language', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');
    const blog = sharedBlog();

    await expectPage(page, accountBlogPath(work.id, blog.id));
    await page.locator('#lang-switch').click();

    await expect(page).toHaveURL(accountBlogPath(work.id, blog.id, 'ar'));
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#blog-title')).toHaveText(blog.title);

    await page.locator('#lang-switch').click();
    await expect(page).toHaveURL(accountBlogPath(work.id, blog.id));
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('reads the account article namespace', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');
    const blog = blogsForAccount(work).find(
      (entry) => blogItemsForAccount(work, entry.id).length > 0,
    );
    if (!blog) throw new Error('Work account has no blog with stored items');

    await expectPage(page, accountBlogPath(work.id, blog.id));
    const info = await firstReaderInfo(page, '#blog-items');

    await mockAccountArticles(page, work.id, blog.id, {
      [urlKey(info.href)]: '<p>Namespaced article body.</p>',
    });

    const request = page.waitForRequest((candidate) =>
      new URL(candidate.url()).pathname.startsWith('/articles/'),
    );
    await page.locator(`#blog-items .row[data-blog-id="${blog.id}"] a.title`).first().click();

    const loaded = await request;
    expect(new URL(loaded.url()).pathname).toBe(
      accountArticlePath(work.id, blog.id, urlKey(info.href)),
    );
    await expect(page.locator('#reader-body')).toContainText('Namespaced article body.');
  });

  test('does not leak article bodies across accounts', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');
    const personal = accountById(defaultAccount.id);
    const shared = sharedBlog();

    await expectPage(page, accountBlogPath(work.id, shared.id));
    const info = await firstReaderInfo(page, '#blog-items');

    const requested: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/articles/')) requested.push(pathname);
    });

    await mockAccountArticles(page, work.id, shared.id, {
      [urlKey(info.href)]: '<p>Work account article.</p>',
    });
    await mockAccountArticles(page, personal.id, shared.id, {
      [urlKey(info.href)]: '<p>Personal account article.</p>',
    });

    await page.locator(`#blog-items .row[data-blog-id="${shared.id}"] a.title`).first().click();

    await expect(page.locator('#reader-body')).toContainText('Work account article.');
    await expect(page.locator('#reader-body')).not.toContainText('Personal account article.');
    expect(requested).not.toContain(accountArticlePath(personal.id, shared.id, urlKey(info.href)));
  });

  test('keeps modifier-clicks and non-blog rows direct', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');
    await expectPage(page, accountHomePath(work.id));

    const row = page.locator('#post-list .row[data-blog-id]').first();
    const href = await row.locator('a.title').getAttribute('href');
    expect(href).toMatch(/^https?:/);

    await row.locator('a.title').evaluate((link) => {
      document.addEventListener('click', (event) => event.preventDefault(), { once: true });
      link.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }),
      );
    });
    await expect(page.locator('#reader')).not.toHaveJSProperty('open', true);

    await row.evaluate((element) => {
      const link = element.querySelector('a.title');
      if (!link) throw new Error('missing title link');
      element.removeAttribute('data-blog-id');
      document.addEventListener('click', (event) => event.preventDefault(), { once: true });
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    });
    await expect(page.locator('#reader')).not.toHaveJSProperty('open', true);
  });
});

test.describe('account switcher behavior', () => {
  test('supports keyboard and dismiss gestures', { tag: '@red' }, async ({ page }) => {
    await expectPage(page, accountHomePath(defaultAccount.id));

    const switcher = page.locator('#account-switch');
    const summary = page.locator('#account-switch summary');

    await summary.focus();
    await page.keyboard.press('Space');
    await expect(switcher).toHaveAttribute('open', '');

    await page.keyboard.press('Tab');
    await expect(page.locator('#account-menu .account-link').first()).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(switcher).not.toHaveAttribute('open', '');
    await expect(summary).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(switcher).toHaveAttribute('open', '');

    await page.locator('#latest-heading').click();
    await expect(switcher).not.toHaveAttribute('open', '');
  });

  test('switches with ClientRouter and no query state', { tag: '@red' }, async ({ page }) => {
    type MarkedWindow = Window & { __accountSwitchMarker?: string };
    const work = accountById('work');

    await expectPage(page, accountHomePath(defaultAccount.id));
    await page.evaluate(() => {
      (window as MarkedWindow).__accountSwitchMarker = 'kept';
    });

    await page.locator('#account-switch summary').click();
    await page.locator(`.account-link[data-account-id="${work.id}"]`).click();

    await expect(page).toHaveURL(accountHomePath(work.id));
    await expect(page.locator('#post-list .row')).toHaveCount(accountCounts(work).posts);

    const url = new URL(page.url());
    expect(url.search).toBe('');
    expect(url.searchParams.has('account')).toBe(false);
    expect(await page.evaluate(() => (window as MarkedWindow).__accountSwitchMarker)).toBe('kept');
  });
});

test.describe('account switcher in Arabic', () => {
  test('opens the account menu on the RTL inline edge', { tag: '@red' }, async ({ page }) => {
    await expectPage(page, accountHomePath(defaultAccount.id, 'ar'));
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    await page.locator('#account-switch summary').click();
    const menu = page.locator('#account-menu');
    await expect(menu).toBeVisible();

    const triggerBox = await page.locator('#account-switch').boundingBox();
    const menuBox = await menu.boundingBox();
    const viewport = page.viewportSize();
    if (!triggerBox || !menuBox || !viewport) throw new Error('missing menu geometry');

    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width);
    expect(menuBox.x).toBeLessThan(triggerBox.x + triggerBox.width);
    expect(menuBox.x + menuBox.width).toBeGreaterThan(triggerBox.x);
  });
});

test.describe('account theme continuity', () => {
  test.use({ colorScheme: 'light' });

  test('keeps the theme across an account switch', { tag: '@red' }, async ({ page }) => {
    const work = accountById('work');
    const blog = sharedBlog();

    await page.addInitScript(() => {
      localStorage.setItem('indie-shelf-theme', 'dark');
    });

    await expectPage(page, accountHomePath(defaultAccount.id));
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');

    await page.locator('#account-switch summary').click();
    await page.locator(`.account-link[data-account-id="${work.id}"]`).click();

    await expect(page).toHaveURL(accountHomePath(work.id));
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');

    await page
      .locator(`#blog-list .blog-link[href="${accountBlogPath(work.id, blog.id)}"]`)
      .click();
    await expect(page.locator('#blog-title')).toHaveText(blog.title);
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
  });
});

test.describe('legacy account redirects', () => {
  test('removes unprefixed account pages', { tag: '@red' }, async ({ request }) => {
    const blog = sampleAccountBlog(defaultAccount);

    const home = await request.get('/', { maxRedirects: 0 });
    expect(home.status()).toBe(200);
    expect(await home.text()).not.toContain('id="latest-view"');

    const arabicHome = await request.get('/ar/', { maxRedirects: 0 });
    expect(arabicHome.status()).toBe(200);
    expect(await arabicHome.text()).not.toContain('id="latest-view"');

    const blogPage = await request.get(`/blog/${blog.id}/`, { maxRedirects: 0 });
    expect(blogPage.status()).toBe(200);
    expect(await blogPage.text()).not.toContain('id="blog-items"');

    const arabicBlogPage = await request.get(`/ar/blog/${blog.id}/`, {
      maxRedirects: 0,
    });
    expect(arabicBlogPage.status()).toBe(200);
    expect(await arabicBlogPage.text()).not.toContain('id="blog-items"');
  });

  test(
    'redirects legacy blog links to the default account',
    { tag: '@red' },
    async ({ request }) => {
      const blog = sampleAccountBlog(defaultAccount);

      const english = await request.get(`/blog/${blog.id}/`, { maxRedirects: 0 });
      expect(english.status()).toBe(200);
      expect(redirectTarget(await english.text())).toBe(
        accountBlogPath(defaultAccount.id, blog.id),
      );

      const arabic = await request.get(`/ar/blog/${blog.id}/`, { maxRedirects: 0 });
      expect(arabic.status()).toBe(200);
      expect(redirectTarget(await arabic.text())).toBe(
        accountBlogPath(defaultAccount.id, blog.id, 'ar'),
      );
    },
  );
});
