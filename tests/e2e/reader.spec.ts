import { test, expect } from './fixtures.ts';
import type { Locator, Page } from '@playwright/test';
import {
  articleHash,
  blogUrl,
  defaultAccountId,
  escapeHtml,
  firstReaderRow,
  gotoBlog,
  gotoLatest,
  mockArticles,
  onePixelPng,
  sampleBlogWithItems,
  urlKey,
} from './support.ts';

async function openFirstReader(page: Page) {
  const row = firstReaderRow(page);
  const info = await row.evaluate((element) => {
    const link = element.querySelector('a.title');
    if (!link) throw new Error('missing title link');
    return {
      blogId: element.dataset.blogId || '',
      href: link.getAttribute('href') ?? '',
      title: link.textContent?.trim() ?? '',
      source: element.querySelector('.row-source-name')?.textContent?.trim() || '',
      date: element.querySelector('.meta time')?.textContent?.trim() || '',
      summary: element.querySelector('.desc')?.textContent?.trim() || '',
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
    route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng }),
  );

  await row.locator('a.title').click();
  await expect(page.locator('#reader')).toHaveJSProperty('open', true);
  return info;
}

const firstBlogReaderRow = (page: Page) =>
  page.locator('#blog-items .row[data-blog-id]:has(a.title[href^="http"])').first();

async function rowInfo(row: Locator) {
  return row.evaluate((element) => {
    const link = element.querySelector('a.title');
    if (!link) throw new Error('missing title link');
    return {
      blogId: element.dataset.blogId || '',
      href: link.getAttribute('href') ?? '',
      title: link.textContent?.trim() ?? '',
    };
  });
}

async function rowLinkInfo(row: Locator) {
  return row.evaluate((element) => {
    const link = element.querySelector('a.title');
    if (!link) throw new Error('missing title link');
    return {
      blogId: element.dataset.blogId || '',
      href: link.getAttribute('href') ?? '',
    };
  });
}

