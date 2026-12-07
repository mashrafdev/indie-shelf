import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudflareRedirects } from '../../src/lib/redirects.ts';

test('cloudflareRedirects emits real 301 rules for root and legacy blog routes', () => {
  const rules = cloudflareRedirects('personal');

  assert.match(rules, /^\/ \/a\/personal\/ 301$/m);
  assert.match(rules, /^\/ar\/ \/ar\/a\/personal\/ 301$/m);
  assert.match(rules, /^\/blog\/:blog \/a\/personal\/blog\/:blog 301$/m);
  assert.match(rules, /^\/blog\/:blog\/ \/a\/personal\/blog\/:blog\/ 301$/m);
  assert.match(rules, /^\/ar\/blog\/:blog \/ar\/a\/personal\/blog\/:blog 301$/m);
  assert.match(rules, /^\/ar\/blog\/:blog\/ \/ar\/a\/personal\/blog\/:blog\/ 301$/m);
});
