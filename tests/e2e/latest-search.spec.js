import { test, expect } from './fixtures.js';
import { data, firstWord, gotoLatest, toSearchKey } from './support.js';

const expectedMatches = (term) => {
  const needle = toSearchKey(term);
  return data.posts.filter((post) =>
    toSearchKey(`${post.title} ${post.site}`).includes(needle)
  ).length;
};

test.describe('latest-post search', () => {
  test('filters by title, updates the count, and clears with the button', async ({
    page,
  }) => {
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
      `${matches} ${matches === 1 ? 'post' : 'posts'}`
    );
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(matches);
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
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(
      data.posts.length
    );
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
    await expect(page.locator('#post-list .row:not([hidden])')).toHaveCount(
      data.posts.length
    );
  });

  test('removes a row image that fails to load', async ({ page }) => {
    await gotoLatest(page);

    await page.locator('#post-list').evaluate((list) => {
      const row = list.querySelector('.row');
      const image = document.createElement('img');
      image.id = 'injected-thumb';
      image.className = 'thumb';
      row.append(image);
      image.dispatchEvent(new Event('error'));
    });

    await expect(page.locator('#injected-thumb')).toHaveCount(0);
  });

  test('paints search highlights when the browser supports them', async ({ page }) => {
    await gotoLatest(page);

    const supported = await page.evaluate(
      () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined'
    );
    test.skip(!supported, 'CSS Custom Highlight API is not available in this browser');

    const term = firstWord(data.posts[0].title);
    await page.locator('#q').fill(term);

    await expect
      .poll(() => page.evaluate(() => CSS.highlights.has('search-match')))
      .toBe(true);

    await page.locator('#q').fill('');

    await expect
      .poll(() => page.evaluate(() => CSS.highlights.has('search-match')))
      .toBe(false);
  });
});
