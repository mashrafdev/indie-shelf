import { test, expect } from './fixtures.js';
import {
  escapeHtml,
  firstReaderRow,
  gotoLatest,
  mockArticles,
  mockFeed,
  onePixelPng,
  syntheticFeedItems,
  urlKey,
} from './support.js';

async function openFirstReader(page) {
  const row = firstReaderRow(page);
  const info = await row.evaluate((element) => {
    const link = element.querySelector('a.title');
    return {
      blogId: element.dataset.blogId || '',
      href: link.getAttribute('href'),
      title: link.textContent.trim(),
      source: element.querySelector('.row-source-name')?.textContent.trim() || '',
      date: element.querySelector('.meta time')?.textContent.trim() || '',
      summary: element.querySelector('.desc')?.textContent.trim() || '',
    };
  });

  await mockArticles(page, info.blogId, {
    [urlKey(info.href)]: [
      `<h1>${escapeHtml(info.title)}</h1>`,
      '<!-- this comment must be removed -->',
      '<p>Sanitized paragraph.</p>',
      '<script>window.__readerXss = true;</script>',
      '<iframe src="https://example.com"></iframe>',
      '<a id="reader-bad-link" href="javascript:alert(1)">bad link</a>',
      '<a id="reader-good-link" href="https://example.com/good">good link</a>',
      '<p id="reader-onclick" onclick="window.__clicked = true">clickable</p>',
      '<img id="reader-image" src="https://example.com/pic.png" onerror="window.__imgError = true">',
    ].join(''),
  });
  await page.route('https://example.com/pic.png', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng })
  );

  await row.locator('a.title').click();
  await expect(page.locator('#reader')).toHaveJSProperty('open', true);
  return info;
}

