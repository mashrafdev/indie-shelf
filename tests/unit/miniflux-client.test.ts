import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import test from 'node:test';
import { minifluxGet, normalizeServer } from '../../scripts/fetch-feeds.ts';

async function withServer(
  handler: Parameters<typeof createServer>[0],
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
