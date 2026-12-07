import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeArticle } from '../../scripts/fetch-feeds.ts';

const BASE = 'https://example.com/post';

// #31: responsive image markup survives the build sanitizer with
// per-candidate URL validation.
test('sanitizeArticle preserves validated srcset and sizes (#31)', () => {
  const html = sanitizeArticle(
    '<img src="https://example.com/small.png" srcset="https://example.com/small.png 480w, https://example.com/large.png 1024w" sizes="(max-width: 600px) 100vw, 50vw" alt="photo">',
    BASE,
  );
  assert.match(
    html,
    /srcset="https:\/\/example\.com\/small\.png 480w, https:\/\/example\.com\/large\.png 1024w"/,
  );
  assert.match(html, /sizes="\(max-width: 600px\) 100vw, 50vw"/);
  assert.match(html, /src="https:\/\/example\.com\/small\.png"/);
});

test('sanitizeArticle drops unsafe srcset candidates but keeps safe ones (#31)', () => {
  const html = sanitizeArticle(
    '<img src="https://example.com/small.png" srcset="javascript:alert(1) 480w, https://example.com/large.png 2x, data:image/png;base64,AAAA 3x">',
    BASE,
  );
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.includes('data:image'));
  assert.match(html, /srcset="https:\/\/example\.com\/large\.png 2x"/);
});

test('sanitizeArticle preserves picture and source with validated srcset (#31)', () => {
  const html = sanitizeArticle(
    '<picture><source media="(min-width: 800px)" srcset="https://example.com/wide.png 1200w" type="image/png"><img src="https://example.com/small.png" alt="photo"></picture>',
    BASE,
  );
  assert.match(html, /<picture>/);
  assert.match(html, /<source[^>]*srcset="https:\/\/example\.com\/wide\.png 1200w"/);
  assert.match(html, /media="\(min-width: 800px\)"/);
  assert.match(html, /<img[^>]*src="https:\/\/example\.com\/small\.png"/);
});

test('sanitizeArticle resolves relative srcset candidates against the post (#31)', () => {
  const html = sanitizeArticle('<img src="/a.png" srcset="/a.png 1x, /b.png 2x">', BASE);
  assert.match(
    html,
    /srcset="https:\/\/example\.com\/a\.png 1x, https:\/\/example\.com\/b\.png 2x"/,
  );
});

// #32: lazy-load data-* images are promoted at the build layer.
test('sanitizeArticle promotes data-src when src is missing (#32)', () => {
  const html = sanitizeArticle(
    '<p>text</p><img data-src="https://example.com/real.png" alt="photo">',
    BASE,
  );
  assert.match(html, /<img[^>]*src="https:\/\/example\.com\/real\.png"/);
  assert.ok(!html.includes('data-src'));
});

test('sanitizeArticle promotes data-original and data-lazy-src (#32)', () => {
  const original = sanitizeArticle('<img data-original="https://example.com/orig.png">', BASE);
  assert.match(original, /src="https:\/\/example\.com\/orig\.png"/);
  const lazy = sanitizeArticle('<img data-lazy-src="https://example.com/lazy.png">', BASE);
  assert.match(lazy, /src="https:\/\/example\.com\/lazy\.png"/);
});

test('sanitizeArticle replaces a data: placeholder src with data-src (#32)', () => {
  const html = sanitizeArticle(
    '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-src="https://example.com/real.png">',
    BASE,
  );
  assert.match(html, /src="https:\/\/example\.com\/real\.png"/);
  assert.ok(!html.includes('data:image'));
});

test('sanitizeArticle replaces a placeholder-named src with data-src (#32)', () => {
  const html = sanitizeArticle(
    '<img src="https://example.com/placeholder.png" data-src="https://example.com/real.png">',
    BASE,
  );
  assert.match(html, /src="https:\/\/example\.com\/real\.png"/);
});

test('sanitizeArticle keeps a real src when no lazy candidate exists (#32)', () => {
  const html = sanitizeArticle(
    '<img src="https://example.com/real.png" data-src="https://example.com/real.png">',
    BASE,
  );
  assert.match(html, /src="https:\/\/example\.com\/real\.png"/);
});

test('sanitizeArticle promotes data-srcset and derives src from srcset (#32)', () => {
  const html = sanitizeArticle(
    '<img data-srcset="https://example.com/a.png 480w, https://example.com/b.png 1024w" sizes="100vw">',
    BASE,
  );
  assert.match(html, /src="https:\/\/example\.com\/a\.png"/);
  assert.match(
    html,
    /srcset="https:\/\/example\.com\/a\.png 480w, https:\/\/example\.com\/b\.png 1024w"/,
  );
  assert.match(html, /sizes="100vw"/);
});

// Shared srcset helpers used by both sanitization layers.
test('srcset helpers parse and validate candidates (#31)', async () => {
  const mod = (await import('../../src/lib/srcset.ts')) as Record<string, unknown>;
  assert.equal(typeof mod.sanitizeSrcset, 'function', 'sanitizeSrcset export is missing');
  assert.equal(typeof mod.firstSrcsetUrl, 'function', 'firstSrcsetUrl export is missing');
  assert.equal(typeof mod.isValidSizes, 'function', 'isValidSizes export is missing');

  const sanitizeSrcset = mod.sanitizeSrcset as (
    value: unknown,
    resolve: (url: string) => string,
  ) => string;
  const resolve = (url: string) => (url.startsWith('https://') ? url : '');
  assert.equal(
    sanitizeSrcset(
      'https://example.com/a.png 480w, javascript:alert(1) 2x, https://example.com/b.png',
      resolve,
    ),
    'https://example.com/a.png 480w, https://example.com/b.png',
  );
  assert.equal(sanitizeSrcset('https://example.com/a.png bogus', resolve), '');
  assert.equal(
    (mod.firstSrcsetUrl as (v: unknown) => string)(
      'https://example.com/a.png 1x, https://example.com/b.png 2x',
    ),
    'https://example.com/a.png',
  );
  assert.equal(
    (mod.isValidSizes as (v: unknown) => boolean)('(max-width: 600px) 100vw, 50vw'),
    true,
  );
  assert.equal(
    (mod.isValidSizes as (v: unknown) => boolean)('100vw; background:url(javascript:1)'),
    false,
  );
});
