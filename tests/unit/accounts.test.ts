import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountBlogPath,
  accountDirectoryFragmentPath,
  accountDirectoryPath,
  accountPath,
  accountSummaries,
  articlePath,
  defaultAccount,
  getAccount,
  isAccountId,
  parseAccountConfig,
} from '../../src/lib/accounts.ts';
import { readAccounts, requireValidAccounts } from '../../src/lib/boundaries.ts';

const accountEnv = (accounts: unknown): Record<string, string> => ({
  MINIFLUX_ACCOUNTS: JSON.stringify(accounts),
  MINIFLUX_TOKEN: 'legacy-token-must-not-win',
});

test('parses and validates account configuration', () => {
  const env = accountEnv([
    { id: 'personal', name: 'Personal', token: 'token-personal' },
    { id: 'work', name: '  Work  ', token: '  token-work  ' },
    { id: 'notes', token: 'token-notes' },
  ]);

  assert.deepEqual(parseAccountConfig(env), [
    { id: 'personal', name: 'Personal', token: 'token-personal' },
    { id: 'work', name: 'Work', token: 'token-work' },
    { id: 'notes', name: 'notes', token: 'token-notes' },
  ]);
});

test('falls back to one default account', () => {
  assert.deepEqual(parseAccountConfig({ MINIFLUX_TOKEN: 'legacy-token' }), [
    { id: 'default', name: 'Indie Shelf', token: 'legacy-token' },
  ]);

  assert.deepEqual(
    parseAccountConfig({
      MINIFLUX_TOKEN: 'legacy-token',
      MINIFLUX_ACCOUNT_NAME: '  Personal  ',
    }),
    [{ id: 'default', name: 'Personal', token: 'legacy-token' }],
  );

  assert.deepEqual(parseAccountConfig({ MINIFLUX_ACCOUNTS: '', MINIFLUX_TOKEN: 'legacy-token' }), [
    { id: 'default', name: 'Indie Shelf', token: 'legacy-token' },
  ]);

  assert.throws(() => parseAccountConfig({}), /MINIFLUX_ACCOUNTS|MINIFLUX_TOKEN/);
});

test('rejects invalid account configuration', () => {
  const token = 'top-secret-token';

  const cases: Array<[string, Record<string, string>]> = [
    ['not json', { MINIFLUX_ACCOUNTS: `{${token}` }],
    ['not an array', accountEnv({ id: 'work', name: 'Work', token })],
    ['empty array', accountEnv([])],
    ['missing token', accountEnv([{ id: 'work', name: 'Work' }])],
    ['blank token', accountEnv([{ id: 'work', name: 'Work', token: '   ' }])],
    ['non-string token', accountEnv([{ id: 'work', name: 'Work', token: 42 }])],
    ['token with whitespace', accountEnv([{ id: 'work', name: 'Work', token: `${token} next` }])],
    [
      'token with control character',
      accountEnv([{ id: 'work', name: 'Work', token: `${token}\nnext` }]),
    ],
    ['invalid id', accountEnv([{ id: 'Work', name: 'Work', token }])],
    ['long id', accountEnv([{ id: 'a'.repeat(33), name: 'Long', token }])],
    [
      'duplicate id',
      accountEnv([
        { id: 'work', name: 'Work', token },
        { id: 'work', name: 'Work again', token },
      ]),
    ],
  ];

  for (const [label, env] of cases) {
    assert.throws(
      () => parseAccountConfig(env),
      (error: unknown) => {
        assert.ok(error instanceof Error, `${label}: expected an Error`);
        assert.ok(error.message.length > 0, `${label}: expected a message`);
        assert.ok(!error.message.includes(token), `${label}: error must not include a token`);
        return true;
      },
      label,
    );
  }
});

