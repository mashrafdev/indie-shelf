import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { blogItemsFromData, createBlogIndex, getBlogEntries } from '../../src/lib/blogs.ts';
import type { FeedSnapshot, SnapshotInput } from '../../src/lib/types.ts';

/**
 * Issue #21: distinct blogs sharing a host must not merge into one.
 *
 * ID scheme (Mahmoud's Option A, 2026-12-07):
 * - Site identity is host + normalized path of the site URL.
 * - A host with one blog keeps the host slug, whatever the path.
 * - On a multi-blog host the root-path blog keeps the host slug and
 *   non-root blogs get host slug + '-' + path slug.
 * - Slug collisions (or a path that slugifies to empty) get a deterministic
 *   '-' + first 6 hex chars of SHA-256(normalized site URL) suffix.
 */

const hash6 = (normalizedUrl: string): string =>
  createHash('sha256').update(normalizedUrl).digest('hex').slice(0, 6);

const blogEntry = (title: string, siteUrl: string, feedUrl = '') => ({
  title,
  siteUrl,
  feedUrl: feedUrl || `${siteUrl.replace(/\/?$/, '/')}feed.xml`,
  icon: '',
});

const idsBySiteUrl = (blogs: ReturnType<typeof blogEntry>[]): Map<string, string> =>
  new Map(getBlogEntries({ blogs }).map((blog) => [blog.siteUrl, blog.id]));

test('a root-path blog keeps the host slug', () => {
  const ids = idsBySiteUrl([blogEntry('Example', 'https://example.com/')]);
  assert.equal(ids.get('https://example.com/'), 'example-com');
});

test('a lone non-root blog on its host keeps the host slug', () => {
  const ids = idsBySiteUrl([blogEntry('Alice', 'https://example.com/alice')]);
  assert.equal(ids.get('https://example.com/alice'), 'example-com');
});

test('two blogs on one host get distinct host+path IDs', () => {
  const ids = idsBySiteUrl([
    blogEntry('Alice', 'https://example.com/alice'),
    blogEntry('Bob', 'https://example.com/bob'),
  ]);
  assert.equal(ids.get('https://example.com/alice'), 'example-com-alice');
  assert.equal(ids.get('https://example.com/bob'), 'example-com-bob');
});

test('the root-path blog keeps the host slug next to a path blog', () => {
  const ids = idsBySiteUrl([
    blogEntry('Root', 'https://example.com/'),
    blogEntry('Alice', 'https://example.com/alice'),
  ]);
  assert.equal(ids.get('https://example.com/'), 'example-com');
  assert.equal(ids.get('https://example.com/alice'), 'example-com-alice');
});

test('nested paths slugify segment by segment', () => {
  const ids = idsBySiteUrl([
    blogEntry('Root', 'https://example.com/'),
    blogEntry('Deep', 'https://example.com/blogs/alice-smith'),
  ]);
  assert.equal(ids.get('https://example.com/blogs/alice-smith'), 'example-com-blogs-alice-smith');
});

test('slug collisions get hash suffixes on every colliding blog, order-independent', () => {
  const forward = idsBySiteUrl([
    blogEntry('Dash', 'https://example.com/a-b'),
    blogEntry('Slash', 'https://example.com/a/b'),
  ]);
  const reversed = idsBySiteUrl([
    blogEntry('Slash', 'https://example.com/a/b'),
    blogEntry('Dash', 'https://example.com/a-b'),
  ]);

  const dashId = `example-com-a-b-${hash6('https://example.com/a-b')}`;
  const slashId = `example-com-a-b-${hash6('https://example.com/a/b')}`;
  assert.equal(forward.get('https://example.com/a-b'), dashId);
  assert.equal(forward.get('https://example.com/a/b'), slashId);
  assert.notEqual(dashId, slashId);
  assert.deepEqual(reversed, forward);
});

test('case variants of one path are distinct blogs with hash-suffixed IDs', () => {
  const ids = idsBySiteUrl([
    blogEntry('Upper', 'https://example.com/Alice'),
    blogEntry('Lower', 'https://example.com/alice'),
  ]);
  assert.equal(
    ids.get('https://example.com/Alice'),
    `example-com-alice-${hash6('https://example.com/Alice')}`,
  );
  assert.equal(
    ids.get('https://example.com/alice'),
    `example-com-alice-${hash6('https://example.com/alice')}`,
  );
});

