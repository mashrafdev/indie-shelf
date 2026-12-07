import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fetchAccount, minifluxGet, sanitizeArticle } from '../../scripts/fetch-feeds.ts';
import { readAccounts } from '../../src/lib/boundaries.ts';
import { resolveMediaSrc } from '../../src/lib/embeds.ts';
import { preparePosts } from '../../src/lib/posts.ts';
import { createBlogIndex, getBlogEntries } from '../../src/lib/blogs.ts';
import type { FeedSnapshot } from '../../src/lib/types.ts';

async function withServer(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
  run: (origin: string) => Promise<void>,
): Promise<void> {
  const server: Server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

const PRIVATE_IMAGE_URLS = [
  'http://localhost/proxy/image.jpg',
  'http://localhost:8080/image.jpg',
  'http://sub.localhost/image.jpg',
  'http://127.0.0.1/image.jpg',
  'http://127.5.0.9/image.jpg',
  'http://0.0.0.0/image.jpg',
  'http://[::1]/image.jpg',
  'http://[::ffff:127.0.0.1]/image.jpg',
  'http://10.0.0.5/image.jpg',
  'http://172.16.0.5/image.jpg',
  'http://172.31.255.1/image.jpg',
  'http://192.168.1.10/image.jpg',
  'http://169.254.1.1/image.jpg',
  'http://[fe80::1]/image.jpg',
  'http://[fd00::1]/image.jpg',
  'http://printer.local/image.jpg',
  'http://nas.internal/image.jpg',
  'http://2130706433/image.jpg',
  'http://0x7f.1/image.jpg',
];

const PUBLIC_IMAGE_URLS = [
  'https://example.com/image.jpg',
  'https://cdn.example.com/image.jpg',
  'http://8.8.8.8/image.jpg',
  'http://172.32.0.1/image.jpg',
  'http://192.169.0.1/image.jpg',
  'http://[2606:4700:4700::1111]/image.jpg',
];

test('isPrivateHost classifies loopback, private, and reserved hosts (#74)', async () => {
  const urls = (await import('../../src/lib/urls.ts')) as Record<string, unknown>;
  assert.equal(typeof urls.isPrivateHost, 'function', 'isPrivateHost export is missing');
  const isPrivateHost = urls.isPrivateHost as (hostname: string) => boolean;

  for (const value of PRIVATE_IMAGE_URLS) {
    assert.equal(isPrivateHost(new URL(value).hostname), true, value);
  }
  for (const value of PUBLIC_IMAGE_URLS) {
    assert.equal(isPrivateHost(new URL(value).hostname), false, value);
  }
  assert.equal(isPrivateHost('LOCALHOST.'), true);
  assert.equal(isPrivateHost('example.com'), false);
});

test('sanitizeArticle drops private-host images and media but keeps public ones (#74)', () => {
  const html = sanitizeArticle(
    [
      '<p>Before.</p>',
      ...PRIVATE_IMAGE_URLS.map((src) => `<img src="${src}" alt="private">`),
      '<img src="https://example.com/ok.jpg" alt="ok">',
      '<img src="/relative.jpg" alt="relative">',
      '<video src="https://127.0.0.1/movie.mp4"></video>',
      '<video src="https://cdn.example.com/movie.mp4" poster="https://localhost/poster.jpg"></video>',
      '<p>After.</p>',
    ].join(''),
    'https://example.com/post',
  );

  for (const marker of ['localhost', '127.0.0.1', '192.168', '::1', 'printer.local']) {
    assert.ok(!html.includes(marker), `article HTML must not reference ${marker}: ${html}`);
  }
  assert.match(html, /src="https:\/\/example\.com\/ok\.jpg"/);
  assert.match(html, /src="https:\/\/example\.com\/relative\.jpg"/);
  assert.match(html, /<video[^>]*src="https:\/\/cdn\.example\.com\/movie\.mp4"/);
  assert.ok(!html.includes('poster='), 'private poster must be dropped');
});

test('resolveMediaSrc rejects private hosts (#74)', () => {
  assert.equal(resolveMediaSrc('https://127.0.0.1/movie.mp4'), null);
  assert.equal(resolveMediaSrc('https://[::1]/movie.mp4'), null);
  assert.equal(
    resolveMediaSrc('https://cdn.example.com/movie.mp4'),
    'https://cdn.example.com/movie.mp4',
  );
});

test('fetchAccount drops private-host item images (#74)', async () => {
  await withServer(
    (request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      if (request.url === '/v1/feeds') {
        response.end(
          JSON.stringify([
            {
              id: 1,
              title: 'Example',
              site_url: 'https://example.com/',
              feed_url: 'https://example.com/feed.xml',
            },
          ]),
        );
        return;
      }
      response.end(
        JSON.stringify({
          total: 2,
          entries: [
            {
              url: 'https://example.com/proxied',
              title: 'Proxied',
              content:
                '<p>Body</p><img src="http://localhost/proxy/abc.jpg"><img src="https://example.com/real.jpg">',
              published_at: '2026-12-02T00:00:00.000Z',
              enclosures: [{ url: 'http://localhost/proxy/abc.jpg', mime_type: 'image/jpeg' }],
            },
            {
              url: 'https://example.com/only-private',
              title: 'Only private',
              content: '<p>Body</p><img src="http://127.0.0.1/only.jpg">',
              published_at: '2026-12-01T00:00:00.000Z',
            },
          ],
        }),
      );
    },
    async (origin) => {
      const run = await fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin);
      const items = run.posts[0]?.items ?? [];
      const proxied = items.find((item) => item.title === 'Proxied');
      const onlyPrivate = items.find((item) => item.title === 'Only private');
      // The first usable (public) image wins; the localhost proxy image is skipped.
      assert.equal(proxied?.image, 'https://example.com/real.jpg');
      assert.equal(onlyPrivate?.image, null);
      const articleHtml = Object.values(run.articles[0]?.items ?? {}).join('\n');
      assert.ok(!articleHtml.includes('localhost'), articleHtml);
      assert.ok(!articleHtml.includes('127.0.0.1'), articleHtml);
    },
  );
});