test.describe('article reader', () => {
  test('loads, sanitizes, and closes a stored article', async ({ page }) => {
    await gotoLatest(page);
    const info = await openFirstReader(page);

    await expect(page.locator('#reader-title')).toHaveText(info.title);
    await expect(page.locator('#reader-original')).toHaveAttribute('href', info.href);
    await expect(page.locator('#reader-original')).toHaveAttribute('target', '_blank');
    await expect(page.locator('#reader-original')).toHaveAttribute('rel', 'noopener noreferrer');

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

  test('keeps footnote links inside the reader', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    const filler = Array.from({ length: 30 }, (_, index) => `<p>Filler ${index}.</p>`).join('');
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: [
        '<p>Text<a href="#fn-1">[1]</a></p>',
        filler,
        '<ol><li id="fn-1">Footnote text <a href="#fnref-1">back</a></li></ol>',
        '<p id="fnref-1">Reference</p>',
      ].join(''),
    });

    const urlBefore = page.url();
    const historyLength = await page.evaluate(() => history.length);
    await row.locator('a.title').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', true);

    const footnoteLink = page.locator('#reader-body a', { hasText: '[1]' });
    await expect(footnoteLink).toHaveAttribute('href', '#reader-article-fn-1');
    expect(await footnoteLink.getAttribute('target')).toBeNull();

    await footnoteLink.click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-body')).toContainText('Footnote text');
    expect(page.url()).toBe(urlBefore);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    expect(
      await page.evaluate(() => document.querySelector('#reader-body')?.scrollTop || 0),
    ).toBeGreaterThan(0);
  });

  test('lets keyboard users scroll a long linkless article', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    const paragraphs = Array.from(
      { length: 80 },
      (_, index) =>
        `<p>Paragraph ${index + 1}. This linkless article exists so keyboard scrolling can be verified without any focusable links inside the text. The quick brown fox jumps over the lazy dog while the reader keeps scrolling.</p>`,
    ).join('');
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: `${paragraphs}<p>End of the keyboard scroll test article.</p>`,
    });

    await row.locator('a.title').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-status')).toHaveText('Full article loaded.');
    await expect(page.locator('#reader-body')).toContainText(
      'End of the keyboard scroll test article.',
    );
    await expect(page.locator('#reader-body a')).toHaveCount(0);

    const body = page.locator('#reader-body');
    const overflow = await body.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      scrollTop: element.scrollTop,
    }));
    expect(overflow.scrollHeight).toBeGreaterThan(overflow.clientHeight);
    expect(overflow.scrollTop).toBe(0);

    // Keyboard only from here: Tab until the scroll region takes focus.
    let focused = false;
    for (let attempt = 0; attempt < 10 && !focused; attempt += 1) {
      await page.keyboard.press('Tab');
      focused = await page.evaluate(() => document.activeElement?.id === 'reader-body');
    }
    expect(focused).toBe(true);
    await expect(body).toBeFocused();

    await page.keyboard.press('PageDown');
    await expect.poll(async () => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    const afterPageDown = await body.evaluate((element) => element.scrollTop);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect
      .poll(async () => body.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(afterPageDown);

    await expect(body).toHaveAttribute('tabindex', '0');
    await expect(body).toHaveAttribute('role', 'region');
    const ariaLabel = await body.getAttribute('aria-label');
    expect(ariaLabel?.trim()).toBeTruthy();
    await expect(body).toHaveAccessibleName(/article/i);
  });

  test('shows a link placeholder where an embed was removed', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]:
        '<p>Before.</p><iframe src="https://example.com/embed/abc"></iframe><p>After.</p>',
    });

    await row.locator('a.title').click();

    await expect(page.locator('#reader-body iframe')).toHaveCount(0);
    const placeholder = page.locator('#reader-body a', { hasText: 'example.com' });
    await expect(placeholder).toHaveAttribute('href', 'https://example.com/embed/abc');
    await expect(placeholder).toHaveAttribute('target', '_blank');
    await expect(page.locator('#reader-body')).toContainText('Before.');
    await expect(page.locator('#reader-body')).toContainText('After.');
  });

  test('preserves allowlisted embeds sandboxed and placeholders the rest', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: [
        '<p>Before.</p>',
        '<iframe src="https://www.youtube.com/embed/abc123?autoplay=1&rel=0" onload="window.__embedXss = true" title="Video" width="560" height="315" style="border:0"></iframe>',
        '<iframe src="https://example.com/embed/nope"></iframe>',
        '<video src="https://cdn.example.com/movie.mp4" autoplay></video>',
        '<p>After.</p>',
      ].join(''),
    });
    await page.route('https://www.youtube-nocookie.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<p>player</p>' }),
    );

    await row.locator('a.title').click();

    const frame = page.locator('#reader-body iframe');
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/abc123?rel=0',
    );
    await expect(frame).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-presentation allow-popups',
    );
    await expect(frame).toHaveAttribute('loading', 'lazy');
    await expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    await expect(frame).toHaveAttribute('title', 'Video');
    await expect(frame).toHaveAttribute('width', '560');
    await expect(frame).toHaveAttribute('height', '315');
    expect(await frame.getAttribute('allowfullscreen')).not.toBeNull();
    expect(await frame.getAttribute('onload')).toBeNull();
    expect(await frame.getAttribute('style')).toBeNull();
    expect(await page.evaluate(() => window.__embedXss)).toBeUndefined();

    const placeholder = page.locator('#reader-body a', { hasText: 'example.com' });
    await expect(placeholder).toHaveAttribute('href', 'https://example.com/embed/nope');

    const video = page.locator('#reader-body video');
    await expect(video).toHaveCount(1);
    await expect(video).toHaveAttribute('src', 'https://cdn.example.com/movie.mp4');
    await expect(video).toHaveAttribute('preload', 'none');
    expect(await video.getAttribute('controls')).not.toBeNull();
    expect(await video.getAttribute('autoplay')).toBeNull();

    await expect(page.locator('#reader-body')).toContainText('Before.');
    await expect(page.locator('#reader-body')).toContainText('After.');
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

  test('falls back to the summary when the stored article is missing', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await row.evaluate((element) => {
      const link = element.querySelector('a.title');
      if (!link) throw new Error('missing title link');
      return {
        blogId: element.dataset.blogId || '',
        href: link.getAttribute('href') ?? '',
        summary: element.querySelector('.desc')?.textContent?.trim() || '',
      };
    });

    await mockArticles(page, info.blogId, {}, { status: 404 });
    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-body')).toContainText('Full text unavailable');
    await expect(page.locator('#reader-body')).toContainText(
      'Miniflux did not store the article body',
    );
    if (info.summary) {
      await expect(page.locator('#reader-body')).toContainText(info.summary);
    }
    await expect(page.locator('#reader-status')).toHaveText(
      'The full article is unavailable here.',
    );
    await expect(page.locator('#reader-original')).toHaveAttribute('href', info.href);
  });

  test('falls back when the stored article body is empty', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);

    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<script>window.__emptyArticle = true;</script>',
    });
    await row.locator('a.title').click();

    await expect(page.locator('#reader-body')).toContainText('Full text unavailable');
    await expect(page.locator('#reader-body')).toContainText(
      'Miniflux stored an empty article body',
    );
  });

  test('looks up the article without the URL hash', async ({ page }) => {
    await gotoLatest(page);

    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);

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
    const info = await rowLinkInfo(row);

    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<p>Image cleanup</p><img src="/missing-image.png" alt="">',
    });

    // Let the src resolve. A real 404 also fires `error`, and the app would
    // remove the image before this case can dispatch its own event.
    await page.route('**/missing-image.png', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng }),
    );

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
      const link = row?.querySelector('a.title');
      if (!row || !link) throw new Error('missing row or link');
      document.addEventListener('click', (event) => event.preventDefault(), { once: true });
      link.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          button: 0,
          ctrlKey: true,
        }),
      );
    });

    await expect(page.locator('#reader')).toHaveJSProperty('open', false);

    await page.evaluate(() => {
      const row = document.querySelector('#post-list .row[data-blog-id]');
      const link = row?.querySelector('a.title');
      if (!row || !link) throw new Error('missing row or link');
      row.removeAttribute('data-blog-id');
      document.addEventListener('click', (event) => event.preventDefault(), { once: true });
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    });

    await expect(page.locator('#reader')).toHaveJSProperty('open', false);
  });

  test('opens reader rows rendered from a blog feed', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);
    await expect(page.locator('#blog-status-text')).toHaveText(/\d+ items?/);

    const row = firstBlogReaderRow(page);
    const info = await rowInfo(row);
    await mockArticles(page, blog.id, {
      [urlKey(info.href)]: '<p>Article from the blog page.</p>',
    });

    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-title')).toHaveText(info.title);
    await expect(page.locator('#reader-body')).toContainText('Article from the blog page.');
  });
});

