import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import test from 'node:test';
import {
  fetchAccount,
  minifluxGet,
  normalizeServer,
  sanitizeArticle,
  sanitizeSvgIcon,
} from '../../scripts/fetch-feeds.ts';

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

test('normalizeServer rejects credentialed and non-loopback http servers without echoing secrets', () => {
  assert.equal(normalizeServer('http://127.0.0.1:18765/'), 'http://127.0.0.1:18765');
  assert.equal(normalizeServer('localhost:8080'), 'https://localhost:8080');

  assert.throws(() => normalizeServer('http://example.com'), /https/i);
  assert.throws(
    () => normalizeServer('https://user:secret-value@example.com'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes('secret-value'));
      return true;
    },
  );
  assert.throws(
    () => normalizeServer('https://user:secret-value@'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes('secret-value'));
      return true;
    },
  );
});

test('minifluxGet redacts a token echoed in an error body', async () => {
  await withServer(
    (_request, response) => {
      response.writeHead(401, { 'content-type': 'text/plain' });
      response.end('bad token token-secret');
    },
    async (origin) => {
      await assert.rejects(
        () => minifluxGet(origin, 'token-secret', '/v1/feeds'),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.ok(!error.message.includes('token-secret'));
          assert.ok(error.message.includes('[redacted]'));
          return true;
        },
      );
    },
  );
});

test('minifluxGet does not forward the token across a cross-origin redirect', async () => {
  let targetHits = 0;
  let targetToken: string | undefined;

  await withServer(
    (request, response) => {
      targetHits += 1;
      targetToken = request.headers['x-auth-token'] as string | undefined;
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"ok":true}');
    },
    async (targetOrigin) => {
      await withServer(
        (_request, response) => {
          response.writeHead(302, { location: `${targetOrigin}/target` });
          response.end();
        },
        async (origin) => {
          await assert.rejects(() => minifluxGet(origin, 'token-secret', '/v1/feeds'), /redirect/i);
        },
      );
    },
  );

  assert.equal(targetHits, 0);
  assert.equal(targetToken, undefined);
});

test('fetchAccount caps entries at the 40-item per-blog limit, keeping the newest', async () => {
  const offsets: number[] = [];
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
      const url = new URL(request.url || '/', 'http://127.0.0.1');
      const offset = Number(url.searchParams.get('offset') || 0);
      offsets.push(offset);
      const entries = Array.from({ length: Math.min(100, 250 - offset) }, (_, index) => {
        const n = offset + index;
        return {
          url: `https://example.com/post-${n}`,
          title: `Post ${n}`,
          content: '<p>Body</p>',
          published_at: new Date(Date.UTC(2026, 11, 1) - n * 60_000).toISOString(),
        };
      });
      response.end(JSON.stringify({ total: 250, entries }));
    },
    async (origin) => {
      const run = await fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin);
      assert.deepEqual(offsets, [0]);
      const items = run.posts[0]?.items ?? [];
      assert.equal(items.length, 40);
      assert.equal(items[0]?.title, 'Post 0');
      assert.equal(items[39]?.title, 'Post 39');
      assert.equal(
        items.some((item) => item.title === 'Post 40'),
        false,
      );
    },
  );
});

test('fetchAccount names malformed feeds payloads instead of reporting no feeds', async () => {
  await withServer(
    (_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"unexpected":true}');
    },
    async (origin) => {
      await assert.rejects(
        () => fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin),
        /malformed feeds payload/i,
      );
    },
  );
});

test('fetchAccount counts a malformed entries payload separately from empty feeds', async () => {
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
                title: 'Good',
                site_url: 'https://good.example/',
                feed_url: 'https://good.example/feed.xml',
              },
              {
                id: 2,
                title: 'Broken',
                site_url: 'https://broken.example/',
                feed_url: 'https://broken.example/feed.xml',
              },
            ]),
          );
          return;
        }
        if (request.url?.startsWith('/v1/feeds/2/entries')) {
          response.end('{"entries":"nope"}');
          return;
        }
        response.end(
          JSON.stringify({
            total: 1,
            entries: [
              {
                url: 'https://good.example/post',
                title: 'Good post',
                content: '<p>Body</p>',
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
        assert.equal(run.blogs.length, 1);
        assert.equal(run.stats.malformedFeeds, 1);
        assert.equal(run.stats.failedFeeds, 1);
      },
    );
  } finally {
    console.log = originalLog;
  }
  assert.ok(logs.some((line) => /MALFORMED FEED/.test(line) && /Broken/.test(line)));
});

