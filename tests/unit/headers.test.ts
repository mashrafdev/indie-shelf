import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assembleHeaders,
  buildCsp,
  collectInlineHashes,
  frameSrcDirective,
  sha256Hash,
} from '../../src/lib/headers.ts';

test('sha256Hash matches the CSP hash format for known inputs', () => {
  // SHA-256 of the empty string and of "abc", base64-encoded.
  assert.equal(sha256Hash(''), 'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=');
  assert.equal(sha256Hash('abc'), 'sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=');
});

test('collectInlineHashes finds inline scripts and styles and skips external files', () => {
  const html = [
    '<script>boot()</script>',
    '<script type="module" src="/_astro/main.js"></script>',
    '<script src="/_astro/router.js"></script>',
    '<style>@font-face{font-family:x}</style>',
    '<link rel="stylesheet" href="/_astro/app.css">',
    '<script>boot()</script>',
  ].join('');

  const { scriptHashes, styleHashes } = collectInlineHashes([html]);

  assert.deepEqual(scriptHashes, [sha256Hash('boot()')]);
  assert.deepEqual(styleHashes, [sha256Hash('@font-face{font-family:x}')]);
});

test('collectInlineHashes is deterministic across files and duplicates', () => {
  const a = collectInlineHashes(['<script>one()</script>', '<script>two()</script>']);
  const b = collectInlineHashes([
    '<script>two()</script><script>one()</script><script>one()</script>',
  ]);

  assert.deepEqual(a.scriptHashes, b.scriptHashes);
  assert.deepEqual(a.styleHashes, []);
});

test('frameSrcDirective derives frame-src from the embed allowlist', () => {
  assert.equal(
    frameSrcDirective(),
    'frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://bandcamp.com https://open.spotify.com https://w.soundcloud.com',
  );
});

test('buildCsp pins scripts and styles to hashes without unsafe-inline', () => {
  const csp = buildCsp({
    scriptHashes: [sha256Hash('boot()')],
    styleHashes: [sha256Hash('@font-face{font-family:x}')],
  });

  assert.match(csp, /default-src 'self'/);
  assert.ok(csp.includes(`script-src 'self' https://cloud.umami.is '${sha256Hash('boot()')}'`));
  assert.match(csp, /script-src-attr 'none'/);
  assert.ok(csp.includes(`style-src 'self' '${sha256Hash('@font-face{font-family:x}')}'`));
  assert.match(csp, /style-src-attr 'none'/);
  assert.match(csp, /img-src 'self' data: https: http:/);
  assert.match(csp, /font-src 'self'/);
  assert.match(csp, /connect-src 'self' https:\/\/gateway\.umami\.is/);
  assert.match(
    csp,
    /frame-src https:\/\/www\.youtube-nocookie\.com https:\/\/player\.vimeo\.com https:\/\/bandcamp\.com https:\/\/open\.spotify\.com https:\/\/w\.soundcloud\.com/,
  );
  assert.match(csp, /media-src 'self' https:/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /worker-src 'none'/);
  assert.match(csp, /manifest-src 'self'/);
  assert.ok(!csp.includes("'unsafe-inline'"));
  assert.ok(!csp.includes("'unsafe-hashes'"));
  assert.ok(!csp.includes("'unsafe-eval'"));
});

test('analytics origins are split between the tracker script and its beacon', () => {
  const directives = buildCsp({ scriptHashes: [], styleHashes: [] }).split('; ');
  const holders = (origin: string) =>
    directives
      .filter((directive) => directive.includes(origin))
      .map((directive) => directive.split(' ')[0]);

  // The tracker loads from cloud.umami.is, but beacons go to the default
  // data-host-url gateway (https://gateway.umami.is/api/send).
  assert.deepEqual(holders('https://cloud.umami.is'), ['script-src']);
  assert.deepEqual(holders('https://gateway.umami.is'), ['connect-src']);
});

