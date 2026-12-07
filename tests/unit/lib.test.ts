import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBlogIndex, getBlogEntries } from '../../src/lib/blogs.ts';
import { preparePosts } from '../../src/lib/posts.ts';
import type { Blog, FeedItem, FeedSnapshot, SnapshotInput } from '../../src/lib/types.ts';

const blogSource: SnapshotInput = {
  blogs: [
    {
      title: 'Example',
      siteUrl: 'https://example.com/',
      feedUrl: 'https://example.com/feed.xml',
      icon: '',
    },
  ],
};

const blogIndex = () => createBlogIndex(getBlogEntries(blogSource));
const blog = (): Blog => getBlogEntries(blogSource)[0];

const makePost = (overrides: Partial<FeedSnapshot> = {}): FeedSnapshot => ({
  site: 'Example',
  siteUrl: 'https://example.com/',
  feedUrl: 'https://example.com/feed.xml',
  title: 'Hello world',
  link: 'https://example.com/hello',
  date: '2026-12-01T00:00:00.000Z',
  desc: 'A short summary.',
  image: 'https://example.com/hello.png',
  items: [
    {
      title: 'Hello world',
      link: 'https://example.com/hello',
      date: '2026-12-01T00:00:00.000Z',
      desc: 'A short summary.',
      image: null,
    },
  ],
  ...overrides,
});

const makeFeedPost = (feedUrl: string, items: FeedItem[]): FeedSnapshot => ({
  site: 'Example',
  siteUrl: 'https://example.com/',
  feedUrl,
  title: items[0]?.title ?? '',
  link: items[0]?.link ?? '',
  date: null,
  desc: '',
  image: null,
  items,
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
  const { prepareBlogItems } = await import('../../src/lib/posts.ts');
  assert.equal(typeof prepareBlogItems, 'function', 'prepareBlogItems export is missing');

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
    blog(),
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
  const { prepareBlogItems } = await import('../../src/lib/posts.ts');
  assert.equal(typeof prepareBlogItems, 'function', 'prepareBlogItems export is missing');

  const rows = prepareBlogItems(
    [
      { title: 'Bad link', link: 'javascript:alert(1)', date: null, desc: '', image: null },
      {
        title: 'Good link',
        link: 'https://example.com/good',
        date: null,
        desc: '',
        image: null,
      },
    ],
    blog(),
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Good link');
  assert.equal(rows[0].postUrl, 'https://example.com/good');
});

test('prepareBlogItems marks the first image inside the first six items as LCP', async () => {
  const { prepareBlogItems } = await import('../../src/lib/posts.ts');
  assert.equal(typeof prepareBlogItems, 'function', 'prepareBlogItems export is missing');

  const items: FeedItem[] = Array.from({ length: 7 }, (_, index) => ({
    title: `Item ${index}`,
    link: `https://example.com/item-${index}`,
    date: null,
    desc: '',
    image: index >= 5 ? `https://example.com/item-${index}.png` : null,
  }));

  const rows = prepareBlogItems(items, blog());

  assert.equal(rows[0].isLcp, false);
  assert.equal(rows[5].isLcp, true);
  assert.equal(rows[6].isLcp, false);
});

test('highlightParts splits case-insensitively and returns one text part when there is no match', async () => {
  const { highlightParts } = await import('../../src/lib/highlight.ts');

  assert.deepEqual(highlightParts('Hello WORLD', 'world'), [
    { text: 'Hello ', match: false },
    { text: 'WORLD', match: true },
  ]);
  assert.deepEqual(highlightParts('Hello world', 'needle'), [
    { text: 'Hello world', match: false },
  ]);
});

test('blogItemsFromData returns one item list per blog and merges duplicate feeds', async () => {
  const { blogItemsFromData } = await import('../../src/lib/blogs.ts');
  assert.equal(typeof blogItemsFromData, 'function', 'blogItemsFromData export is missing');

  const entry = (title: string, link: string): FeedItem => ({
    title,
    link,
    date: '2026-12-01T00:00:00.000Z',
    desc: '',
    image: null,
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
        icon: '',
      },
    ],
    posts: [
      makeFeedPost('https://example.com/rss.xml', [first, shared]),
      makeFeedPost('https://example.com/atom.xml', [shared, second]),
    ],
  });

  assert.equal(itemsByBlog.size, 1);
  const items = itemsByBlog.get('example-com');
  assert.ok(items, 'expected one item list for example-com');
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((item) => item.link).sort(), [
    'https://example.com/first',
    'https://example.com/second',
    'https://example.com/shared',
  ]);
});