test('snapshot guard and row models drop private-host images (#74)', () => {
  const snapshot = readAccounts({
    defaultId: 'personal',
    accounts: [
      {
        id: 'personal',
        name: 'Personal',
        blogs: [
          {
            title: 'Example',
            siteUrl: 'https://example.com/',
            feedUrl: 'https://example.com/feed.xml',
            icon: '',
          },
        ],
        posts: [
          {
            site: 'Example',
            siteUrl: 'https://example.com/',
            feedUrl: 'https://example.com/feed.xml',
            title: 'Hello',
            link: 'https://example.com/hello',
            date: '2026-12-01T00:00:00.000Z',
            desc: 'Summary',
            image: 'http://localhost/proxy/hello.jpg',
            items: [
              {
                title: 'Hello',
                link: 'https://example.com/hello',
                date: '2026-12-01T00:00:00.000Z',
                desc: 'Summary',
                image: 'http://192.168.0.2/hello.jpg',
              },
            ],
          },
        ],
      },
    ],
  });

  assert.equal(snapshot.accounts[0]?.posts[0]?.image, null);
  assert.equal(snapshot.accounts[0]?.posts[0]?.items[0]?.image, null);

  const blogIndex = createBlogIndex(
    getBlogEntries({
      blogs: [
        {
          title: 'Example',
          siteUrl: 'https://example.com/',
          feedUrl: 'https://example.com/feed.xml',
          icon: '',
        },
      ],
    }),
  );
  const post: FeedSnapshot = {
    site: 'Example',
    siteUrl: 'https://example.com/',
    feedUrl: 'https://example.com/feed.xml',
    title: 'Hello',
    link: 'https://example.com/hello',
    date: '2026-12-01T00:00:00.000Z',
    desc: 'Summary',
    image: 'http://localhost/proxy/hello.jpg',
    items: [],
  };
  const [row] = preparePosts([post], blogIndex, 0);
  assert.equal(row?.imageUrl, '');
});

test('minifluxGet rejects responses over the byte cap before parsing (#75)', async () => {
  await withServer(
    (_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ blob: 'x'.repeat(50_000) }));
    },
    async (origin) => {
      await assert.rejects(
        () => minifluxGet(origin, 'token', '/v1/feeds', { maxBytes: 1024 } as never),
        /exceeded|too large|size limit/i,
      );
      // The same payload parses fine under the default cap.
      const parsed = (await minifluxGet(origin, 'token', '/v1/feeds')) as { blob: string };
      assert.equal(parsed.blob.length, 50_000);
    },
  );
});

