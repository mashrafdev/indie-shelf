import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBlogIndex, getBlogEntries } from '../../src/lib/blogs.js';
import { preparePosts } from '../../src/lib/posts.js';

const blogSource = {
  blogs: [
    {
      title: 'Example',
      siteUrl: 'https://example.com/',
      feedUrl: 'https://example.com/feed.xml',
    },
  ],
};

const blogIndex = () => createBlogIndex(getBlogEntries(blogSource));
const blog = () => getBlogEntries(blogSource)[0];

const makePost = (overrides = {}) => ({
  site: 'Example',
  siteUrl: 'https://example.com/',
  feedUrl: 'https://example.com/feed.xml',
  title: 'Hello world',
  link: 'https://example.com/hello',
  date: '2026-12-01T00:00:00.000Z',
  desc: 'A short summary.',
  image: 'https://example.com/hello.png',
  items: [{ title: 'Hello world', link: 'https://example.com/hello' }],
  ...overrides,
});

test('preparePosts output has no items property', () => {
  const [row] = preparePosts([makePost()], blogIndex(), 0);

  assert.equal(Object.hasOwn(row, 'items'), false);
});

test('preparePosts keeps the fields the latest row renders', () => {
  const [row] = preparePosts([makePost()], blogIndex(), 0);

  assert.equal(row.title, 'Hello world');
  assert.equal(row.postUrl, 'https://example.com/hello');
  assert.equal(row.dateLabel, 'Dec 1, 2026');
  assert.equal(row.sourceName, 'Example');
  assert.equal(row.imageUrl, 'https://example.com/hello.png');
  assert.equal(row.blogId, 'example-com');
});

test('prepareBlogItems maps a feed entry to the row model', async () => {
  const { prepareBlogItems } = await import('../../src/lib/posts.js');
  assert.equal(
    typeof prepareBlogItems,
    'function',
    'prepareBlogItems export is missing'
  );

  const [row] = prepareBlogItems(
    [
      {
        title: 'Hello world',
        link: 'https://example.com/hello',
        date: '2026-12-01T00:00:00.000Z',
        desc: 'A short summary.',
        image: '/images/hello.png',
      },
    ],
    blog()
  );

  assert.equal(row.blogId, 'example-com');
  assert.equal(row.title, 'Hello world');
  assert.equal(row.postUrl, 'https://example.com/hello');
  assert.equal(row.date, '2026-12-01T00:00:00.000Z');
  assert.equal(row.dateLabel, 'Dec 1, 2026');
  assert.equal(row.desc, 'A short summary.');
  assert.equal(row.imageUrl, 'https://example.com/images/hello.png');
});

test('prepareBlogItems drops entries whose link is not a safe http(s) URL', async () => {
  const { prepareBlogItems } = await import('../../src/lib/posts.js');
  assert.equal(
    typeof prepareBlogItems,
    'function',
    'prepareBlogItems export is missing'
  );

  const rows = prepareBlogItems(
    [
      { title: 'Bad link', link: 'javascript:alert(1)' },
      { title: 'Good link', link: 'https://example.com/good' },
    ],
    blog()
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Good link');
  assert.equal(rows[0].postUrl, 'https://example.com/good');
});

test('prepareBlogItems marks the first image inside the first six items as LCP', async () => {
  const { prepareBlogItems } = await import('../../src/lib/posts.js');
  assert.equal(
    typeof prepareBlogItems,
    'function',
    'prepareBlogItems export is missing'
  );

  const items = Array.from({ length: 7 }, (_, index) => ({
    title: `Item ${index}`,
    link: `https://example.com/item-${index}`,
    image: index >= 5 ? `https://example.com/item-${index}.png` : '',
  }));

  const rows = prepareBlogItems(items, blog());

  assert.equal(rows[0].isLcp, false);
  assert.equal(rows[5].isLcp, true);
  assert.equal(rows[6].isLcp, false);
});

test('highlightParts splits case-insensitively and returns one text part when there is no match', async () => {
  const { highlightParts } = await import('../../src/lib/highlight.js');

  assert.deepEqual(highlightParts('Hello WORLD', 'world'), [
    { text: 'Hello ', match: false },
    { text: 'WORLD', match: true },
  ]);
  assert.deepEqual(highlightParts('Hello world', 'needle'), [
    { text: 'Hello world', match: false },
  ]);
});

test('blogItemsFromData returns one item list per blog and merges duplicate feeds', async () => {
  const { blogItemsFromData } = await import('../../src/lib/blogs.js');
  assert.equal(
    typeof blogItemsFromData,
    'function',
    'blogItemsFromData export is missing'
  );

  const entry = (title, link) => ({
    title,
    link,
    date: '2026-12-01T00:00:00.000Z',
  });
  const first = entry('First', 'https://example.com/first');
  const shared = entry('Shared', 'https://example.com/shared');
  const second = entry('Second', 'https://example.com/second');

  const itemsByBlog = blogItemsFromData({
    blogs: [
      {
        title: 'Example',
        siteUrl: 'https://example.com/',
        feedUrl: 'https://example.com/rss.xml',
      },
    ],
    posts: [
      {
        siteUrl: 'https://example.com/',
        feedUrl: 'https://example.com/rss.xml',
        items: [first, shared],
      },
      {
        siteUrl: 'https://example.com/',
        feedUrl: 'https://example.com/atom.xml',
        items: [shared, second],
      },
    ],
  });

  assert.equal(itemsByBlog.size, 1);
  const items = itemsByBlog.get('example-com');
  assert.equal(items.length, 3);
  assert.deepEqual(
    items.map((item) => item.link).sort(),
    [
      'https://example.com/first',
      'https://example.com/second',
      'https://example.com/shared',
    ]
  );
});

test('prepareBlogItems returns an empty array for a blog with no items', async () => {
  const { prepareBlogItems } = await import('../../src/lib/posts.js');
  assert.equal(
    typeof prepareBlogItems,
    'function',
    'prepareBlogItems export is missing'
  );

  assert.deepEqual(prepareBlogItems([], blog()), []);
});