test('blogItemsFromData keeps posts whose URLs differ only by fragment', async () => {
  const { blogItemsFromData } = await import('../../src/lib/blogs.ts');
  const entry = (title: string, link: string): FeedItem => ({
    title,
    link,
    date: '2026-12-01T00:00:00.000Z',
    desc: '',
    image: null,
  });

  const itemsByBlog = blogItemsFromData({
    blogs: [
      {
        title: 'Example',
        siteUrl: 'https://example.com/',
        feedUrl: 'https://example.com/rss.xml',
        icon: '',
      },
    ],
    posts: [
      makeFeedPost('https://example.com/rss.xml', [
        entry('One', 'https://example.com/notes#one'),
        entry('Two', 'https://example.com/notes#two'),
        entry('One duplicate', 'https://example.com/notes#one'),
      ]),
    ],
  });

  assert.deepEqual(
    itemsByBlog.get('example-com')?.map((item) => item.title),
    ['One', 'Two'],
  );
});

test('future-dated posts do not outrank past-dated posts in ordering', async () => {
  const { comparePostDates } = await import('../../src/lib/dates.ts');
  const now = new Date('2026-12-07T12:00:00.000Z');
  const future = { date: '2027-05-29T00:00:00.000Z' };
  const today = { date: '2026-12-07T08:00:00.000Z' };
  const yesterday = { date: '2026-12-06T08:00:00.000Z' };

  assert.ok(comparePostDates(today, future, now) < 0);
  assert.ok(comparePostDates(future, today, now) > 0);
  assert.ok(comparePostDates(today, yesterday, now) < 0);

  const entries = getBlogEntries({
    blogs: [
      {
        title: 'Future Blog',
        siteUrl: 'https://future.example/',
        feedUrl: 'https://future.example/feed.xml',
        icon: '',
      },
      {
        title: 'Today Blog',
        siteUrl: 'https://today.example/',
        feedUrl: 'https://today.example/feed.xml',
        icon: '',
      },
    ],
    posts: [
      {
        site: 'Future Blog',
        siteUrl: 'https://future.example/',
        feedUrl: 'https://future.example/feed.xml',
        title: 'Future post',
        link: 'https://future.example/post',
        date: new Date(Date.now() + 86_400_000).toISOString(),
        desc: '',
        image: null,
        items: [],
      },
      {
        site: 'Today Blog',
        siteUrl: 'https://today.example/',
        feedUrl: 'https://today.example/feed.xml',
        title: 'Today post',
        link: 'https://today.example/post',
        date: new Date(Date.now() - 3_600_000).toISOString(),
        desc: '',
        image: null,
        items: [],
      },
    ],
  });

  assert.equal(entries[0]?.title, 'Today Blog');
  assert.equal(entries[1]?.title, 'Future Blog');
});

test('toSearchKey folds Arabic diacritics and letter variants', async () => {
  const { toSearchKey } = await import('../../src/lib/search.ts');

  const pairs: Array<[string, string]> = [
    ['احمد', 'أحمد'],
    ['إبراهيم', 'ابراهيم'],
    ['آمنة', 'امنه'],
    ['جسد الكلمة', 'جَسَدُ الْكَلِمَةِ'],
    ['المدرسة', 'المدرسه'],
    ['موسى', 'موسي'],
    ['كتــاب', 'كتاب'],
    ['رؤوف', 'رووف'],
    ['سئل', 'سيل'],
    ['Café', 'cafe'],
  ];

  for (const [query, text] of pairs) {
    assert.equal(toSearchKey(query), toSearchKey(text), `${query} should match ${text}`);
  }
});

test('prepareBlogItems returns an empty array for a blog with no items', async () => {
  const { prepareBlogItems } = await import('../../src/lib/posts.ts');
  assert.equal(typeof prepareBlogItems, 'function', 'prepareBlogItems export is missing');

  assert.deepEqual(prepareBlogItems([], blog()), []);
});