test('builds account and article paths', () => {
  assert.equal(accountPath('work'), '/a/work/');
  assert.equal(accountPath('work', '/'), '/a/work/');
  assert.equal(accountPath('work', '/blog/example/'), '/a/work/blog/example/');
  assert.equal(accountPath('work', 'blog/example'), '/a/work/blog/example/');

  assert.equal(accountBlogPath('work', 'example-com'), '/a/work/blog/example-com/');
  assert.equal(
    articlePath('work', 'example-com', 'a'.repeat(32)),
    `/articles/work/example-com/${'a'.repeat(32)}.json`,
  );
  assert.equal(accountDirectoryPath('work'), '/a/work/blogs/');
  assert.equal(accountDirectoryFragmentPath('work'), '/a/work/directory/');

  assert.throws(() => accountPath('Work'), /account id/i);
  assert.throws(() => accountBlogPath('work', ''), /blog id/i);
  assert.throws(() => articlePath('work', '', 'a'.repeat(32)), /blog id/i);
  assert.throws(() => accountBlogPath('Work', 'example-com'), /account id/i);
  assert.throws(() => articlePath('Work', 'example-com', 'a'.repeat(32)), /account id/i);
  assert.throws(() => articlePath('work', 'example-com', 'not-a-hash'), /article hash/i);
});

test('validates account ids', () => {
  for (const value of ['personal', 'work', 'a', 'a1', 'my-blog-2', 'a'.repeat(32)]) {
    assert.equal(isAccountId(value), true, value);
  }

  for (const value of [
    'Personal',
    'my_blog',
    '-blog',
    'blog-',
    'blog--x',
    '',
    'a'.repeat(33),
    'blog/example',
    null,
    undefined,
    123,
  ]) {
    assert.equal(isAccountId(value), false, String(value));
  }
});

test('finds accounts, picks the default, and summarizes in order', () => {
  const snapshot = {
    defaultId: 'work',
    accounts: [
      { id: 'personal', name: 'Personal', tool: 'extra' },
      { id: 'work', name: 'Work' },
    ],
  };

  assert.equal(getAccount(snapshot, 'work')?.name, 'Work');
  assert.equal(getAccount(snapshot, 'missing'), null);
  assert.equal(defaultAccount(snapshot)?.id, 'work');
  assert.deepEqual(accountSummaries(snapshot), [
    { id: 'personal', name: 'Personal' },
    { id: 'work', name: 'Work' },
  ]);

  assert.equal(
    defaultAccount({ defaultId: 'missing', accounts: snapshot.accounts })?.id,
    'personal',
  );
  assert.equal(defaultAccount({ accounts: [] }), null);
  assert.deepEqual(accountSummaries({ accounts: [] }), []);
});

test('narrows the combined accounts snapshot', () => {
  const blog = {
    title: 'Example',
    siteUrl: 'https://example.com/',
    feedUrl: 'https://example.com/feed.xml',
    icon: '/icons/feed-1.png',
  };
  const post = {
    site: 'Example',
    siteUrl: 'https://example.com/',
    feedUrl: 'https://example.com/feed.xml',
    title: 'Hello',
    link: 'https://example.com/hello',
    date: '2026-12-01T00:00:00.000Z',
    desc: 'Summary',
    image: null,
    items: [
      {
        title: 'Hello',
        link: 'https://example.com/hello',
        date: '2026-12-01T00:00:00.000Z',
        desc: 'Summary',
        image: null,
      },
    ],
  };

  const raw = {
    generatedAt: '2026-12-05T00:00:00.000Z',
    defaultId: 'work',
    accounts: [
      { id: 'personal', name: 'Personal', blogs: [blog], posts: [post], extra: 1 },
      { id: 'work', name: 'Work', blogs: [], posts: [] },
    ],
  };

  assert.deepEqual(readAccounts(raw), {
    generatedAt: '2026-12-05T00:00:00.000Z',
    defaultId: 'work',
    accounts: [
      { id: 'personal', name: 'Personal', blogs: [blog], posts: [post] },
      { id: 'work', name: 'Work', blogs: [], posts: [] },
    ],
  });

  const narrowed = readAccounts({
    defaultId: 'missing',
    accounts: [
      null,
      'nope',
      { id: 'Bad Id', name: 'Bad', blogs: [], posts: [] },
      { id: 'personal', name: undefined, blogs: 'x', posts: 'y' },
      { id: 'personal', name: 'Duplicate', blogs: [], posts: [] },
      { id: 'work', name: 'Work', blogs: [null, { title: 7 }], posts: [null, { link: 9 }] },
    ],
  });

  assert.equal(narrowed.generatedAt, '');
  assert.equal(narrowed.defaultId, 'personal');
  assert.deepEqual(
    narrowed.accounts.map((account) => account.id),
    ['personal', 'work'],
  );
  assert.equal(narrowed.accounts[0]!.name, 'personal');
  assert.deepEqual(narrowed.accounts[0]!.blogs, []);
  assert.deepEqual(narrowed.accounts[0]!.posts, []);
  assert.deepEqual(narrowed.accounts[1]!.blogs, [
    { title: '', siteUrl: '', feedUrl: '', icon: '' },
  ]);
  assert.equal(narrowed.accounts[1]!.posts[0]!.link, '');
  assert.deepEqual(narrowed.accounts[1]!.posts[0]!.items, []);

  assert.deepEqual(readAccounts(null), {
    generatedAt: '',
    defaultId: '',
    accounts: [],
  });
  assert.deepEqual(readAccounts({ accounts: 'x' }), {
    generatedAt: '',
    defaultId: '',
    accounts: [],
  });
});