test('sanitizeSvgIcon rejects active SVG content and keeps benign icons', () => {
  const benign = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
  );
  assert.equal(sanitizeSvgIcon(benign), benign);

  for (const active of [
    '<svg><script>alert(1)</script></svg>',
    '<svg onload="alert(1)"></svg>',
    '<svg><a href="javascript:alert(1)"><circle r="4"/></a></svg>',
    '<svg><foreignObject><body>hi</body></foreignObject></svg>',
  ]) {
    assert.equal(sanitizeSvgIcon(Buffer.from(active)), null, active);
  }
});

test('sanitizeArticle keeps footnote fragments inside the article', () => {
  const html = sanitizeArticle(
    '<p>Text<a href="#fn-1">[1]</a></p><ol><li id="fn-1">Note <a href="#fnref-1">back</a></li></ol>',
    'https://example.com/post',
  );

  assert.match(html, /href="#fn-1"/);
  assert.match(html, /id="fn-1"/);
  assert.ok(!html.includes('https://example.com/post#fn-1'));
});

test('sanitizeArticle preserves allowlisted embeds sandboxed and placeholders the rest', () => {
  const html = sanitizeArticle(
    [
      '<p>Before.</p>',
      '<iframe src="https://www.youtube.com/embed/abc?autoplay=1" onload="alert(1)" title="Video" width="560" height="315" style="border:0"></iframe>',
      '<iframe src="https://player.vimeo.com/video/123456"></iframe>',
      '<iframe src="https://bandcamp.com/EmbeddedPlayer/album=123/size=large/"></iframe>',
      '<iframe src="https://open.spotify.com/embed/track/abc123"></iframe>',
      '<iframe src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F123"></iframe>',
      '<iframe src="https://example.com/embed/nope"></iframe>',
      '<p>After.</p>',
    ].join(''),
    'https://example.com/post',
  );

  assert.match(html, /src="https:\/\/www\.youtube-nocookie\.com\/embed\/abc"/);
  assert.ok(!html.includes('autoplay'));
  assert.ok(!html.includes('onload'));
  assert.ok(!html.includes('style='));
  assert.match(html, /title="Video"/);
  assert.match(html, /width="560"/);
  assert.match(html, /sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"/);
  assert.match(html, /loading="lazy"/);
  assert.match(html, /referrerpolicy="strict-origin-when-cross-origin"/);
  assert.match(html, /allowfullscreen/);
  assert.match(html, /src="https:\/\/player\.vimeo\.com\/video\/123456"/);
  assert.match(html, /src="https:\/\/bandcamp\.com\/EmbeddedPlayer\/album=123\/size=large\/"/);
  assert.match(html, /src="https:\/\/open\.spotify\.com\/embed\/track\/abc123"/);
  assert.match(html, /allow="encrypted-media"/);
  assert.match(html, /src="https:\/\/w\.soundcloud\.com\/player\/\?url=/);
  assert.ok(!html.includes('<iframe src="https://example.com'), 'non-allowlisted iframe must go');
  assert.match(html, /href="https:\/\/example\.com\/embed\/nope"/);
  assert.match(html, /Before\./);
  assert.match(html, /After\./);
});

test('sanitizeArticle placeholders unsafe embeds and keeps https media', () => {
  const html = sanitizeArticle(
    [
      '<iframe src="https://www.youtube-nocookie.com/embed/abc" srcdoc="<script>alert(1)</script>"></iframe>',
      '<iframe src="javascript:alert(1)"></iframe>',
      '<iframe src="http://www.youtube.com/embed/abc"></iframe>',
      '<video src="https://cdn.example.com/movie.mp4" autoplay poster="https://cdn.example.com/p.jpg" width="640"></video>',
      '<video><source src="https://cdn.example.com/clip.webm"></video>',
      '<video src="http://cdn.example.com/movie.mp4"></video>',
      '<audio src="https://cdn.example.com/song.mp3" controls></audio>',
      '<embed src="https://example.com/movie.swf">',
      '<object data="https://example.com/movie.swf"></object>',
    ].join(''),
    'https://example.com/post',
  );

  assert.ok(!html.includes('srcdoc'));
  assert.ok(!html.includes('javascript:'));
  // srcdoc and http embeds fall back to placeholder links.
  assert.match(html, /href="https:\/\/www\.youtube-nocookie\.com\/embed\/abc"/);
  assert.match(html, /href="http:\/\/www\.youtube\.com\/embed\/abc"/);
  assert.match(html, /<video[^>]*src="https:\/\/cdn\.example\.com\/movie\.mp4"/);
  assert.match(html, /<video[^>]*controls/);
  assert.match(html, /<video[^>]*preload="none"/);
  assert.ok(!html.includes('autoplay'));
  assert.match(html, /poster="https:\/\/cdn\.example\.com\/p\.jpg"/);
  assert.match(html, /src="https:\/\/cdn\.example\.com\/clip\.webm"/);
  assert.match(html, /href="http:\/\/cdn\.example\.com\/movie\.mp4"/);
  assert.match(html, /<audio[^>]*src="https:\/\/cdn\.example\.com\/song\.mp3"/);
  assert.match(html, /href="https:\/\/example\.com\/movie\.swf"/);
});

test('minifluxGet follows a same-origin redirect', async () => {
  await withServer(
    (request, response) => {
      if (request.url === '/v1/feeds') {
        response.writeHead(302, { location: '/v1/feeds/' });
        response.end();
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"ok":true}');
    },
    async (origin) => {
      assert.deepEqual(await minifluxGet(origin, 'token-secret', '/v1/feeds'), { ok: true });
    },
  );
});

test('fetchAccount keeps same-host blogs at different site paths separate (#21)', async () => {
  const entriesByFeed: Record<number, unknown[]> = {
    1: [
      {
        url: 'https://example.com/alice/post-1',
        title: 'Alice one',
        content: '<p>Alice body</p>',
        published_at: '2026-12-02T00:00:00.000Z',
      },
    ],
    2: [
      {
        url: 'https://example.com/alice/post-1',
        title: 'Alice one',
        content: '<p>Alice body</p>',
        published_at: '2026-12-02T00:00:00.000Z',
      },
      {
        url: 'https://example.com/alice/post-2',
        title: 'Alice two',
        content: '<p>Alice second body</p>',
        published_at: '2026-12-01T00:00:00.000Z',
      },
    ],
    3: [
      {
        url: 'https://example.com/bob/post-1',
        title: 'Bob one',
        content: '<p>Bob body</p>',
        published_at: '2026-12-03T00:00:00.000Z',
      },
    ],
  };

  await withServer(
    (request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      if (request.url === '/v1/feeds') {
        response.end(
          JSON.stringify([
            {
              id: 1,
              title: 'Alice',
              site_url: 'https://example.com/alice',
              feed_url: 'https://example.com/alice/feed.xml',
            },
            {
              id: 2,
              title: 'Alice',
              site_url: 'https://example.com/alice/',
              feed_url: 'https://example.com/alice/atom.xml',
            },
            {
              id: 3,
              title: 'Bob',
              site_url: 'https://example.com/bob',
              feed_url: 'https://example.com/bob/feed.xml',
            },
          ]),
        );
        return;
      }
      const match = (request.url || '').match(/^\/v1\/feeds\/(\d+)\/entries/);
      const entries = match ? entriesByFeed[Number(match[1])] || [] : [];
      response.end(JSON.stringify({ total: entries.length, entries }));
    },
    async (origin) => {
      const run = await fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin);

      // Two blogs: Alice's two feeds merge (same site path), Bob stays separate.
      // The snapshot keeps the primary feed's site_url verbatim, so compare
      // trailing-slash-insensitively.
      assert.equal(run.stats.sites, 2);
      assert.deepEqual(run.blogs.map((blog) => blog.siteUrl.replace(/\/+$/, '')).sort(), [
        'https://example.com/alice',
        'https://example.com/bob',
      ]);

      const alicePost = run.posts.find(
        (post) => post.siteUrl.replace(/\/+$/, '') === 'https://example.com/alice',
      );
      const bobPost = run.posts.find(
        (post) => post.siteUrl.replace(/\/+$/, '') === 'https://example.com/bob',
      );
      assert.deepEqual(alicePost?.items.map((item) => item.title).sort(), [
        'Alice one',
        'Alice two',
      ]);
      assert.deepEqual(
        bobPost?.items.map((item) => item.title),
        ['Bob one'],
      );

      // Article files land under the split blog IDs with only their own HTML.
      const articlesById = new Map(run.articles.map((article) => [article.blogId, article.items]));
      assert.deepEqual(Object.keys(articlesById.get('example-com-alice') || {}).sort(), [
        'https://example.com/alice/post-1',
        'https://example.com/alice/post-2',
      ]);
      assert.deepEqual(Object.keys(articlesById.get('example-com-bob') || {}), [
        'https://example.com/bob/post-1',
      ]);
    },
  );
});
