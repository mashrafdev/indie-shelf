import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeArticle } from '../../scripts/fetch-feeds.ts';

const BASE = 'https://example.com/post';

// #34: article landmarks and headings are demoted at the build layer so the
// reader dialog keeps a single h1/main structure.
test('sanitizeArticle demotes headings by one level (#34)', () => {
  const html = sanitizeArticle(
    '<h1>One</h1><h2>Two</h2><h3>Three</h3><h4>Four</h4><h5>Five</h5><h6>Six</h6>',
    BASE,
  );
  assert.ok(!html.includes('<h1'));
  assert.match(html, /<h2>One<\/h2>/);
  assert.match(html, /<h3>Two<\/h3>/);
  assert.match(html, /<h4>Three<\/h4>/);
  assert.match(html, /<h5>Four<\/h5>/);
  assert.match(html, /<h6>Five<\/h6>/);
  assert.match(html, /<h6>Six<\/h6>/);
});

test('sanitizeArticle maps main to section (#34)', () => {
  const html = sanitizeArticle('<main><p>Body</p></main>', BASE);
  assert.ok(!html.includes('<main'));
  assert.match(html, /<section><p>Body<\/p><\/section>/);
});

// #35: cite attributes are URL-validated at the build layer too.
test('sanitizeArticle drops unsafe cite attributes and keeps http(s) ones (#35)', () => {
  const bad = sanitizeArticle('<blockquote cite="javascript:alert(1)">q</blockquote>', BASE);
  assert.ok(!bad.includes('cite='));
  assert.match(bad, /<blockquote>q<\/blockquote>/);

  const good = sanitizeArticle(
    '<blockquote cite="https://example.com/source">q</blockquote>',
    BASE,
  );
  assert.match(good, /cite="https:\/\/example\.com\/source"/);

  const relative = sanitizeArticle('<q cite="/source">q</q>', BASE);
  assert.match(relative, /cite="https:\/\/example\.com\/source"/);

  const fragment = sanitizeArticle('<q cite="#fn-1">q</q>', BASE);
  assert.ok(!fragment.includes('cite='));
});