test('fetchAccount truncates oversized entry content at the cap and logs it (#75)', async () => {
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => logs.push(args.join(' '));
  try {
    await withServer(
      (request, response) => {
        response.writeHead(200, { 'content-type': 'application/json' });
        if (request.url === '/v1/feeds') {
          response.end(
            JSON.stringify([
              {
                id: 1,
                title: 'Example',
                site_url: 'https://example.com/',
                feed_url: 'https://example.com/feed.xml',
              },
            ]),
          );
          return;
        }
        const big = `<p>${'word '.repeat(600_000)}</p>`;
        response.end(
          JSON.stringify({
            total: 1,
            entries: [
              {
                url: 'https://example.com/huge',
                title: 'Huge',
                content: big,
                published_at: '2026-12-01T00:00:00.000Z',
              },
            ],
          }),
        );
      },
      async (origin) => {
        const run = await fetchAccount(
          { id: 'personal', name: 'Personal', token: 'token' },
          origin,
        );
        const stored = run.articles[0]?.items['https://example.com/huge'] ?? '';
        assert.ok(stored.length > 0, 'truncated article body should still be stored');
        assert.ok(
          Buffer.byteLength(stored, 'utf8') <= 2 * 1024 * 1024,
          `stored article is ${Buffer.byteLength(stored, 'utf8')} bytes, over the 2 MiB cap`,
        );
        assert.equal(run.posts[0]?.items.length, 1, 'the entry itself is kept');
      },
    );
  } finally {
    console.log = originalLog;
  }
  assert.ok(
    logs.some((line) => /OVERSIZED ENTRY/.test(line)),
    `expected an OVERSIZED ENTRY log line, got: ${logs.join(' | ')}`,
  );
});

test('fetchAccount enforces the per-blog article byte budget (#75)', async () => {
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => logs.push(args.join(' '));
  try {
    await withServer(
      (request, response) => {
        response.writeHead(200, { 'content-type': 'application/json' });
        if (request.url === '/v1/feeds') {
          response.end(
            JSON.stringify([
              {
                id: 1,
                title: 'Example',
                site_url: 'https://example.com/',
                feed_url: 'https://example.com/feed.xml',
              },
            ]),
          );
          return;
        }
        const body = `<p>${'word '.repeat(120_000)}</p>`; // ~600 KB each
        const entries = Array.from({ length: 30 }, (_, index) => ({
          url: `https://example.com/post-${index}`,
          title: `Post ${index}`,
          content: body,
          published_at: new Date(Date.UTC(2026, 11, 1) - index * 60_000).toISOString(),
        }));
        response.end(JSON.stringify({ total: entries.length, entries }));
      },
      async (origin) => {
        const run = await fetchAccount(
          { id: 'personal', name: 'Personal', token: 'token' },
          origin,
        );
        const items = run.articles[0]?.items ?? {};
        const totalBytes = Object.values(items).reduce(
          (sum, html) => sum + Buffer.byteLength(html, 'utf8'),
          0,
        );
        assert.ok(
          totalBytes <= 16 * 1024 * 1024,
          `per-blog article bytes ${totalBytes} exceed the 16 MiB budget`,
        );
        assert.ok(Object.keys(items).length < 30, 'oldest bodies over budget are dropped');
        assert.ok(items['https://example.com/post-0'], 'newest article body is kept');
        assert.equal(run.posts[0]?.items.length, 30, 'snapshot items are all kept');
      },
    );
  } finally {
    console.log = originalLog;
  }
  assert.ok(
    logs.some((line) => /OVERSIZED ARTICLES/.test(line)),
    `expected an OVERSIZED ARTICLES log line, got: ${logs.join(' | ')}`,
  );
});

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('fetchIcon reports a reason for every icon outcome (#8)', async () => {
  const mod = (await import('../../scripts/fetch-feeds.ts')) as Record<string, unknown>;
  assert.equal(typeof mod.fetchIcon, 'function', 'fetchIcon export is missing');
  assert.equal(typeof mod.formatIconSummary, 'function', 'formatIconSummary export is missing');
  const fetchIcon = mod.fetchIcon as (
    serverUrl: string,
    token: string,
    feed: { id: number; title?: string },
    iconsDir?: string,
  ) => Promise<{ icon: string; reason: string }>;
  const formatIconSummary = mod.formatIconSummary as (
    outcomes: Array<{ icon: string; reason: string }>,
  ) => string;

  const iconsDir = mkdtempSync(join(tmpdir(), 'indie-shelf-icons-'));
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => logs.push(args.join(' '));
  try {
    await withServer(
      (request, response) => {
        const match = (request.url || '').match(/^\/v1\/feeds\/(\d+)\/icon$/);
        const id = match ? Number(match[1]) : 0;
        if (id === 2) {
          response.writeHead(404, { 'content-type': 'text/plain' });
          response.end('no icon');
          return;
        }
        if (id === 3) {
          response.writeHead(500, { 'content-type': 'text/plain' });
          response.end('boom');
          return;
        }
        response.writeHead(200, { 'content-type': 'application/json' });
        const data =
          id === 1
            ? PNG_1X1
            : id === 4
              ? 'not-a-data-uri'
              : id === 5
                ? `data:image/png;base64,${Buffer.alloc(100_000).toString('base64')}`
                : id === 6
                  ? `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"></svg>').toString('base64')}`
                  : `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>').toString('base64')}`;
        response.end(JSON.stringify({ data }));
      },
      async (origin) => {
        const outcomes = [];
        for (const id of [1, 2, 3, 4, 5, 6, 7]) {
          outcomes.push(await fetchIcon(origin, 'token', { id, title: `Blog ${id}` }, iconsDir));
        }
        assert.deepEqual(
          outcomes.map((outcome) => outcome.reason),
          ['ok', 'not-found', 'http-error', 'invalid', 'oversized', 'invalid', 'ok'],
        );
        assert.equal(outcomes[0]?.icon, '/icons/feed-1.png');
        assert.equal(outcomes[6]?.icon, '/icons/feed-7.svg');
        for (const outcome of outcomes.slice(1, 6)) assert.equal(outcome.icon, '');
        assert.ok(existsSync(join(iconsDir, 'feed-1.png')));
        assert.ok(existsSync(join(iconsDir, 'feed-7.svg')));
        assert.equal(existsSync(join(iconsDir, 'feed-5.png')), false);

        assert.equal(
          formatIconSummary(outcomes),
          'icons 2 (not-found 1, invalid 2, oversized 1, http-error 1)',
        );
        assert.equal(
          formatIconSummary([]),
          'icons 0 (not-found 0, invalid 0, oversized 0, http-error 0)',
        );
      },
    );
  } finally {
    console.log = originalLog;
    rmSync(iconsDir, { recursive: true, force: true });
  }
  // Only the 500 keeps the per-icon ICON FAIL line; 404 stays quiet per icon
  // but is now counted in the summary.
  const iconFailures = logs.filter((line) => line.includes('ICON FAIL'));
  assert.equal(iconFailures.length, 1);
  assert.match(iconFailures[0] ?? '', /Blog 3/);
});

