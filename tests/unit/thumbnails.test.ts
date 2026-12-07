import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import test from 'node:test';
import { fetchAccount } from '../../scripts/fetch-feeds.ts';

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

function minifluxWithEntries(entries: unknown[]) {
  return (request: IncomingMessage, response: ServerResponse) => {
    const url = request.url || '';
    response.setHeader('content-type', 'application/json');
    if (url === '/v1/feeds') {
      response.end(
        JSON.stringify([
          {
            id: 1,
            title: 'Pixel Blog',
            site_url: 'https://pixel.example/',
            feed_url: 'https://pixel.example/feed.xml',
          },
        ]),
      );
      return;
    }
    if (url.startsWith('/v1/feeds/1/entries')) {
      response.end(JSON.stringify({ total: entries.length, entries }));
      return;
    }
    response.statusCode = 404;
    response.end('{}');
  };
}

const entry = (title: string, slug: string, content: string) => ({
  url: `https://pixel.example/${slug}`,
  title,
  content,
  published_at: '2026-12-01T00:00:00.000Z',
  enclosures: [],
});

// #40: tracking pixels never become thumbnails.
test('fetchAccount skips a declared 1x1 pixel and uses the real photo (#40)', async () => {
  await withServer(
    minifluxWithEntries([
      entry(
        'Pixel first then photo',
        'pixel-first',
        '<img src="https://cdn.example/pixel.gif" width="1" height="1"><img src="https://cdn.example/real-photo.jpg" width="800" height="600">',
      ),
    ]),
    async (origin) => {
      const run = await fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin);
      assert.equal(run.posts[0]?.image, 'https://cdn.example/real-photo.jpg');
      assert.equal(run.posts[0]?.items[0]?.image, 'https://cdn.example/real-photo.jpg');
    },
  );
});

test('fetchAccount gives a beacon-only post no thumbnail (#40)', async () => {
  await withServer(
    minifluxWithEntries([
      entry(
        'Beacon only',
        'beacon-only',
        '<img src="https://cdn.example/beacon.png" width="1" height="1">',
      ),
    ]),
    async (origin) => {
      const run = await fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin);
      assert.equal(run.posts[0]?.image, null);
    },
  );
});

test('fetchAccount rejects pixel-named images even without dimensions (#40)', async () => {
  await withServer(
    minifluxWithEntries([
      entry(
        'Named pixel then photo',
        'named-pixel',
        '<img src="https://cdn.example/pixel.gif"><img src="https://cdn.example/photo.jpg">',
      ),
    ]),
    async (origin) => {
      const run = await fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin);
      assert.equal(run.posts[0]?.image, 'https://cdn.example/photo.jpg');
    },
  );
});

test('fetchAccount prefers the largest declared image over the first (#40)', async () => {
  await withServer(
    minifluxWithEntries([
      entry(
        'Small then large',
        'small-large',
        '<img src="https://cdn.example/small.jpg" width="100" height="100"><img src="https://cdn.example/large.jpg" width="1200" height="800">',
      ),
    ]),
    async (origin) => {
      const run = await fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin);
      assert.equal(run.posts[0]?.image, 'https://cdn.example/large.jpg');
    },
  );
});

test('fetchAccount keeps an ordinary first photo as the thumbnail (#40)', async () => {
  await withServer(
    minifluxWithEntries([
      entry(
        'Ordinary',
        'ordinary',
        '<img src="https://cdn.example/PXL_20261201.jpg"><p>text</p><img src="https://cdn.example/other.jpg">',
      ),
    ]),
    async (origin) => {
      const run = await fetchAccount({ id: 'personal', name: 'Personal', token: 'token' }, origin);
      assert.equal(run.posts[0]?.image, 'https://cdn.example/PXL_20261201.jpg');
    },
  );
});