test('assembleHeaders injects the CSP into the catch-all rule and sandboxes SVG icons', () => {
  const base = [
    '/_astro/*',
    '  Cache-Control: public, max-age=31556952, immutable',
    '',
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
    '',
  ].join('\n');

  const headers = assembleHeaders(base, buildCsp({ scriptHashes: [], styleHashes: [] }));

  // Exactly one catch-all rule: Cloudflare joins repeated headers across
  // matching rules, so the CSP must live inside the existing /* block.
  assert.equal(headers.match(/^\/\*$/gm)?.length, 1);
  assert.match(headers, /\/\*\n(?:.*\n)*? {2}Content-Security-Policy: default-src 'self'/);
  // The icons rule comes after /* so its detach can replace the site CSP.
  const iconsAt = headers.indexOf('/icons/*.svg');
  assert.ok(iconsAt > headers.indexOf('/*'));
  assert.match(
    headers,
    /\/icons\/\*\.svg\n {2}! Content-Security-Policy\n {2}Content-Security-Policy: sandbox/,
  );
  assert.ok(headers.includes('X-Content-Type-Options: nosniff'));
  assert.ok(headers.endsWith('\n'));
  // Deterministic: assembling twice yields the same bytes.
  assert.equal(headers, assembleHeaders(base, buildCsp({ scriptHashes: [], styleHashes: [] })));
});

const staticHeaders = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', '_headers'),
  'utf8',
);

const headerBlock = (source: string, rule: string): string => {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => line.trim() === rule);
  assert.ok(start >= 0, `_headers must define a ${rule} rule`);
  const block: string[] = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (line.trim() === '' || !line.startsWith(' ')) break;
    block.push(line.trim());
  }
  return block.join('\n');
};

test('static headers tier Cache-Control by change rate (#70)', () => {
  // Fingerprinted assets stay immutable.
  assert.match(
    headerBlock(staticHeaders, '/_astro/*'),
    /Cache-Control: public, max-age=31556952, immutable/,
  );
  // Icons change rarely: 30d + 7d stale-while-revalidate, detaching the
  // HTML tier so the two Cache-Control values never join.
  const icons = headerBlock(staticHeaders, '/icons/*');
  assert.match(icons, /! Cache-Control/);
  assert.match(icons, /Cache-Control: public, max-age=2592000, stale-while-revalidate=604800/);
  // Article JSON changes per blog publish: 1h + 1d SWR.
  const articles = headerBlock(staticHeaders, '/articles/*');
  assert.match(articles, /! Cache-Control/);
  assert.match(articles, /Cache-Control: public, max-age=3600, stale-while-revalidate=86400/);
  // HTML (and the #66 directory fragment) changes every rebuild: 5m + 1h SWR.
  assert.match(
    headerBlock(staticHeaders, '/*'),
    /Cache-Control: public, max-age=300, stale-while-revalidate=3600/,
  );
});

test('cache tiers survive CSP assembly and keep the SVG sandbox (#70, #73)', () => {
  const headers = assembleHeaders(staticHeaders, buildCsp({ scriptHashes: [], styleHashes: [] }));

  assert.match(headers, /Cache-Control: public, max-age=2592000, stale-while-revalidate=604800/);
  assert.match(headers, /Cache-Control: public, max-age=3600, stale-while-revalidate=86400/);
  assert.match(headers, /Cache-Control: public, max-age=300, stale-while-revalidate=3600/);
  assert.match(
    headers,
    /\/icons\/\*\.svg\n {2}! Content-Security-Policy\n {2}Content-Security-Policy: sandbox/,
  );
  assert.equal(headers.match(/^\/\*$/gm)?.length, 1);
});

test('collectInlineHashes skips JSON-LD data blocks (#42)', () => {
  const html = [
    '<script>boot()</script>',
    '<script type="application/ld+json">{"@type":"Blog"}</script>',
  ].join('');

  const { scriptHashes } = collectInlineHashes([html]);

  assert.deepEqual(scriptHashes, [sha256Hash('boot()')]);
});