test('minifluxGet names connection failures with host context (#12)', async () => {
  // Start a server only to learn a free port, then close it so the port refuses.
  let deadOrigin = '';
  await withServer(
    (_request, response) => response.end('{}'),
    async (origin) => {
      deadOrigin = origin;
    },
  );

  await assert.rejects(
    () => minifluxGet(deadOrigin, 'token-secret', '/v1/feeds'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /connection refused/i);
      assert.ok(error.message.includes('127.0.0.1'), error.message);
      assert.ok(error.message.includes('/v1/feeds'), error.message);
      assert.ok(!error.message.includes('token-secret'));
      assert.notEqual(error.message.trim(), 'fetch failed');
      return true;
    },
  );
});

test('minifluxGet names timeouts with the limit and target (#12)', async () => {
  await withServer(
    (_request, response) => {
      setTimeout(() => {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end('{}');
      }, 300);
    },
    async (origin) => {
      await assert.rejects(
        () => minifluxGet(origin, 'token-secret', '/v1/feeds', { timeout: 50 }),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.match(error.message, /timed out after 50ms/i);
          assert.ok(error.message.includes('/v1/feeds'), error.message);
          assert.ok(!error.message.includes('token-secret'));
          assert.ok(!/This operation was aborted/.test(error.message));
          return true;
        },
      );
    },
  );
});

test('minifluxGet names invalid JSON responses (#12)', async () => {
  await withServer(
    (_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('this is not json');
    },
    async (origin) => {
      await assert.rejects(() => minifluxGet(origin, 'token', '/v1/feeds'), /invalid JSON/i);
    },
  );
});

