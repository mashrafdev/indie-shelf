import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  acquireFetchOutputLock,
  fetchAccountsSequentially,
  writeAccountOutputs,
  type AccountFetchResult,
} from '../../scripts/fetch-accounts.ts';
import type { AccountConfig } from '../../src/lib/accounts.ts';

const accounts: AccountConfig[] = [
  { id: 'personal', name: 'Personal', token: 'token-personal' },
  { id: 'work', name: 'Work', token: 'token-work' },
];

function fakeResult(id: string, name: string, blogIds: string[]): AccountFetchResult {
  const blogs = blogIds.map((blogId) => ({
    title: `${name} ${blogId}`,
    siteUrl: `https://${blogId}.example/`,
    feedUrl: `https://${blogId}.example/feed.xml`,
    icon: '',
  }));

  const posts = blogIds.map((blogId) => ({
    site: `${name} ${blogId}`,
    siteUrl: `https://${blogId}.example/`,
    feedUrl: `https://${blogId}.example/feed.xml`,
    title: `Post in ${blogId}`,
    link: `https://${blogId}.example/post`,
    date: '2026-12-01T00:00:00.000Z',
    desc: 'Summary',
    image: null,
    items: [],
  }));

  const articles = blogIds.map((blogId) => ({
    blogId,
    items: { [`https://${blogId}.example/post`]: `<p>${blogId}</p>` },
  }));

  return { id, name, blogs, posts, articles };
}

