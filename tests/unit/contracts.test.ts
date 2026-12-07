import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readArticleItems, readSnapshot } from '../../src/lib/boundaries.ts';

const accountsFixture: {
  generatedAt: string;
  defaultId: string;
  accounts: Array<{ id: string; blogs: unknown; posts: unknown }>;
} = JSON.parse(readFileSync(new URL('../../src/data/accounts.json', import.meta.url), 'utf8'));

const defaultAccount =
  accountsFixture.accounts.find((account) => account.id === accountsFixture.defaultId) ??
  accountsFixture.accounts[0];
if (!defaultAccount) throw new Error('Generated accounts fixture is empty');

const snapshot: unknown = {
  generatedAt: accountsFixture.generatedAt,
  blogs: defaultAccount.blogs,
  posts: defaultAccount.posts,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function recordAt(value: unknown, path: string): Record<string, unknown> {
  assert.ok(isRecord(value), `${path} must be an object`);
  return value;
}

function arrayAt(value: unknown, path: string): unknown[] {
  assert.ok(Array.isArray(value), `${path} must be an array`);
  return value;
}

function stringAt(value: unknown, path: string): string {
  if (typeof value !== 'string') assert.fail(`${path} must be a string`);
  return value;
}

function nullableStringAt(value: unknown, path: string): string | null {
  if (value !== null && typeof value !== 'string') {
    assert.fail(`${path} must be a string or null`);
  }
  return value;
}

test('the default account snapshot satisfies the domain contract', () => {
  const root = recordAt(snapshot, 'snapshot');

  const generatedAt = stringAt(root.generatedAt, 'snapshot.generatedAt');
  assert.ok(!Number.isNaN(Date.parse(generatedAt)), 'snapshot.generatedAt must be a valid date');

  const blogs = arrayAt(root.blogs, 'snapshot.blogs');
  assert.ok(blogs.length > 0, 'snapshot.blogs must not be empty');
  for (const [index, value] of blogs.entries()) {
    const blog = recordAt(value, `snapshot.blogs[${index}]`);
    for (const field of ['title', 'siteUrl', 'feedUrl', 'icon'] as const) {
      stringAt(blog[field], `snapshot.blogs[${index}].${field}`);
    }
  }

  const posts = arrayAt(root.posts, 'snapshot.posts');
  assert.ok(posts.length > 0, 'snapshot.posts must not be empty');
  for (const [index, value] of posts.entries()) {
    const post = recordAt(value, `snapshot.posts[${index}]`);
    for (const field of ['site', 'siteUrl', 'feedUrl', 'title', 'link', 'desc'] as const) {
      stringAt(post[field], `snapshot.posts[${index}].${field}`);
    }
    nullableStringAt(post.date, `snapshot.posts[${index}].date`);
    nullableStringAt(post.image, `snapshot.posts[${index}].image`);

    const items = arrayAt(post.items, `snapshot.posts[${index}].items`);
    assert.ok(items.length > 0, `snapshot.posts[${index}].items must not be empty`);
    for (const [itemIndex, itemValue] of items.entries()) {
      const item = recordAt(itemValue, `snapshot.posts[${index}].items[${itemIndex}]`);
      for (const field of ['title', 'link', 'desc'] as const) {
        stringAt(item[field], `snapshot.posts[${index}].items[${itemIndex}].${field}`);
      }
      nullableStringAt(item.date, `snapshot.posts[${index}].items[${itemIndex}].date`);
      nullableStringAt(item.image, `snapshot.posts[${index}].items[${itemIndex}].image`);
    }
  }
});

test('snapshot guard leaves valid data unchanged and falls back for invalid data', () => {
  assert.deepEqual(readSnapshot(snapshot), snapshot);
  assert.deepEqual(readSnapshot(null), { generatedAt: '', blogs: [], posts: [] });
  assert.deepEqual(readSnapshot({ blogs: [null, 'x'], posts: ['y'] }), {
    generatedAt: '',
    blogs: [],
    posts: [],
  });
});

test('production headers pin HTTPS with HSTS', () => {
  const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
  assert.match(headers, /Strict-Transport-Security:\s*max-age=31536000/);
});

test('production headers deny framing and limit referrers and permissions', () => {
  const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
  assert.match(headers, /X-Content-Type-Options:\s*nosniff/);
  assert.match(headers, /X-Frame-Options:\s*DENY/);
  assert.match(headers, /Referrer-Policy:\s*strict-origin-when-cross-origin/);
  assert.match(headers, /Permissions-Policy:[^\n]*camera=\(\)/);
  assert.match(headers, /Permissions-Policy:[^\n]*microphone=\(\)/);
  assert.match(headers, /Permissions-Policy:[^\n]*geolocation=\(\)/);
  assert.match(headers, /Permissions-Policy:[^\n]*payment=\(\)/);
  assert.match(headers, /Permissions-Policy:[^\n]*usb=\(\)/);
  // The CSP is generated at build time with inline hashes; the static file
  // must not carry a second policy that Cloudflare would join with it.
  assert.ok(!/^\s+Content-Security-Policy:/m.test(headers));
});

test('article guard keeps only string bodies', () => {
  const items = readArticleItems({
    items: {
      'https://example.com/a': '<p>Stored body</p>',
      'https://example.com/b': 42,
      'https://example.com/c': null,
    },
  });

  assert.deepEqual([...items.entries()], [['https://example.com/a', '<p>Stored body</p>']]);
  assert.equal(readArticleItems(null).size, 0);
  assert.equal(readArticleItems({ items: 'not-an-object' }).size, 0);
});
