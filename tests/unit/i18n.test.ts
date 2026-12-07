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
  assert.equal(t('ar', 'app.updated', { date: '٥ ديسمبر ٢٠٢٦' }), 'آخر تحديث ٥ ديسمبر ٢٠٢٦');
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
    buildPageModel({ generatedAt: '2026-12-05T00:00:00.000Z', blogs: [], posts: [] }, 'en', account)
      .description,
    'The latest stories from 0 personal blogs in Personal, refreshed twice a day.',
  );
  assert.match(
    buildPageModel({ generatedAt: '2026-12-05T00:00:00.000Z', blogs: [], posts: [] }, 'ar', account)
      .description,
    /أحدث القصص/,
  );
});

test('home descriptions pluralize the blog count at CLDR boundaries (#45)', () => {
  const account = { id: 'personal', name: 'Personal' };
  const blogs = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      title: `Blog ${index + 1}`,
      siteUrl: `https://blog${index + 1}.example/`,
      feedUrl: `https://blog${index + 1}.example/feed`,
      icon: '',
    }));
  const description = (locale: 'en' | 'ar', count: number) =>
    buildPageModel(
      { generatedAt: '2026-12-05T00:00:00.000Z', blogs: blogs(count), posts: [] },
      locale,
      account,
    ).description;

  assert.equal(
    description('en', 1),
    'The latest stories from 1 personal blog in Personal, refreshed twice a day.',
  );
  assert.equal(
    description('en', 2),
    'The latest stories from 2 personal blogs in Personal, refreshed twice a day.',
  );
  assert.equal(
    description('en', 3),
    'The latest stories from 3 personal blogs in Personal, refreshed twice a day.',
  );
  assert.equal(
    description('en', 11),
    'The latest stories from 11 personal blogs in Personal, refreshed twice a day.',
  );

  assert.match(description('ar', 1), /مدونة شخصية واحدة/);
  assert.match(description('ar', 2), /مدونتين شخصيتين/);
  assert.match(description('ar', 3), /3 مدونات شخصية/);
  assert.match(description('ar', 10), /10 مدونات شخصية/);
  assert.match(description('ar', 11), /11 مدونة شخصية/);
  assert.match(description('ar', 100), /100 مدونة شخصية/);
});

test('filtered blog counts pluralize on the total (#45)', () => {
  assert.equal(tn('en', 'sidebar.countFiltered', 1, { shown: '1' }), '1 of 1 blog');
  assert.equal(tn('en', 'sidebar.countFiltered', 2, { shown: '1' }), '1 of 2 blogs');
  assert.equal(tn('en', 'sidebar.countFiltered', 40, { shown: '3' }), '3 of 40 blogs');

  assert.equal(tn('ar', 'sidebar.countFiltered', 1, { shown: '1' }), '1 من مدونة واحدة');
  assert.equal(tn('ar', 'sidebar.countFiltered', 2, { shown: '1' }), '1 من مدونتين');
  assert.equal(tn('ar', 'sidebar.countFiltered', 3, { shown: '1' }), '1 من 3 مدونات');
  assert.equal(tn('ar', 'sidebar.countFiltered', 10, { shown: '2' }), '2 من 10 مدونات');
  assert.equal(tn('ar', 'sidebar.countFiltered', 11, { shown: '9' }), '9 من 11 مدونة');
  assert.equal(tn('ar', 'sidebar.countFiltered', 100, { shown: '9' }), '9 من 100 مدونة');
});
