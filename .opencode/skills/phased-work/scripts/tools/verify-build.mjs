import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { getBlogEntries } from '../../src/lib/blogs.ts';
import { ROOT, parseArgs, readJson, table, writeText } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const label = typeof args.label === 'string' ? args.label : 'current';
const strict = Boolean(args.strict);

const data = await readJson('src/data/posts.json');
const blogs = getBlogEntries(data);
const itemsByFeed = new Map(
  (data.posts || []).map((feed) => [feed.feedUrl, Array.isArray(feed.items) ? feed.items : []])
);

const dist = path.join(ROOT, 'dist');
if (!existsSync(dist)) {
  console.error('No dist/. Run: pnpm run build:cached');
  process.exit(1);
}

const blogDir = path.join(dist, 'blog');
const builtPages = existsSync(blogDir)
  ? (await readdir(blogDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  : [];

const missing = [];
const empty = [];
const withoutRows = [];

for (const blog of blogs) {
  const target = path.join(blogDir, blog.id, 'index.html');
  if (!existsSync(target)) {
    missing.push(blog.id);
    continue;
  }

  const html = await readFile(target, 'utf8');
  const expectedItems = (itemsByFeed.get(blog.feedUrl) || []).length;
  if (expectedItems === 0) {
    empty.push(blog.id);
  } else if (!html.includes('class="row"')) {
    withoutRows.push(blog.id);
  }
}

const homeHtml = await readFile(path.join(dist, 'index.html'), 'utf8');
const homeHasQueryLinks = /href="\?blog=/.test(homeHtml);
const homeHasRouteLinks = /href="\/blog\//.test(homeHtml);
const homeHasBlogView = /id="blog-view"/.test(homeHtml);

const failures = [];
if (missing.length) failures.push(`${missing.length} blogs have no /blog/<id>/ page`);
if (withoutRows.length) failures.push(`${withoutRows.length} blog pages have no rows`);
if (homeHasQueryLinks) failures.push('home page still links to ?blog=');
if (homeHasBlogView) failures.push('home page still renders #blog-view');

const summary = [
  `# Route verification — ${label}`,
  '',
  `Blogs in snapshot: ${blogs.length}`,
  `Blog pages built: ${builtPages.length}`,
  `Pages with no stored items (empty state expected): ${empty.length}`,
  '',
  table(
    [
      ['Missing pages', missing.length],
      ['Pages without rows', withoutRows.length],
      ['Home links to /blog/', homeHasRouteLinks ? 'yes' : 'no'],
      ['Home links to ?blog=', homeHasQueryLinks ? 'yes' : 'no'],
      ['Home still renders #blog-view', homeHasBlogView ? 'yes' : 'no'],
    ],
    ['Check', 'Result']
  ),
  '',
  failures.length ? `## Failures\n\n${failures.map((failure) => `- ${failure}`).join('\n')}` : '## Failures\n\nNone.',
  '',
];

const target = await writeText(`verify/${label}.md`, `${summary.join('\n')}\n`);
console.log(summary.join('\n'));
console.log(`Wrote ${path.relative(ROOT, target)}`);

if (strict && failures.length) process.exit(1);
