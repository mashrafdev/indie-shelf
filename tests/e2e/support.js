import { readFileSync } from 'node:fs';

export const data = JSON.parse(
  readFileSync(new URL('../../src/data/posts.json', import.meta.url), 'utf8')
);

export const toSearchKey = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export const hostOf = (value) => {
  try {
    return new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
};

export const urlKey = (
  value,
  base = process.env.E2E_BASE_URL || `http://127.0.0.1:${process.env.E2E_PORT || '4399'}/`
) => {
  const url = new URL(value, base);
  url.hash = '';
  return url.href;
};

export const firstWord = (value) =>
  String(value || '')
    .trim()
    .split(/\s+/)[0] || '';

export const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

export async function gotoLatest(page, path = '/') {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page.locator('#post-list .row').first().waitFor({ state: 'attached' });
}

export function firstReaderRow(page) {
  return page
    .locator('#post-list .row[data-blog-id]:has(a.title[href^="http"])')
    .first();
}

export async function mockFeed(page, blogId, items, options = {}) {
  const { status = 200, delay = 0 } = options;

  await page.route(`**/feeds/${blogId}.json`, async (route) => {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (status !== 200) {
      await route.fulfill({ status, contentType: 'text/plain', body: 'feed error' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ generatedAt: data.generatedAt, items }),
    });
  });
}

export async function mockArticles(page, blogId, items, options = {}) {
  const { status = 200 } = options;

  await page.route(`**/articles/${blogId}.json`, async (route) => {
    if (status !== 200) {
      await route.fulfill({ status, contentType: 'text/plain', body: 'article error' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items }),
    });
  });
}

export function syntheticFeedItems() {
  return [
    {
      title: 'Synthetic first item',
      link: 'https://example.com/first',
      date: '2026-12-01T00:00:00.000Z',
      desc: 'First synthetic summary.',
      image: 'https://example.com/first.png',
    },
    {
      title: 'Unsafe item should be skipped',
      link: 'javascript:alert(1)',
      date: '2026-12-02T00:00:00.000Z',
    },
    {
      title: 'Synthetic second item',
      link: 'https://example.com/second',
    },
  ];
}
