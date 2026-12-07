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
  const [row] = preparePosts([makePost()], blogIndex());

  assert.equal(Object.hasOwn(row, 'items'), false);
});

test('preparePosts keeps the fields the latest row renders', () => {
  const [row] = preparePosts([makePost()], blogIndex());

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

test('blogSearchKey matches by title and host with the query folding', async () => {
  const { blogSearchKey, toSearchKey } = await import('../../src/lib/search.ts');

  // The client computes this key from the visible name and data-host;
  // it must preserve search-by-host and Arabic folding semantics (#66).
  assert.equal(
    blogSearchKey('Field Notes 01', 'notes01.example'),
    'field notes 01 notes01.example',
  );
  assert.ok(
    blogSearchKey('Field Notes 01', 'notes01.example').includes(toSearchKey('notes01.example')),
  );
  assert.equal(
    blogSearchKey('المدرسة', 'school.example'),
    blogSearchKey('المدرسه', 'school.example'),
  );
  assert.ok(blogSearchKey('Café Notes', 'cafe.example').includes(toSearchKey('cafe')));
  assert.equal(blogSearchKey('  Spaced   Title ', ''), 'spaced title');
});

test('prepareBlogItems returns an empty array for a blog with no items', async () => {
  const { prepareBlogItems } = await import('../../src/lib/posts.ts');
  assert.equal(typeof prepareBlogItems, 'function', 'prepareBlogItems export is missing');

  assert.deepEqual(prepareBlogItems([], blog()), []);
});

test('highlightParts highlights matches that exist only after normalization (#23)', async () => {
  const { highlightParts } = await import('../../src/lib/highlight.ts');
  const marked = (text: string, needle: string): string[] =>
    highlightParts(text, needle)
      .filter((part) => part.match)
      .map((part) => part.text);

  assert.deepEqual(marked('Café Über notes', 'cafe'), ['Café']);
  assert.deepEqual(marked('Café Über notes', 'uber'), ['Über']);
  assert.deepEqual(marked('Café Über notes', 'CAFÉ'), ['Café']);
  assert.deepEqual(marked('Field Notes', 'Field   Notes'), ['Field Notes']);
  assert.deepEqual(marked('أحمد يكتب', 'احمد'), ['أحمد']);
  assert.deepEqual(marked('جَسَدُ الْكَلِمَةِ', 'جسد'), ['جَسَدُ']);
  assert.deepEqual(marked('Hello world', 'needle'), []);
});

test('highlightParts highlights every token of a reordered query (#26)', async () => {
  const { highlightParts } = await import('../../src/lib/highlight.ts');
  const marked = (text: string, needle: string): string[] =>
    highlightParts(text, needle)
      .filter((part) => part.match)
      .map((part) => part.text);

  assert.deepEqual(marked('Field Notes 01', 'Notes Field'), ['Field', 'Notes']);
  // A literal phrase match keeps one contiguous mark.
  assert.deepEqual(marked('Field Notes 01', 'Field Notes'), ['Field Notes']);
});

test('matchesSearchKey requires every token, in any order (#26)', async () => {
  const { matchesSearchKey, toSearchKey } = await import('../../src/lib/search.ts');

  const key = toSearchKey('Field Notes 01 notes01.example');
  assert.equal(matchesSearchKey(key, toSearchKey('Field Notes')), true);
  assert.equal(matchesSearchKey(key, toSearchKey('Notes Field')), true);
  assert.equal(matchesSearchKey(key, toSearchKey('field')), true);
  assert.equal(matchesSearchKey(key, toSearchKey('Field Missing')), false);
  assert.equal(matchesSearchKey(key, ''), true);
});

test('comparePosts breaks equal timestamps by blog id, then URL (#24)', async () => {
  const { comparePosts } = await import('../../src/lib/dates.ts');
  const now = new Date('2026-12-07T12:00:00.000Z');
  const date = '2026-12-06T08:00:00.000Z';

  const gamma = { date, blogId: 'gamma-example', url: 'https://gamma.example/a' };
  const alphaB = { date, blogId: 'alpha-example', url: 'https://alpha.example/b' };
  const alphaA = { date, blogId: 'alpha-example', url: 'https://alpha.example/a' };
  const beta = { date, blogId: 'beta-example', url: 'https://beta.example/a' };

  const sorted = [gamma, alphaB, beta, alphaA].sort((a, b) => comparePosts(a, b, now));
  assert.deepEqual(
    sorted.map((post) => post.url),
    [alphaA.url, alphaB.url, beta.url, gamma.url],
  );

  // Future demotion (#20) still outranks the tie-break.
  const future = {
    date: '2027-05-29T00:00:00.000Z',
    blogId: 'alpha-example',
    url: 'https://alpha.example/f',
  };
  assert.ok(comparePosts(alphaA, future, now) < 0);
  assert.ok(comparePosts(future, alphaA, now) > 0);
});

test('blog item and home order are canonical under permuted input (#24)', async () => {
  const { buildPageModel } = await import('../../src/lib/page.ts');
  const { blogItemsFromData } = await import('../../src/lib/blogs.ts');
  const date = '2026-12-06T08:00:00.000Z';
  const item = (title: string, link: string): FeedItem => ({
    title,
    link,
    date,
    desc: '',
    image: null,
  });
  const feed = (host: string, items: FeedItem[]): FeedSnapshot => ({
    site: host,
    siteUrl: `https://${host}/`,
    feedUrl: `https://${host}/feed.xml`,
    title: items[0]?.title ?? '',
    link: items[0]?.link ?? '',
    date,
    desc: '',
    image: null,
    items,
  });
  const blogs = ['gamma.example', 'alpha.example', 'beta.example'].map((host) => ({
    title: host,
    siteUrl: `https://${host}/`,
    feedUrl: `https://${host}/feed.xml`,
    icon: '',
  }));
  const alphaItems = [
    item('Alpha B', 'https://alpha.example/b'),
    item('Alpha A', 'https://alpha.example/a'),
  ];
  const postsA = [
    feed('gamma.example', [item('Gamma', 'https://gamma.example/a')]),
    feed('alpha.example', alphaItems),
    feed('beta.example', [item('Beta', 'https://beta.example/a')]),
  ];
  const postsB = [
    feed('beta.example', [item('Beta', 'https://beta.example/a')]),
    feed('alpha.example', [...alphaItems].reverse()),
    feed('gamma.example', [item('Gamma', 'https://gamma.example/a')]),
  ];

  const itemsA = blogItemsFromData({ blogs, posts: postsA });
  const itemsB = blogItemsFromData({ blogs, posts: postsB });
  assert.deepEqual(
    itemsA.get('alpha-example')?.map((entry) => entry.link),
    ['https://alpha.example/a', 'https://alpha.example/b'],
  );
  assert.deepEqual(
    itemsB.get('alpha-example')?.map((entry) => entry.link),
    ['https://alpha.example/a', 'https://alpha.example/b'],
  );

  const account = { id: 'personal', name: 'Personal' };
  const homeA = buildPageModel({ blogs, posts: postsA }, 'en', account).posts.map((p) => p.blogId);
  const homeB = buildPageModel({ blogs, posts: postsB }, 'en', account).posts.map((p) => p.blogId);
  assert.deepEqual(homeA, ['alpha-example', 'beta-example', 'gamma-example']);
  assert.deepEqual(homeB, homeA);
});

test('home LCP promotion skips a first image rejected at render (#27)', async () => {
  const { buildPageModel } = await import('../../src/lib/page.ts');
  const post = (host: string, image: string | null, day: string): FeedSnapshot => ({
    site: host,
    siteUrl: `https://${host}/`,
    feedUrl: `https://${host}/feed.xml`,
    title: `${host} post`,
    link: `https://${host}/post`,
    date: `2026-12-${day}T08:00:00.000Z`,
    desc: '',
    image,
    items: [],
  });
  const blogs = ['first.example', 'second.example'].map((host) => ({
    title: host,
    siteUrl: `https://${host}/`,
    feedUrl: `https://${host}/feed.xml`,
    icon: '',
  }));

  const model = buildPageModel(
    {
      blogs,
      posts: [
        post('first.example', 'javascript:alert(1)', '06'),
        post('second.example', 'https://second.example/cover.png', '05'),
      ],
    },
    'en',
    { id: 'personal', name: 'Personal' },
  );

  assert.equal(model.posts[0]?.imageUrl, '');
  assert.equal(model.posts[0]?.isLcp, false);
  assert.equal(model.posts[1]?.isLcp, true);
});

test('preparePosts carries the blog host for latest search (#25)', () => {
  const [row] = preparePosts([makePost()], blogIndex());
  assert.equal(row.host, 'example.com');
});

// #36: home rows with unsafe post links are dropped, matching the blog page,
// instead of rendering dead href="#" title links.
test('preparePosts drops posts whose link is not a safe http(s) URL (#36)', () => {
  const rows = preparePosts(
    [
      makePost({ title: 'Bad link', link: 'javascript:alert(1)' }),
      makePost({ title: 'Data link', link: 'data:text/html,<p>x</p>' }),
      makePost({ title: 'Good link', link: 'https://example.com/good' }),
    ],
    blogIndex(),
  );

  assert.deepEqual(
    rows.map((row) => row.title),
    ['Good link'],
  );
  assert.equal(rows[0].postUrl, 'https://example.com/good');
});

test('preparePosts never emits a dead # href for post or site links (#36)', () => {
  const rows = preparePosts(
    [makePost({ siteUrl: 'javascript:alert(1)', link: 'https://example.com/good' })],
    blogIndex(),
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].postUrl, 'https://example.com/good');
  assert.equal(rows[0].siteHref, '');
});