test('cross-host host-slug collisions get hash suffixes', () => {
  const ids = idsBySiteUrl([
    blogEntry('Dashed', 'https://a-b.example.com/'),
    blogEntry('Dotted', 'https://a.b.example.com/'),
  ]);
  assert.equal(
    ids.get('https://a-b.example.com/'),
    `a-b-example-com-${hash6('https://a-b.example.com/')}`,
  );
  assert.equal(
    ids.get('https://a.b.example.com/'),
    `a-b-example-com-${hash6('https://a.b.example.com/')}`,
  );
});

test('a path that slugifies to empty gets the hash form', () => {
  const ids = idsBySiteUrl([
    blogEntry('Root', 'https://example.com/'),
    blogEntry('Arabic', 'https://example.com/مدونة'),
  ]);
  assert.equal(ids.get('https://example.com/'), 'example-com');
  assert.equal(
    ids.get('https://example.com/مدونة'),
    `example-com-${hash6('https://example.com/مدونة')}`,
  );
});

test('identity ignores scheme, trailing slash, duplicate slashes, query and fragment', () => {
  const withRoot = (siteUrl: string) =>
    idsBySiteUrl([blogEntry('Root', 'https://example.com/'), blogEntry('Alice', siteUrl)]).get(
      siteUrl,
    );

  assert.equal(withRoot('https://example.com/alice'), 'example-com-alice');
  assert.equal(withRoot('http://example.com/alice'), 'example-com-alice');
  assert.equal(withRoot('https://example.com/alice/'), 'example-com-alice');
  assert.equal(withRoot('https://example.com//alice'), 'example-com-alice');
  assert.equal(withRoot('https://example.com/alice?ref=1#top'), 'example-com-alice');
  assert.equal(withRoot('https://www.example.com/alice'), 'example-com-alice');
});

test('percent-encoded path segments decode before slugification', () => {
  const ids = idsBySiteUrl([
    blogEntry('Root', 'https://example.com/'),
    blogEntry('Encoded', 'https://example.com/%61lice'),
  ]);
  assert.equal(ids.get('https://example.com/%61lice'), 'example-com-alice');
});

const makePost = (siteUrl: string, link: string, title: string): FeedSnapshot => ({
  site: title,
  siteUrl,
  feedUrl: `${siteUrl.replace(/\/?$/, '/')}feed.xml`,
  title,
  link,
  date: '2026-12-01T00:00:00.000Z',
  desc: '',
  image: null,
  items: [{ title, link, date: '2026-12-01T00:00:00.000Z', desc: '', image: null }],
});

test('posts stay under their own same-host blog', () => {
  const data: SnapshotInput = {
    blogs: [
      blogEntry('Alice', 'https://example.com/alice'),
      blogEntry('Bob', 'https://example.com/bob'),
    ],
    posts: [
      makePost('https://example.com/alice', 'https://example.com/alice/1', 'Alice post'),
      makePost('https://example.com/bob', 'https://example.com/bob/1', 'Bob post'),
    ],
  };

  const itemsByBlog = blogItemsFromData(data);
  assert.deepEqual(
    itemsByBlog.get('example-com-alice')?.map((item) => item.title),
    ['Alice post'],
  );
  assert.deepEqual(
    itemsByBlog.get('example-com-bob')?.map((item) => item.title),
    ['Bob post'],
  );
});

test('the blog index resolves same-host posts by site identity', () => {
  const blogs = getBlogEntries({
    blogs: [
      blogEntry('Alice', 'https://example.com/alice'),
      blogEntry('Bob', 'https://example.com/bob'),
    ],
  });
  const index = createBlogIndex(blogs);

  assert.equal(
    index.idForPost(makePost('https://example.com/alice', 'https://example.com/alice/1', 'A')),
    'example-com-alice',
  );
  // Trailing slash and scheme variants of the same site resolve to the same blog.
  assert.equal(
    index.idForPost(makePost('http://example.com/alice/', 'https://example.com/alice/2', 'A2')),
    'example-com-alice',
  );
  assert.equal(
    index.idForPost(makePost('https://example.com/bob', 'https://example.com/bob/1', 'B')),
    'example-com-bob',
  );
});
