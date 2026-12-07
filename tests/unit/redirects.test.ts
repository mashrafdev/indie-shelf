import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudflareRedirects } from '../../src/lib/redirects.ts';

test('cloudflareRedirects emits real 301 rules for root and legacy blog routes', () => {
  const rules = cloudflareRedirects('personal');

  assert.match(rules, /^\/ \/a\/personal\/ 301$/m);
  assert.match(rules, /^\/ar\/ \/ar\/a\/personal\/ 301$/m);
  assert.match(rules, /^\/blog\/:blog \/a\/personal\/blog\/:blog\/ 301$/m);
  assert.match(rules, /^\/blog\/:blog\/ \/a\/personal\/blog\/:blog\/ 301$/m);
  assert.match(rules, /^\/ar\/blog\/:blog \/ar\/a\/personal\/blog\/:blog\/ 301$/m);
  assert.match(rules, /^\/ar\/blog\/:blog\/ \/ar\/a\/personal\/blog\/:blog\/ 301$/m);
});

test('cloudflareRedirects canonicalizes trailing-slash and index.html variants (#16)', () => {
  const rules = cloudflareRedirects('personal');

  // Legacy blog targets land on the canonical slash URL in one hop.
  assert.match(rules, /^\/blog\/:blog \/a\/personal\/blog\/:blog\/ 301$/m);
  assert.match(rules, /^\/ar\/blog\/:blog \/ar\/a\/personal\/blog\/:blog\/ 301$/m);

  // Missing trailing slash on account and blog routes.
  assert.match(rules, /^\/a\/:account \/a\/:account\/ 301$/m);
  assert.match(rules, /^\/a\/:account\/blog\/:blog \/a\/:account\/blog\/:blog\/ 301$/m);
  assert.match(rules, /^\/ar\/a\/:account \/ar\/a\/:account\/ 301$/m);
  assert.match(rules, /^\/ar\/a\/:account\/blog\/:blog \/ar\/a\/:account\/blog\/:blog\/ 301$/m);

  // Directory index spellings.
  assert.match(rules, /^\/index\.html \/a\/personal\/ 301$/m);
  assert.match(rules, /^\/ar\/index\.html \/ar\/a\/personal\/ 301$/m);
  assert.match(rules, /^\/a\/:account\/index\.html \/a\/:account\/ 301$/m);
  assert.match(
    rules,
    /^\/a\/:account\/blog\/:blog\/index\.html \/a\/:account\/blog\/:blog\/ 301$/m,
  );
  assert.match(rules, /^\/ar\/a\/:account\/index\.html \/ar\/a\/:account\/ 301$/m);
  assert.match(
    rules,
    /^\/ar\/a\/:account\/blog\/:blog\/index\.html \/ar\/a\/:account\/blog\/:blog\/ 301$/m,
  );
  assert.match(rules, /^\/blog\/:blog\/index\.html \/a\/personal\/blog\/:blog\/ 301$/m);
  assert.match(rules, /^\/ar\/blog\/:blog\/index\.html \/ar\/a\/personal\/blog\/:blog\/ 301$/m);
});
