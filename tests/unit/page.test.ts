import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { accountBlogPaths, accountHomePaths } from '../../src/lib/blog-pages.ts';
import { readAccounts } from '../../src/lib/boundaries.ts';
import { blogItemsFromData, getBlogEntries } from '../../src/lib/blogs.ts';
import { buildBlogPageMeta, buildDirectoryPageMeta, buildPageModel } from '../../src/lib/page.ts';
import type { Blog } from '../../src/lib/types.ts';

const accounts = readAccounts(
  JSON.parse(readFileSync(new URL('../../src/data/accounts.json', import.meta.url), 'utf8')),
);
const [defaultSnapshot, secondarySnapshot] = accounts.accounts;
const secondarySummary = { id: secondarySnapshot!.id, name: secondarySnapshot!.name };

const guestSnapshot = {
  generatedAt: '2026-12-05T00:00:00.000Z',
  blogs: [],
  posts: [],
};

test('account page models include the account name', () => {
  const account = buildPageModel(guestSnapshot, 'en', secondarySummary);
  assert.match(account.title, new RegExp(secondarySummary.name));
  assert.match(account.description, new RegExp(secondarySummary.name));

  const arabic = buildPageModel(guestSnapshot, 'ar', secondarySummary);
  assert.match(arabic.title, new RegExp(secondarySummary.name));
  assert.match(arabic.description, new RegExp(secondarySummary.name));
  assert.notEqual(arabic.description, account.description);
});

test('blog page metadata includes the blog and the account', () => {
  const blog = { title: 'Example Blog', host: 'example.com' } as Blog;

  const account = buildBlogPageMeta(blog, 3, 'en', secondarySummary);
  assert.match(account.title, /Example Blog/);
  assert.match(account.title, new RegExp(secondarySummary.name));
  assert.match(account.description, /example\.com/);
  assert.match(account.description, new RegExp(secondarySummary.name));

  const arabic = buildBlogPageMeta(blog, 3, 'ar', secondarySummary);
  assert.match(arabic.title, /Example Blog/);
  assert.match(arabic.title, new RegExp(secondarySummary.name));
  assert.notEqual(arabic.description, account.description);
});

test('directory page metadata names the account in both locales', () => {
  const account = buildDirectoryPageMeta('en', secondarySummary);
  assert.match(account.title, new RegExp(secondarySummary.name));
  assert.match(account.description, new RegExp(secondarySummary.name));

  const arabic = buildDirectoryPageMeta('ar', secondarySummary);
  assert.match(arabic.title, new RegExp(secondarySummary.name));
  assert.notEqual(arabic.description, account.description);
});

test('account home paths cover every account in both locales', () => {
  const english = accountHomePaths(accounts, 'en');
  const arabic = accountHomePaths(accounts, 'ar');

  assert.deepEqual(
    english.map((entry) => entry.params.account),
    accounts.accounts.map((account) => account.id),
  );
  assert.deepEqual(
    arabic.map((entry) => entry.params.account),
    accounts.accounts.map((account) => account.id),
  );

  for (const entry of english) {
    const snapshot = accounts.accounts.find((account) => account.id === entry.params.account);
    assert.ok(snapshot);
    assert.deepEqual(entry.props.account, {
      id: snapshot.id,
      name: snapshot.name,
    });
    assert.equal(entry.props.data.generatedAt, accounts.generatedAt);
    assert.deepEqual(entry.props.data.blogs, snapshot.blogs);
    assert.deepEqual(entry.props.data.posts, snapshot.posts);
  }
});

test('account blog paths stay inside each account in both locales', () => {
  const english = accountBlogPaths(accounts, 'en');
  const arabic = accountBlogPaths(accounts, 'ar');

  assert.deepEqual(
    arabic.map((entry) => entry.params),
    english.map((entry) => entry.params),
  );

  for (const snapshot of accounts.accounts) {
    const expectedIds = getBlogEntries(snapshot).map((blog) => blog.id);
    const actualIds = english
      .filter((entry) => entry.params.account === snapshot.id)
      .map((entry) => entry.params.id);
    assert.deepEqual(actualIds, expectedIds);
  }

  const shared = getBlogEntries(defaultSnapshot!).find((blog) =>
    getBlogEntries(secondarySnapshot!).some((entry) => entry.id === blog.id),
  );
  assert.ok(shared, 'fixture needs a shared blog');

  const personal = english.find(
    (entry) => entry.params.account === defaultSnapshot!.id && entry.params.id === shared.id,
  );
  const work = english.find(
    (entry) => entry.params.account === secondarySnapshot!.id && entry.params.id === shared.id,
  );
  assert.ok(personal && work);
  assert.ok(personal.props.rows.length > work.props.rows.length);
  assert.ok(blogItemsFromData(defaultSnapshot!).get(shared.id)!.length > 0);

  for (const entry of english) {
    assert.equal(entry.props.account.id, entry.params.account);
    assert.equal(entry.props.blog.id, entry.params.id);
  }
});

test('blog share image prefers the icon, then the newest post image, then the fallback (#42)', async () => {
  const { blogShareImage, DEFAULT_OG_IMAGE_PATH } = await import('../../src/lib/page.ts');
  const rows = [
    {
      title: 'Newest',
      postUrl: 'https://example.com/a',
      date: '2026-12-06',
      imageUrl: 'https://example.com/a.png',
    },
  ];

  assert.equal(
    blogShareImage({ icon: '/icons/example-com.png' }, rows, 'https://indieshelf.example/'),
    'https://indieshelf.example/icons/example-com.png',
  );
  assert.equal(
    blogShareImage({ icon: '' }, rows, 'https://indieshelf.example/'),
    'https://example.com/a.png',
  );
  assert.equal(
    blogShareImage({ icon: '' }, [], 'https://indieshelf.example/'),
    `https://indieshelf.example${DEFAULT_OG_IMAGE_PATH}`,
  );
});

test('blog JSON-LD identifies the blog and its latest posts (#42)', async () => {
  const { buildBlogJsonLd } = await import('../../src/lib/page.ts');
  const blog = {
    id: 'example-com',
    title: 'Example Blog',
    host: 'example.com',
    siteUrl: 'https://example.com/',
    feedUrl: 'https://example.com/feed.xml',
    icon: '',
    showHost: false,
    latestDate: '2026-12-06T08:00:00.000Z',
    todayCount: 0,
  } as Blog;
  const rows = [
    {
      title: 'Hello </script> world',
      postUrl: 'https://example.com/hello',
      date: '2026-12-06T08:00:00.000Z',
      imageUrl: 'https://example.com/hello.png',
    },
  ];

  const jsonLd = buildBlogJsonLd({
    blog,
    rows,
    locale: 'en',
    account: secondarySummary,
    canonicalUrl: 'https://indieshelf.example/a/personal/blog/example-com/',
    imageUrl: 'https://indieshelf.example/icons/example-com.png',
    description: 'Posts from example.com',
  }) as Record<string, unknown>;

  assert.equal(jsonLd['@type'], 'Blog');
  assert.equal(jsonLd.name, 'Example Blog');
  assert.equal(jsonLd.url, 'https://indieshelf.example/a/personal/blog/example-com/');
  assert.equal(jsonLd.image, 'https://indieshelf.example/icons/example-com.png');
  assert.equal(jsonLd.inLanguage, 'en');
  const posts = jsonLd.blogPost as Array<Record<string, unknown>>;
  assert.equal(posts[0]?.['@type'], 'BlogPosting');
  assert.equal(posts[0]?.url, 'https://example.com/hello');
  assert.equal(posts[0]?.datePublished, '2026-12-06T08:00:00.000Z');
});