test.describe('article reader on a blog page', () => {
  test('opens from a directly loaded blog page', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);

    const row = firstBlogReaderRow(page);
    const info = await rowInfo(row);
    await mockArticles(page, blog.id, {
      [urlKey(info.href)]: '<p>Directly loaded blog page article.</p>',
    });

    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-title')).toHaveText(info.title);
    await expect(page.locator('#reader-original')).toHaveAttribute('href', info.href);
    await expect(page.locator('#reader-body')).toContainText('Directly loaded blog page article.');
  });

  test('opens after a ClientRouter navigation from home', async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoLatest(page);
    await page.locator(`#blog-list .blog-link[href="${blogUrl(blog.id)}"]`).click();

    const row = firstBlogReaderRow(page);
    await expect(row).toBeAttached();

    const info = await rowInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<p>Article after navigation.</p>',
    });

    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-body')).toContainText('Article after navigation.');
  });

  test("uses the blog page's own rows and article file", { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);

    const row = firstBlogReaderRow(page);
    const info = await rowInfo(row);
    expect(info.blogId).toBe(blog.id);

    await mockArticles(page, blog.id, {
      [urlKey(info.href)]: '<p>Body from the blog page article file.</p>',
    });

    const articleRequest = page.waitForRequest((request) =>
      new RegExp(`/articles/${defaultAccountId}/${blog.id}/[0-9a-f]{32}\\.json$`).test(
        new URL(request.url()).pathname,
      ),
    );
    await row.locator('a.title').click();

    await articleRequest;
    await expect(page.locator('#reader-body')).toContainText(
      'Body from the blog page article file.',
    );
  });

  test('does not push history on a blog page', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);

    const row = firstBlogReaderRow(page);
    const info = await rowInfo(row);
    await mockArticles(page, blog.id, {
      [urlKey(info.href)]: '<p>History stays put.</p>',
    });

    const historyLength = await page.evaluate(() => history.length);
    await row.locator('a.title').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', true);

    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    expect(new URL(page.url()).pathname).toBe(blogUrl(blog.id));
  });

  test('restores focus to the triggering row on close', { tag: '@red' }, async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);

    const row = firstBlogReaderRow(page);
    const info = await rowInfo(row);
    await mockArticles(page, blog.id, {
      [urlKey(info.href)]: '<p>Focus returns to the row.</p>',
    });

    const link = row.locator('a.title');
    await link.click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', true);

    await page.keyboard.press('Escape');
    await expect(page.locator('#reader')).toHaveJSProperty('open', false);
    await expect(link).toBeFocused();
  });
});

