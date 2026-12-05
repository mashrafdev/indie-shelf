import assert from 'node:assert/strict';
import test from 'node:test';
import { formatPostDate } from '../../src/lib/dates.ts';
import {
  dirOf,
  formatNumber,
  localizePath,
  localeOf,
  normalizePath,
  stripLocale,
  t,
  tn,
} from '../../src/lib/i18n.ts';
import { buildPageModel } from '../../src/lib/page.ts';

test('locale helpers normalize document language values', () => {
  assert.equal(localeOf('ar'), 'ar');
  assert.equal(localeOf('ar-EG'), 'ar');
  assert.equal(localeOf('en-GB'), 'en');
  assert.equal(localeOf(undefined), 'en');
  assert.equal(dirOf('ar'), 'rtl');
  assert.equal(dirOf('en'), 'ltr');
});

test('paths localize under /ar and strip back to a neutral path', () => {
  assert.equal(localizePath('en', '/'), '/');
  assert.equal(localizePath('ar', '/'), '/ar/');
  assert.equal(localizePath('ar', '/blog/example/'), '/ar/blog/example/');
  assert.equal(localizePath('en', 'blog/example/'), '/blog/example/');
  assert.equal(stripLocale('/ar/'), '/');
  assert.equal(stripLocale('/ar/blog/example/'), '/blog/example/');
  assert.equal(stripLocale('/arabic/'), '/arabic/');
  assert.equal(normalizePath('/blog/example'), '/blog/example/');
  assert.equal(normalizePath('/'), '/');
});

test('message interpolation works in both locales', () => {
  assert.equal(t('en', 'app.updated', { date: 'Dec 5, 2026' }), 'Updated Dec 5, 2026');
  assert.equal(
    t('ar', 'app.updated', { date: '٥ ديسمبر ٢٠٢٦' }),
    'آخر تحديث ٥ ديسمبر ٢٠٢٦'
  );
  assert.equal(t('en', 'home.count.other', { count: 4 }), '4 posts');
});

test('plural lookup matches CLDR categories and formats numbers', () => {
  assert.equal(tn('en', 'home.count', 0), '0 posts');
  assert.equal(tn('en', 'home.count', 1), '1 post');
  assert.equal(tn('en', 'home.count', 3), '3 posts');

  assert.equal(tn('ar', 'home.count', 0), 'لا مقالات');
  assert.equal(tn('ar', 'home.count', 1), 'مقالة واحدة');
  assert.equal(tn('ar', 'home.count', 2), 'مقالتان');
  assert.match(tn('ar', 'home.count', 3), /مقالات/);
  assert.match(tn('ar', 'home.count', 11), /مقالة/);

  assert.equal(formatNumber('en', 1234), '1,234');
});

test('dates follow the requested locale', () => {
  assert.equal(formatPostDate('2026-12-01'), 'Dec 1, 2026');
  assert.equal(formatPostDate('2026-12-01', 'en'), 'Dec 1, 2026');
  const arabicDate = formatPostDate('2026-12-01', 'ar');
  assert.ok(arabicDate.length > 0);
  assert.notEqual(arabicDate, 'Dec 1, 2026');
});

test('page descriptions are localized and name the account', () => {
  const account = { id: 'personal', name: 'Personal' };

  assert.equal(
    buildPageModel(
      { generatedAt: '2026-12-05T00:00:00.000Z', blogs: [], posts: [] },
      'en',
      account
    ).description,
    'The latest stories from 0 personal blogs in Personal, refreshed twice a day.'
  );
  assert.match(
    buildPageModel(
      { generatedAt: '2026-12-05T00:00:00.000Z', blogs: [], posts: [] },
      'ar',
      account
    ).description,
    /أحدث القصص/
  );
});