test.describe('article reader', () => {
  test('loads, sanitizes, and closes a stored article', async ({ page }) => {
    await gotoLatest(page);
    const info = await openFirstReader(page);

    await expect(page.locator('#reader-title')).toHaveText(info.title);
    await expect(page.locator('#reader-original')).toHaveAttribute('href', info.href);
    await expect(page.locator('#reader-original')).toHaveAttribute('target', '_blank');
    await expect(page.locator('#reader-original')).toHaveAttribute(
      'rel',
      'noopener noreferrer'
    );

    if (info.source && info.date) {
      await expect(page.locator('#reader-meta span')).toHaveCount(2);
    }

    await expect(page.locator('#reader-body')).toContainText('Sanitized paragraph.');
    await expect(page.locator('#reader-body h1')).toHaveCount(0);
    await expect(page.locator('#reader-body script')).toHaveCount(0);
    await expect(page.locator('#reader-body iframe')).toHaveCount(0);
    await expect(page.locator('#reader-body')).not.toContainText('this comment must be removed');
    expect(await page.evaluate(() => window.__readerXss)).toBeUndefined();

    const badLink = page.locator('#reader-body a', { hasText: 'bad link' });
    expect(await badLink.getAttribute('href')).toBeNull();

    const goodLink = page.locator('#reader-body a', { hasText: 'good link' });
    await expect(goodLink).toHaveAttribute('href', 'https://example.com/good');
    await expect(goodLink).toHaveAttribute('target', '_blank');
    await expect(goodLink).toHaveAttribute('rel', 'noopener noreferrer');

    const clickable = page.locator('#reader-body p', { hasText: 'clickable' });
    expect(await clickable.getAttribute('onclick')).toBeNull();

    const image = page.locator('#reader-body img');
    await expect(image).toHaveAttribute('src', 'https://example.com/pic.png');
    await expect(image).toHaveAttribute('loading', 'lazy');
    await expect(image).toHaveAttribute('decoding', 'async');
    await expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(await image.getAttribute('onerror')).toBeNull();
    expect(await page.evaluate(() => window.__imgError)).toBeUndefined();

    await expect(page.locator('#reader-status')).toHaveText('Full article loaded.');

    await page.locator('#reader-close').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', false);
    await expect(page.locator('#reader-status')).toHaveText('');
  });

  test('closes on Escape and on a backdrop click', async ({ page }) => {
    await gotoLatest(page);
    await openFirstReader(page);

    await page.keyboard.press('Escape');
    await expect(page.locator('#reader')).toHaveJSProperty('open', false);

    await openFirstReader(page);
    await page.mouse.click(10, 10);
    await expect(page.locator('#reader')).toHaveJSProperty('open', false);
  });

  test('falls back to the summary when the stored article is missing', async ({
    page,
  }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await row.evaluate((element) => {
      const link = element.querySelector('a.title');
      return {
        blogId: element.dataset.blogId || '',
        href: link.getAttribute('href'),
        summary: element.querySelector('.desc')?.textContent.trim() || '',
      };
    });

    await mockArticles(page, info.blogId, {}, { status: 404 });
    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-body')).toContainText('Full text unavailable');
    await expect(page.locator('#reader-body')).toContainText(
      'Miniflux did not store the article body'
    );
    if (info.summary) {
      await expect(page.locator('#reader-body')).toContainText(info.summary);
    }
    await expect(page.locator('#reader-status')).toHaveText(
      'The full article is unavailable here.'
    );
    await expect(page.locator('#reader-original')).toHaveAttribute('href', info.href);
  });

  test('falls back when the stored article body is empty', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await row.evaluate((element) => {
      const link = element.querySelector('a.title');
      return {
        blogId: element.dataset.blogId || '',
        href: link.getAttribute('href'),
      };
    });

    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<script>window.__emptyArticle = true;</script>',
    });
    await row.locator('a.title').click();

    await expect(page.locator('#reader-body')).toContainText('Full text unavailable');
    await expect(page.locator('#reader-body')).toContainText(
      'Miniflux stored an empty article body'
    );
  });

  test('looks up the article without the URL hash', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await row.evaluate((element) => {
      const link = element.querySelector('a.title');
      return {
        blogId: element.dataset.blogId || '',
        href: link.getAttribute('href'),
      };
    });

    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<p>Hash-free lookup works.</p>',
    });

    await row.locator('a.title').evaluate((link, href) => {
      link.setAttribute('href', `${href}#section`);
    }, info.href);

    await row.locator('a.title').click();

    await expect(page.locator('#reader-body')).toContainText('Hash-free lookup works.');
    await expect(page.locator('#reader-status')).toHaveText('Full article loaded.');
  });

  test('removes reader images that fail to load', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await row.evaluate((element) => {
      const link = element.querySelector('a.title');
      return {
        blogId: element.dataset.blogId || '',
        href: link.getAttribute('href'),
      };
    });

    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<p>Image cleanup</p><img src="/missing-image.png" alt="">',
    });

    await row.locator('a.title').click();

    const image = page.locator('#reader-body img');
    await expect(image).toHaveCount(1);
    await image.evaluate((element) => {
      element.dispatchEvent(new Event('error'));
    });
    await expect(image).toHaveCount(0);
  });

  test('ignores modifier-clicks and rows without a blog id', async ({ page }) => {
    await gotoLatest(page);

    await page.evaluate(() => {
      const row = document.querySelector('#post-list .row[data-blog-id]');
      const link = row.querySelector('a.title');
      document.addEventListener('click', (event) => event.preventDefault(), { once: true });
      link.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          button: 0,
          ctrlKey: true,
        })
      );
    });

    await expect(page.locator('#reader')).toHaveJSProperty('open', false);

    await page.evaluate(() => {
      const row = document.querySelector('#post-list .row[data-blog-id]');
      row.removeAttribute('data-blog-id');
      const link = row.querySelector('a.title');
      document.addEventListener('click', (event) => event.preventDefault(), { once: true });
      link.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
      );
    });

    await expect(page.locator('#reader')).toHaveJSProperty('open', false);
  });

  test('opens reader rows rendered from a blog feed', async ({ page }) => {
    await gotoLatest(page);

    const sidebarLink = page.locator('#blog-list .blog-link').first();
    const blogId = await sidebarLink.getAttribute('data-blog-id');
    await mockFeed(page, blogId, syntheticFeedItems());
    await mockArticles(page, blogId, {
      'https://example.com/first': '<p>Article from the blog feed.</p>',
    });

    await gotoLatest(page, `/?blog=${blogId}`);
    await expect(page.locator('#blog-status-text')).toHaveText('2 items in this feed');

    await page.locator('#blog-items .row a.title').first().click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-title')).toHaveText('Synthetic first item');
    await expect(page.locator('#reader-body')).toContainText('Article from the blog feed.');
  });
});
