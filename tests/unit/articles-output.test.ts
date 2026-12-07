import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { writeAccountOutputs } from '../../scripts/fetch-accounts.ts';

const hashOf = (key: string): string =>
  createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 32);

// #69: articles are written as per-article files so opening one article
// transfers only that article, not the blog's whole archive.
test('writeAccountOutputs writes one file per article (#69)', () => {
  const root = mkdtempSync(join(tmpdir(), 'indie-shelf-articles-'));
  const dataDir = join(root, 'data');
  const articlesDir = join(root, 'articles');
  const firstKey = 'https://big.example/first';
  const secondKey = 'https://big.example/second#part';

  try {
    const written = writeAccountOutputs(
      [
        {
          id: 'personal',
          name: 'Personal',
          blogs: [
            {
              title: 'Big',
              siteUrl: 'https://big.example/',
              feedUrl: 'https://big.example/feed.xml',
              icon: '',
            },
          ],
          posts: [
            {
              site: 'Big',
              siteUrl: 'https://big.example/',
              feedUrl: 'https://big.example/feed.xml',
              title: 'First',
              link: firstKey,
              date: '2026-12-01T00:00:00.000Z',
              desc: '',
              image: null,
              items: [],
            },
          ],
          articles: [
            {
              blogId: 'big-example',
              items: {
                [firstKey]: '<p>First article</p>',
                [secondKey]: `<p>${'x'.repeat(5000)}</p>`,
              },
            },
          ],
        },
      ],
      {
        defaultId: 'personal',
        generatedAt: '2026-12-07T00:00:00.000Z',
        dataDir,
        articlesDir,
      },
    );

    assert.equal(written.articleFiles, 2);
    assert.equal(existsSync(join(articlesDir, 'personal', 'big-example.json')), false);

    const firstFile = join(articlesDir, 'personal', 'big-example', `${hashOf(firstKey)}.json`);
    const secondFile = join(articlesDir, 'personal', 'big-example', `${hashOf(secondKey)}.json`);
    assert.ok(existsSync(firstFile), `expected ${firstFile}`);
    assert.ok(existsSync(secondFile), `expected ${secondFile}`);

    assert.deepEqual(JSON.parse(readFileSync(firstFile, 'utf8')), { html: '<p>First article</p>' });
    const second = JSON.parse(readFileSync(secondFile, 'utf8')) as { html: string };
    assert.equal(second.html.length, 5007);

    // Opening the small article transfers its file alone, not the archive.
    const archiveBytes = statSync(firstFile).size + statSync(secondFile).size;
    assert.ok(statSync(firstFile).size < archiveBytes / 10);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('article paths and hashes name per-article files (#69)', async () => {
  const accounts = (await import('../../src/lib/accounts.ts')) as Record<string, unknown>;
  assert.equal(typeof accounts.articleKeyHash, 'function', 'articleKeyHash export is missing');
  const articleKeyHash = accounts.articleKeyHash as (key: string) => Promise<string>;
  const articlePath = accounts.articlePath as (id: string, blogId: string, hash: string) => string;

  const key = 'https://example.com/post#section';
  assert.equal(await articleKeyHash(key), hashOf(key));
  assert.equal(
    articlePath('work', 'example-com', hashOf(key)),
    `/articles/work/example-com/${hashOf(key)}.json`,
  );
});

test('article body guard reads per-article files (#69)', async () => {
  const boundaries = (await import('../../src/lib/boundaries.ts')) as Record<string, unknown>;
  assert.equal(typeof boundaries.readArticleBody, 'function', 'readArticleBody export is missing');
  const readArticleBody = boundaries.readArticleBody as (value: unknown) => string | null;

  assert.equal(readArticleBody({ html: '<p>Stored body</p>' }), '<p>Stored body</p>');
  assert.equal(readArticleBody({ html: 42 }), null);
  assert.equal(readArticleBody({ items: { a: '<p>x</p>' } }), null);
  assert.equal(readArticleBody(null), null);
});