test('requireValidAccounts fails loudly when no account survives validation', () => {
  assert.throws(() => requireValidAccounts([]), /no valid accounts/i);
  assert.throws(() => requireValidAccounts({}), /no valid accounts/i);
  assert.throws(
    () => requireValidAccounts({ defaultId: 'personal', accounts: [] }),
    /no valid accounts/i,
  );

  const missingDefault = requireValidAccounts({
    accounts: [{ id: 'work', name: 'Work', blogs: [], posts: [] }],
  });
  assert.equal(missingDefault.defaultId, 'work');

  const ghostDefault = requireValidAccounts({
    defaultId: 'ghost',
    accounts: [{ id: 'work', name: 'Work', blogs: [], posts: [] }],
  });
  assert.equal(ghostDefault.defaultId, 'work');

  const invalidDefault = requireValidAccounts({
    defaultId: 'personal',
    accounts: [
      { id: 'Personal', name: 'Personal', blogs: [], posts: [] },
      { id: 'work', name: 'Work', blogs: [], posts: [] },
    ],
  });
  assert.equal(invalidDefault.defaultId, 'work');
});

test('snapshot guard neutralizes unsafe URL schemes but keeps valid URLs and local icons', () => {
  const snapshot = readAccounts({
    defaultId: 'personal',
    accounts: [
      {
        id: 'personal',
        name: 'Personal',
        blogs: [
          {
            title: 'Bad',
            siteUrl: 'javascript:alert(1)',
            feedUrl: 'javascript:alert(2)',
            icon: 'javascript:alert(3)',
          },
          {
            title: 'Good',
            siteUrl: 'https://example.com/',
            feedUrl: 'https://example.com/feed.xml',
            icon: '/icons/feed-1.png',
          },
        ],
        posts: [
          {
            site: 'Bad',
            siteUrl: 'javascript:alert(1)',
            feedUrl: 'data:text/html;base64,x',
            title: 'Post',
            link: 'javascript:alert(4)',
            date: null,
            desc: '',
            image: 'javascript:alert(5)',
            items: [
              {
                title: 'Item',
                link: 'vbscript:msgbox(1)',
                date: null,
                desc: '',
                image: 'https://example.com/image.png',
              },
            ],
          },
        ],
      },
    ],
  });

  assert.deepEqual(snapshot.accounts[0]?.blogs[0], {
    title: 'Bad',
    siteUrl: '',
    feedUrl: '',
    icon: '',
  });
  assert.deepEqual(snapshot.accounts[0]?.blogs[1], {
    title: 'Good',
    siteUrl: 'https://example.com/',
    feedUrl: 'https://example.com/feed.xml',
    icon: '/icons/feed-1.png',
  });
  assert.equal(snapshot.accounts[0]?.posts[0]?.siteUrl, '');
  assert.equal(snapshot.accounts[0]?.posts[0]?.feedUrl, '');
  assert.equal(snapshot.accounts[0]?.posts[0]?.link, '');
  assert.equal(snapshot.accounts[0]?.posts[0]?.image, null);
  assert.equal(snapshot.accounts[0]?.posts[0]?.items[0]?.link, '');
  assert.equal(snapshot.accounts[0]?.posts[0]?.items[0]?.image, 'https://example.com/image.png');
});