test('fetches accounts sequentially in configuration order', async () => {
  let active = 0;
  let maxActive = 0;
  const calls: string[] = [];

  const results = await fetchAccountsSequentially(accounts, async (account) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    calls.push(`${account.id}:${account.token}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return fakeResult(account.id, account.name, ['blog']);
  });

  assert.deepEqual(calls, ['personal:token-personal', 'work:token-work']);
  assert.equal(maxActive, 1);
  assert.deepEqual(
    results.map((result) => result.id),
    ['personal', 'work'],
  );
});

test('fails the run when the default account fails', async () => {
  const calls: string[] = [];

  await assert.rejects(
    () =>
      fetchAccountsSequentially(accounts, async (account) => {
        calls.push(account.id);
        if (account.id === 'personal') throw new Error('offline');
        return fakeResult(account.id, account.name, ['blog']);
      }),
    /Default account personal failed: offline/,
  );

  assert.deepEqual(calls, ['personal']);
});

test('default failure does not expose a token through the message or cause', async () => {
  let caught: unknown;
  try {
    await fetchAccountsSequentially(accounts, async () => {
      throw new Error('bad token token-personal', {
        cause: new Error('cause token-personal'),
      });
    });
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof Error);
  assert.ok(!caught.message.includes('token-personal'));
  assert.ok(!String(caught.cause ?? '').includes('token-personal'));
});

test('logs and omits a failed secondary account', async () => {
  const logs: string[] = [];

  const results = await fetchAccountsSequentially(
    accounts,
    async (account) => {
      if (account.id === 'work') throw new Error('secondary offline');
      return fakeResult(account.id, account.name, ['blog']);
    },
    (message) => logs.push(message),
  );

  assert.deepEqual(
    results.map((result) => result.id),
    ['personal'],
  );
  assert.deepEqual(logs, ['ACCOUNT FAIL: work | secondary offline']);
});

test('rejects an empty account result', async () => {
  await assert.rejects(
    () =>
      fetchAccountsSequentially([accounts[1]!], async (account) =>
        fakeResult(account.id, account.name, []),
      ),
    /Default account work failed: no entries found/,
  );
});

test('writes namespaced articles and the accounts snapshot', () => {
  const root = mkdtempSync(join(tmpdir(), 'indie-shelf-accounts-'));
  const dataDir = join(root, 'data');
  const articlesDir = join(root, 'articles');

  try {
    const results = [
      fakeResult('personal', 'Personal', ['shared-blog', 'personal-only']),
      fakeResult('work', 'Work', ['shared-blog', 'work-only']),
    ];

    const written = writeAccountOutputs(results, {
      defaultId: 'personal',
      generatedAt: '2026-12-05T00:00:00.000Z',
      dataDir,
      articlesDir,
    });

    assert.deepEqual(written, { articleFiles: 4 });

    // One file per article under <account>/<blogId>/<hash>.json (#69).
    const hashOf = (key: string) =>
      createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 32);
    for (const path of [
      `personal/shared-blog/${hashOf('https://shared-blog.example/post')}.json`,
      `personal/personal-only/${hashOf('https://personal-only.example/post')}.json`,
      `work/shared-blog/${hashOf('https://shared-blog.example/post')}.json`,
      `work/work-only/${hashOf('https://work-only.example/post')}.json`,
    ]) {
      assert.ok(existsSync(join(articlesDir, path)), `expected ${path}`);
    }

    assert.equal(existsSync(join(articlesDir, 'shared-blog.json')), false);
    assert.equal(existsSync(join(articlesDir, 'work', 'shared-blog.json')), false);
    assert.deepEqual(readdirSync(join(articlesDir, 'work')).sort(), ['shared-blog', 'work-only']);

    const article = JSON.parse(
      readFileSync(
        join(
          articlesDir,
          'work',
          'shared-blog',
          `${hashOf('https://shared-blog.example/post')}.json`,
        ),
        'utf8',
      ),
    );
    assert.deepEqual(article, { html: '<p>shared-blog</p>' });

    const accountsSnapshot = JSON.parse(readFileSync(join(dataDir, 'accounts.json'), 'utf8'));
    assert.equal(accountsSnapshot.defaultId, 'personal');
    assert.deepEqual(
      accountsSnapshot.accounts.map((account: { id: string }) => account.id),
      ['personal', 'work'],
    );
    assert.equal(JSON.stringify(accountsSnapshot).includes('token'), false);

    assert.equal(existsSync(join(dataDir, 'posts.json')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('fetch output lock blocks a second process until released', () => {
  const root = mkdtempSync(join(tmpdir(), 'indie-shelf-lock-'));
  const moduleUrl = new URL('../../scripts/fetch-accounts.ts', import.meta.url).href;
  const childCode = `
    import { acquireFetchOutputLock } from ${JSON.stringify(moduleUrl)};
    try {
      const release = acquireFetchOutputLock(process.argv[1], { timeoutMs: 200, pollMs: 20 });
      release();
      console.log('acquired');
    } catch {
      process.exit(3);
    }
  `;
  const runChild = () =>
    spawnSync(process.execPath, ['--input-type=module', '-e', childCode, root], {
      encoding: 'utf8',
    });

  const release = acquireFetchOutputLock(root, { timeoutMs: 1000, pollMs: 20 });
  try {
    assert.equal(runChild().status, 3);
  } finally {
    release();
  }
  const after = runChild();
  assert.equal(after.status, 0, after.stderr);
  assert.match(after.stdout, /acquired/);
  rmSync(root, { recursive: true, force: true });
});

test('requires the default account in the output results', () => {
  const root = mkdtempSync(join(tmpdir(), 'indie-shelf-accounts-'));

  try {
    assert.throws(
      () =>
        writeAccountOutputs([fakeResult('work', 'Work', ['blog'])], {
          defaultId: 'personal',
          generatedAt: '2026-12-05T00:00:00.000Z',
          dataDir: join(root, 'data'),
          articlesDir: join(root, 'articles'),
        }),
      /Default account personal is missing/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('account failures name timeouts and network causes instead of generic text (#12)', async () => {
  const abort = new Error('This operation was aborted');
  abort.name = 'AbortError';
  await assert.rejects(
    () =>
      fetchAccountsSequentially(accounts, async () => {
        throw abort;
      }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /Default account personal failed: timeout/i);
      assert.ok(!/This operation was aborted/.test(error.message));
      return true;
    },
  );

  const refused = new TypeError('fetch failed', {
    cause: Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:9'), { code: 'ECONNREFUSED' }),
  });
  await assert.rejects(
    () =>
      fetchAccountsSequentially(accounts, async () => {
        throw refused;
      }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /connection refused/i);
      assert.ok(error.message.includes('ECONNREFUSED'), error.message);
      assert.ok(!error.message.includes('token-personal'));
      return true;
    },
  );
});