test('parseEnvText accepts inline comments and multiline quoted values (#13)', async () => {
  const mod = (await import('../../scripts/fetch-feeds.ts')) as Record<string, unknown>;
  assert.equal(typeof mod.parseEnvText, 'function', 'parseEnvText export is missing');
  assert.equal(typeof mod.loadEnvFile, 'function', 'loadEnvFile export is missing');
  const parseEnvText = mod.parseEnvText as (text: string) => Map<string, string>;

  const entries = parseEnvText(
    [
      '# a comment line',
      'MINIFLUX_SERVER=http://127.0.0.1:18765 # local mock',
      'FRAGMENT=http://example.com/#section',
      'export EXPORTED=value',
      'SPACED = spaced value ',
      "QUOTED='single quoted' # trailing comment",
      'DOUBLE="line1\\nline2"',
      "LITERAL='a\\nb'",
      'EMPTY=',
      'COMMENT_ONLY= # nothing here',
    ].join('\n'),
  );
  assert.equal(entries.get('MINIFLUX_SERVER'), 'http://127.0.0.1:18765');
  assert.equal(entries.get('FRAGMENT'), 'http://example.com/#section');
  assert.equal(entries.get('EXPORTED'), 'value');
  assert.equal(entries.get('SPACED'), 'spaced value');
  assert.equal(entries.get('QUOTED'), 'single quoted');
  assert.equal(entries.get('DOUBLE'), 'line1\nline2');
  assert.equal(entries.get('LITERAL'), 'a\\nb');
  assert.equal(entries.get('EMPTY'), '');
  assert.equal(entries.get('COMMENT_ONLY'), '');

  const multiline = parseEnvText(
    ["MINIFLUX_ACCOUNTS='[", '  {"id":"personal","name":"Personal","token":"tok"}', "]'"].join(
      '\n',
    ),
  );
  assert.deepEqual(JSON.parse(multiline.get('MINIFLUX_ACCOUNTS') ?? ''), [
    { id: 'personal', name: 'Personal', token: 'tok' },
  ]);

  // The shipped example file must parse under the supported subset.
  const { readFileSync } = await import('node:fs');
  const example = parseEnvText(
    readFileSync(new URL('../../.env.example', import.meta.url), 'utf8'),
  );
  assert.equal(example.get('MINIFLUX_SERVER'), 'https://rss.example.com');
});

test('parseEnvText errors name the offending line or key without echoing values (#13)', async () => {
  const mod = (await import('../../scripts/fetch-feeds.ts')) as Record<string, unknown>;
  const parseEnvText = mod.parseEnvText as (text: string) => Map<string, string>;

  assert.throws(
    () => parseEnvText('GOOD=1\nthis is garbage secret-value\n'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /line 2/);
      assert.ok(!error.message.includes('secret-value'));
      return true;
    },
  );
  assert.throws(
    () => parseEnvText('MINIFLUX_ACCOUNTS=\'[{"id":"x"}'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /MINIFLUX_ACCOUNTS/);
      assert.match(error.message, /line 1/);
      return true;
    },
  );
  assert.throws(() => parseEnvText("A='x' trailing-junk"), /line 1/);
});

test('loadEnvFile applies parsed values without overriding the environment (#13)', async () => {
  const mod = (await import('../../scripts/fetch-feeds.ts')) as Record<string, unknown>;
  const loadEnvFile = mod.loadEnvFile as (
    file: string,
    target: Record<string, string | undefined>,
  ) => void;
  const { mkdtempSync: mkdtemp, writeFileSync: write } = await import('node:fs');
  const dir = mkdtemp(join(tmpdir(), 'indie-shelf-env-'));
  const file = join(dir, '.env');
  write(
    file,
    [
      'MINIFLUX_SERVER=http://127.0.0.1:18765 # local mock',
      "MINIFLUX_ACCOUNTS='[",
      '  {"id":"personal","token":"tok"}',
      "]'",
    ].join('\n'),
  );
  try {
    const target: Record<string, string | undefined> = {
      MINIFLUX_SERVER: 'https://preset.example',
    };
    loadEnvFile(file, target);
    assert.equal(target.MINIFLUX_SERVER, 'https://preset.example');
    assert.deepEqual(JSON.parse(target.MINIFLUX_ACCOUNTS ?? ''), [
      { id: 'personal', token: 'tok' },
    ]);
    // A missing file is not an error.
    loadEnvFile(join(dir, 'missing.env'), target);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