test('seeded demo snapshot has a valid default and content', () => {
  const accounts = readAccounts(
    JSON.parse(readFileSync(new URL('../../src/data/accounts.json', import.meta.url), 'utf8')),
  );

  assert.equal(accounts.defaultId, 'personal');
  assert.deepEqual(
    accounts.accounts.map((account) => account.id),
    ['personal', 'work'],
  );
  assert.ok(Date.parse(accounts.generatedAt));
  assert.ok(accounts.accounts.every((account) => account.blogs.length > 0));
  assert.ok(accounts.accounts.every((account) => account.posts.length > 0));
});

test('snapshot text loader names the remedy for corrupt or empty snapshots (#14)', async () => {
  const boundaries = (await import('../../src/lib/boundaries.ts')) as Record<string, unknown>;
  assert.equal(
    typeof boundaries.loadAccountsSnapshotText,
    'function',
    'loadAccountsSnapshotText export is missing',
  );
  assert.equal(
    typeof boundaries.accountsSnapshotMissingError,
    'function',
    'accountsSnapshotMissingError export is missing',
  );
  const loadAccountsSnapshotText = boundaries.loadAccountsSnapshotText as (
    text: string,
  ) => ReturnType<typeof readAccounts>;
  const accountsSnapshotMissingError = boundaries.accountsSnapshotMissingError as () => Error;

  for (const corrupt of ['{not json', 'null', '{}', '{"accounts":[]}']) {
    assert.throws(
      () => loadAccountsSnapshotText(corrupt),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /src\/data\/accounts\.json/);
        assert.match(error.message, /pnpm run (fetch|seed)/);
        return true;
      },
      corrupt,
    );
  }

  const missing = accountsSnapshotMissingError();
  assert.match(missing.message, /src\/data\/accounts\.json/);
  assert.match(missing.message, /pnpm run fetch/);
  assert.match(missing.message, /pnpm run seed/);

  const valid = loadAccountsSnapshotText(
    JSON.stringify({
      generatedAt: '2026-12-05T00:00:00.000Z',
      defaultId: 'work',
      accounts: [{ id: 'work', name: 'Work', blogs: [], posts: [] }],
    }),
  );
  assert.equal(valid.defaultId, 'work');
});

test('account JSON errors hint at common syntax mistakes (#13)', () => {
  assert.throws(
    () => parseAccountConfig({ MINIFLUX_ACCOUNTS: '[{"id":"work","token":"tok",}]' }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /MINIFLUX_ACCOUNTS must be valid JSON/);
      assert.match(error.message, /trailing comma/i);
      assert.ok(!error.message.includes('tok'));
      return true;
    },
  );
});

test('account switch targets keep a shared blog, else fall back home (#18)', async () => {
  const { accountSwitchPath } = await import('../../src/lib/accounts.ts');
  const blogIdsByAccount = {
    personal: ['notes01-example', 'shared-example'],
    work: ['shared-example', 'work-notes-example'],
  };

  assert.equal(
    accountSwitchPath('work', 'shared-example', blogIdsByAccount),
    '/a/work/blog/shared-example/',
  );
  assert.equal(accountSwitchPath('work', 'notes01-example', blogIdsByAccount), '/a/work/');
  assert.equal(accountSwitchPath('work', null, blogIdsByAccount), '/a/work/');
  assert.equal(accountSwitchPath('work', 'shared-example', undefined), '/a/work/');
});
