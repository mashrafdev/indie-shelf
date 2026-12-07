import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import {
  blogUrl,
  data,
  firstWord,
  gotoLatest,
  hostOf,
  sampleBlogWithItems,
  toSearchKey,
} from './support.ts';

const blog = sampleBlogWithItems();

const expectedMatches = (term: string): number => {
  const tokens = toSearchKey(term).split(' ').filter(Boolean);
  return data.posts.filter((post) => {
    const key = toSearchKey(`${post.title} ${post.site} ${hostOf(post.siteUrl)}`);
    return tokens.every((token) => key.includes(token));
  }).length;
};

const countLabel = (matches: number): string => `${matches} ${matches === 1 ? 'post' : 'posts'}`;

const visibleRows = (page: Page) => page.locator('#post-list .row:not([hidden])');

async function visitBlogAndReturn(page: Page) {
  await page.locator(`#blog-list .blog-link[href="${blogUrl(blog.id)}"]`).click();
  await expect(page.locator('#blog-title')).toHaveText(blog.title);

  await page.goBack({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#post-list .row').first()).toBeVisible();
}

test.describe('latest-post search', () => {
  test('filters by title, updates the count, and clears with the button', async ({ page }) => {
    await gotoLatest(page);

    const input = page.locator('#q');
    const count = page.locator('#count');
    const clear = page.locator('#clear-search');
    const empty = page.locator('#empty-state');
    const visibleRows = page.locator('#post-list .row:not([hidden])');

    await expect(clear).toBeHidden();

    const term = firstWord(data.posts[0].title);
    const matches = expectedMatches(term);
    await input.fill(term);

    await expect(count).toHaveText(`${matches} ${matches === 1 ? 'post' : 'posts'}`);
    await expect(visibleRows).toHaveCount(matches);
    await expect(empty).toBeHidden();
    await expect(clear).toBeVisible();

    await clear.click();

    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await expect(count).toHaveText(`${data.posts.length} posts`);
    await expect(visibleRows).toHaveCount(data.posts.length);
    await expect(clear).toBeHidden();
    await expect(empty).toBeHidden();
  });

  test('filters by blog name as well as title', async ({ page }) => {
    await gotoLatest(page);

    const term = firstWord(data.posts[0].site);
    const matches = expectedMatches(term);
    await page.locator('#q').fill(term);

    await expect(page.locator('#count')).toHaveText(
      `${matches} ${matches === 1 ? 'post' : 'posts'}`,
    );
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(matches);
  });

  test('matches the blog host (#25)', async ({ page }) => {
    await gotoLatest(page);

    const host = hostOf(data.posts[0].siteUrl);
    expect(host).not.toBe('');
    const matches = expectedMatches(host);
    expect(matches).toBeGreaterThan(0);

    await page.locator('#q').fill(host);

    await expect(page.locator('#count')).toHaveText(countLabel(matches));
    await expect(visibleRows(page)).toHaveCount(matches);
  });

  test('matches multi-word queries in any order (#26)', async ({ page }) => {
    await gotoLatest(page);

    const matches = expectedMatches('Notes Field');
    expect(matches).toBeGreaterThan(0);

    await page.locator('#q').fill('Notes Field');

    await expect(page.locator('#count')).toHaveText(countLabel(matches));
    await expect(visibleRows(page)).toHaveCount(matches);
    await expect(page.locator('#post-list mark').first()).toBeVisible();
  });

  test('highlights matches that exist only after normalization (#23)', async ({ page }) => {
    await gotoLatest(page);

    await page.locator('#q').fill('Field   Notes');

    const marks = page.locator('#post-list mark');
    await expect(marks.first()).toBeVisible();
    const texts = await marks.allTextContents();
    expect(texts.some((text) => toSearchKey(text) === 'field notes')).toBe(true);
  });

  test('shows the empty state when nothing matches', async ({ page }) => {
    await gotoLatest(page);

    await page.locator('#q').fill('zzzz-no-such-post-zzzz');

    await expect(page.locator('#count')).toHaveText('0 posts');
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(0);
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#clear-search')).toBeVisible();
  });

  test('clears the search on Escape without leaving the field', async ({ page }) => {
    await gotoLatest(page);

    const input = page.locator('#q');
    await input.fill(firstWord(data.posts[0].title));
    await expect(input).not.toHaveValue('');

    await input.press('Escape');

    await expect(input).toHaveValue('');
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(data.posts.length);
    await expect(page.locator('#clear-search')).toBeHidden();
  });

  test('clears the search when a hidden row is found in the page', async ({ page }) => {
    await gotoLatest(page);

    await page.locator('#q').fill('zzzz-no-such-post-zzzz');
    const hiddenRow = page.locator('#post-list .row[hidden]').first();
    await expect(hiddenRow).toHaveCount(1);

    await hiddenRow.evaluate((row) => {
      row.dispatchEvent(new Event('beforematch', { bubbles: true }));
    });

    await expect(page.locator('#q')).toHaveValue('');
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(data.posts.length);
  });

  test('removes a row image that fails to load', async ({ page }) => {
    await gotoLatest(page);

    await page.locator('#post-list').evaluate((list) => {
      const row = list.querySelector('.row');
      if (!row) throw new Error('missing row');
      const image = document.createElement('img');
      image.id = 'injected-thumb';
      image.className = 'thumb';
      row.append(image);
      image.dispatchEvent(new Event('error'));
    });

    await expect(page.locator('#injected-thumb')).toHaveCount(0);
  });

  test('keeps non-matching rows mounted with hidden="until-found"', async ({ page }) => {
    const supported = await page.evaluate(() => 'onbeforematch' in HTMLElement.prototype);
    test.skip(!supported, 'hidden="until-found" is not supported in this browser');

    await gotoLatest(page);
    await page.locator('#q').fill('zzzz-no-such-post-zzzz');

    const firstRow = page.locator('#post-list .row').first();
    await expect(firstRow).toBeAttached();
    await expect(firstRow).toHaveAttribute('hidden', 'until-found');
  });

  test('wraps matches in <mark>', { tag: '@red' }, async ({ page }) => {
    await gotoLatest(page);

    const term = firstWord(data.posts[0].title);
    await page.locator('#q').fill(term);

    const marks = page.locator('#post-list mark');
    await expect(marks.first()).toBeVisible();

    const texts = await marks.allTextContents();
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) {
      expect(toSearchKey(text)).toContain(toSearchKey(term));
    }
  });

  test('removes <mark> elements when the query is cleared', { tag: '@red' }, async ({ page }) => {
    await gotoLatest(page);

    const term = firstWord(data.posts[0].title);
    await page.locator('#q').fill(term);
    await expect(page.locator('#post-list mark').first()).toBeVisible();

    await page.locator('#clear-search').click();

    await expect(page.locator('#q')).toHaveValue('');
    await expect(page.locator('#post-list mark')).toHaveCount(0);
  });

  test('search works after returning from a blog page', async ({ page }) => {
    await gotoLatest(page);

    const input = page.locator('#q');
    const term = firstWord(data.posts[0].title);
    const matches = expectedMatches(term);

    await input.fill(term);
    await expect(visibleRows(page)).toHaveCount(matches);
    await page.locator('#clear-search').click();

    await visitBlogAndReturn(page);

    await input.fill(term);
    await expect(page.locator('#count')).toHaveText(countLabel(matches));
    await expect(visibleRows(page)).toHaveCount(matches);
  });

  test('count and empty state stay in sync after navigation', async ({ page }) => {
    await gotoLatest(page);
    await visitBlogAndReturn(page);

    await page.locator('#q').fill('zzzz-no-such-post-zzzz');

    await expect(page.locator('#count')).toHaveText('0 posts');
    await expect(visibleRows(page)).toHaveCount(0);
    await expect(page.locator('#empty-state')).toBeVisible();
  });
});
