import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRobotsTxt, buildSitemapXml, canonicalPaths } from '../../src/lib/sitemap.ts';
import type { AccountsSnapshot } from '../../src/lib/types.ts';

const snapshot: AccountsSnapshot = {
  generatedAt: '2026-12-05T00:00:00.000Z',
  defaultId: 'personal',
  accounts: [
    {
      id: 'personal',
      name: 'Personal',
      blogs: [
        {
          title: 'Notes',
          siteUrl: 'https://notes01.example/',
          feedUrl: 'https://notes01.example/feed.xml',
          icon: '',
        },
      ],
      posts: [],
    },
    {
      id: 'work',
      name: 'Work',
      blogs: [
        {
          title: 'Shared',
          siteUrl: 'https://shared.example/',
          feedUrl: 'https://shared.example/feed.xml',
          icon: '',
        },
      ],
      posts: [],
    },
  ],
};

test('canonicalPaths lists account homes and blog pages, never redirect stubs (#19)', () => {
  const paths = canonicalPaths(snapshot);

  assert.ok(paths.includes('/a/personal/'));
  assert.ok(paths.includes('/a/work/'));
  assert.ok(paths.includes('/a/personal/blog/notes01-example/'));
  assert.ok(paths.includes('/a/work/blog/shared-example/'));
  assert.ok(!paths.includes('/'));
  assert.ok(!paths.some((path) => path.startsWith('/blog/')));
  assert.ok(!paths.some((path) => path.startsWith('/ar/')));
});

test('canonicalPaths includes directory pages but never directory fragments (#66)', () => {
  const paths = canonicalPaths(snapshot);

  assert.ok(paths.includes('/a/personal/blogs/'));
  assert.ok(paths.includes('/a/work/blogs/'));
  assert.ok(!paths.some((path) => path.includes('/directory/')));
});

test('buildSitemapXml emits absolute localized URLs with hreflang alternates (#19)', () => {
  const xml = buildSitemapXml(snapshot, 'https://indieshelf.example/');

  assert.match(xml, /<loc>https:\/\/indieshelf\.example\/a\/personal\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/indieshelf\.example\/ar\/a\/personal\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/indieshelf\.example\/a\/work\/blog\/shared-example\/<\/loc>/);
  assert.match(xml, /hreflang="ar" href="https:\/\/indieshelf\.example\/ar\/a\/personal\/"/);
  assert.match(xml, /<lastmod>2026-12-05<\/lastmod>/);
  assert.ok(!xml.includes('<loc>https://indieshelf.example/blog/notes01-example/</loc>'));
});

test('buildRobotsTxt allows crawling and references the sitemap (#19)', () => {
  const robots = buildRobotsTxt('https://indieshelf.example/');

  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Sitemap: https:\/\/indieshelf\.example\/sitemap\.xml$/m);
});