test.describe('reader blank-article fallback (#30)', () => {
  for (const [label, body] of [
    ['empty paragraph', '<p><br></p>'],
    ['nbsp paragraph', '<p>&nbsp;</p>'],
    ['empty div', '<div></div>'],
    ['whitespace only', '   '],
  ] as const) {
    test(`shows the fallback for an article that sanitizes to blank markup: ${label}`, async ({
      page,
    }) => {
      await gotoLatest(page);
      const row = firstReaderRow(page);
      const info = await rowLinkInfo(row);
      await mockArticles(page, info.blogId, { [urlKey(info.href)]: body });

      await row.locator('a.title').click();

      await expect(page.locator('#reader')).toHaveJSProperty('open', true);
      await expect(page.locator('#reader-body')).toContainText('Full text unavailable');
      await expect(page.locator('#reader-body')).toContainText('no readable text or images');
      await expect(page.locator('#reader-status')).toHaveText(
        'The full article is unavailable here.',
      );
      await expect(page.locator('#reader-original')).toHaveAttribute('href', info.href);
      const fallbackLink = page.locator('#reader-body a', { hasText: 'Open original article' });
      await expect(fallbackLink).toHaveAttribute('href', info.href);
    });
  }

  test('shows the fallback when the only image fails to load', async ({ page }) => {
    await gotoLatest(page);
    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<img src="https://example.com/gone.png" alt="">',
    });
    await page.route('https://example.com/gone.png', (route) =>
      route.fulfill({ status: 404, contentType: 'text/plain', body: 'gone' }),
    );

    await row.locator('a.title').click();

    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect(page.locator('#reader-body')).toContainText('Full text unavailable');
    await expect(page.locator('#reader-status')).toHaveText(
      'The full article is unavailable here.',
    );
    await expect(page.locator('#reader-original')).toHaveAttribute('href', info.href);
  });

  test('preserves responsive image markup with validated candidates (#31)', async ({ page }) => {
    await gotoLatest(page);
    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: [
        '<p>Responsive.</p>',
        '<img src="https://example.com/small.png" srcset="https://example.com/small.png 480w, javascript:alert(1) 800w, https://example.com/large.png 1024w" sizes="(max-width: 600px) 100vw, 50vw" alt="photo">',
        '<picture><source media="(min-width: 800px)" srcset="https://example.com/wide.png 1200w" type="image/png"><img src="https://example.com/narrow.png" alt="art"></picture>',
      ].join(''),
    });
    await page.route('https://example.com/*.png', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng }),
    );

    await row.locator('a.title').click();

    const responsive = page.locator('#reader-body img[alt="photo"]');
    await expect(responsive).toHaveAttribute('src', 'https://example.com/small.png');
    await expect(responsive).toHaveAttribute(
      'srcset',
      'https://example.com/small.png 480w, https://example.com/large.png 1024w',
    );
    await expect(responsive).toHaveAttribute('sizes', '(max-width: 600px) 100vw, 50vw');

    const source = page.locator('#reader-body picture > source');
    await expect(source).toHaveCount(1);
    await expect(source).toHaveAttribute('srcset', 'https://example.com/wide.png 1200w');
    await expect(source).toHaveAttribute('media', '(min-width: 800px)');
    await expect(page.locator('#reader-body picture > img')).toHaveAttribute(
      'src',
      'https://example.com/narrow.png',
    );
    await expect(page.locator('#reader-status')).toHaveText('Full article loaded.');
  });

  test('promotes lazy-load data-src images (#32)', async ({ page }) => {
    await gotoLatest(page);
    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: [
        '<p>Lazy.</p>',
        '<img data-src="https://example.com/real.png" alt="data only">',
        '<img src="https://example.com/placeholder.png" data-src="https://example.com/real2.png" alt="placeholder swap">',
        '<img data-srcset="https://example.com/a.png 480w, https://example.com/b.png 1024w" sizes="100vw" alt="srcset only">',
      ].join(''),
    });
    await page.route('https://example.com/*.png', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng }),
    );

    await row.locator('a.title').click();

    await expect(page.locator('#reader-body img[alt="data only"]')).toHaveAttribute(
      'src',
      'https://example.com/real.png',
    );
    await expect(page.locator('#reader-body img[alt="placeholder swap"]')).toHaveAttribute(
      'src',
      'https://example.com/real2.png',
    );
    const srcsetOnly = page.locator('#reader-body img[alt="srcset only"]');
    await expect(srcsetOnly).toHaveAttribute('src', 'https://example.com/a.png');
    await expect(srcsetOnly).toHaveAttribute(
      'srcset',
      'https://example.com/a.png 480w, https://example.com/b.png 1024w',
    );
    await expect(page.locator('#reader-status')).toHaveText('Full article loaded.');
  });

  test('caps a pathological 30k-element article instead of freezing (#33)', async ({ page }) => {
    test.setTimeout(90_000);
    await gotoLatest(page);
    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    const paragraphs = Array.from({ length: 30_000 }, (_, index) => `<p>Para ${index}.</p>`).join(
      '',
    );
    await mockArticles(page, info.blogId, { [urlKey(info.href)]: paragraphs });

    const started = Date.now();
    await row.locator('a.title').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    await expect
      .poll(async () => page.locator('#reader-status').textContent(), { timeout: 30_000 })
      .not.toBe('Loading the full article.');
    const elapsed = Date.now() - started;
    const elementCount = await page
      .locator('#reader-body')
      .evaluate((element) => element.querySelectorAll('*').length);
    console.log(
      `#33 measurement: 30k-node click-to-content ${elapsed}ms, rendered elements ${elementCount}`,
    );
    test.info().annotations.push({
      type: 'measurement',
      description: `30k-node click-to-content ${elapsed}ms, elements ${elementCount}`,
    });

    expect(elementCount).toBeLessThanOrEqual(3200);
    expect(elapsed).toBeLessThan(5000);
    await expect(page.locator('#reader-body')).toContainText('Para 0.');
    await expect(page.locator('#reader-body')).toContainText('only the first part is shown');
    await expect(page.locator('#reader-body')).not.toContainText('Para 29999.');
    await expect(page.locator('#reader-status')).toHaveText(/Only the first part is shown/);
    const noticeLink = page.locator('#reader-body .reader-truncated a');
    await expect(noticeLink).toHaveAttribute('href', info.href);

    await page.keyboard.press('Escape');
    await expect(page.locator('#reader')).toHaveJSProperty('open', false);
  });

  test('demotes article headings and landmarks inside the dialog (#34)', async ({ page }) => {
    await gotoLatest(page);
    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]:
        '<main><h1>Article H1</h1><h2>Sub heading</h2><h6>Deep heading</h6><p>Body text.</p></main>',
    });

    await row.locator('a.title').click();

    await expect(page.locator('#reader-body')).toContainText('Body text.');
    expect(await page.evaluate(() => document.querySelectorAll('main').length)).toBe(1);
    await expect(page.locator('#reader-body main')).toHaveCount(0);
    await expect(page.locator('#reader-body section')).toHaveCount(1);
    await expect(page.locator('#reader-body h1')).toHaveCount(0);
    await expect(page.locator('#reader-body h2')).toHaveText('Article H1');
    await expect(page.locator('#reader-body h3')).toHaveText('Sub heading');
    await expect(page.locator('#reader-body h6')).toHaveText('Deep heading');
    await expect(page.locator('#reader-status')).toHaveText('Full article loaded.');
  });

  test('validates blockquote and q cite attributes (#35)', async ({ page }) => {
    await gotoLatest(page);
    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: [
        '<blockquote cite="javascript:alert(1)">bad cite</blockquote>',
        '<blockquote cite="https://example.com/source">good cite</blockquote>',
        '<p><q cite="data:text/html,x">bad q cite</q></p>',
        '<p><q cite="https://example.com/q">good q cite</q></p>',
      ].join(''),
    });

    await row.locator('a.title').click();

    const badQuote = page.locator('#reader-body blockquote', { hasText: 'bad cite' });
    expect(await badQuote.getAttribute('cite')).toBeNull();
    const goodQuote = page.locator('#reader-body blockquote', { hasText: 'good cite' });
    await expect(goodQuote).toHaveAttribute('cite', 'https://example.com/source');
    const badQ = page.locator('#reader-body q', { hasText: 'bad q cite' });
    expect(await badQ.getAttribute('cite')).toBeNull();
    const goodQ = page.locator('#reader-body q', { hasText: 'good q cite' });
    await expect(goodQ).toHaveAttribute('cite', 'https://example.com/q');
  });

  test('fetches only the opened article file, one per article (#69)', async ({ page }) => {
    const blog = sampleBlogWithItems();
    await gotoBlog(page, blog.id);

    const rows = page.locator('#blog-items .row[data-blog-id]:has(a.title[href^="http"])');
    const first = await rowInfo(rows.nth(0));
    const second = await rowInfo(rows.nth(1));
    expect(second.href).not.toBe(first.href);

    const filler = `<p>${'archive filler '.repeat(400)}</p>`;
    await mockArticles(page, blog.id, {
      [urlKey(first.href)]: '<p>First per-article body.</p>',
      [urlKey(second.href)]: '<p>Second per-article body.</p>',
      'https://example.com/never-opened': filler,
    });

    const requested: string[] = [];
    const payloads: number[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/articles/')) requested.push(pathname);
    });
    page.on('response', (response) => {
      const { pathname } = new URL(response.url());
      if (!pathname.startsWith('/articles/')) return;
      void response
        .body()
        .then((body) => payloads.push(body.length))
        .catch(() => undefined);
    });

    await rows.nth(0).locator('a.title').click();
    await expect(page.locator('#reader-body')).toContainText('First per-article body.');
    expect(requested).toEqual([
      `/articles/${defaultAccountId}/${blog.id}/${articleHash(urlKey(first.href))}.json`,
    ]);

    await page.locator('#reader-close').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', false);

    await rows.nth(1).locator('a.title').click();
    await expect(page.locator('#reader-body')).toContainText('Second per-article body.');
    expect(requested).toEqual([
      `/articles/${defaultAccountId}/${blog.id}/${articleHash(urlKey(first.href))}.json`,
      `/articles/${defaultAccountId}/${blog.id}/${articleHash(urlKey(second.href))}.json`,
    ]);
    // Each open transferred a single small article, not the blog archive.
    expect(payloads.length).toBeGreaterThanOrEqual(2);
    for (const payload of payloads) expect(payload).toBeLessThan(1000);
  });

  test('still loads an article whose only content is a working image', async ({ page }) => {
    await gotoLatest(page);
    const row = firstReaderRow(page);
    const info = await rowLinkInfo(row);
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]: '<img src="https://example.com/works.png" alt="A photo">',
    });
    await page.route('https://example.com/works.png', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng }),
    );

    await row.locator('a.title').click();

    await expect(page.locator('#reader-body img')).toHaveCount(1);
    await expect(page.locator('#reader-status')).toHaveText('Full article loaded.');
    await expect(page.locator('#reader-body')).not.toContainText('Full text unavailable');
  });
});
