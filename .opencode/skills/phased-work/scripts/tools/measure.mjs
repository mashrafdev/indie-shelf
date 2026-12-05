import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { getBlogEntries } from '../../src/lib/blogs.ts';
import {
  AUDIT_DIR,
  ROOT,
  countLines,
  directorySize,
  formatBytes,
  listFiles,
  parseArgs,
  readJson,
  table,
  writeJson,
  writeText,
} from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const label = typeof args.label === 'string' ? args.label : 'baseline';

const data = await readJson('src/data/posts.json');
const blogs = getBlogEntries(data);
const feeds = Array.isArray(data.posts) ? data.posts : [];
const items = feeds.reduce(
  (total, feed) => total + (Array.isArray(feed.items) ? feed.items.length : 0),
  0
);

async function fileSize(relativePath) {
  const target = path.join(ROOT, relativePath);
  return existsSync(target) ? (await stat(target)).size : 0;
}

async function bundleSize(directory) {
  const files = await listFiles(path.join(ROOT, directory), '.js');
  let total = 0;
  for (const file of files) total += (await stat(file)).size;
  return { bytes: total, files: files.length };
}

async function buildOutput() {
  const dist = path.join(ROOT, 'dist');
  if (!existsSync(dist)) return { present: false };

  const blogDir = path.join(dist, 'blog');
  const blogPages = existsSync(blogDir)
    ? (await readdir(blogDir, { withFileTypes: true })).filter((entry) => entry.isDirectory()).length
    : 0;

  return {
    present: true,
    totalBytes: await directorySize(dist),
    htmlBytes: await fileSize('dist/index.html'),
    astroBytes: await directorySize(path.join(dist, '_astro')),
    feedsBytes: await directorySize(path.join(dist, 'feeds')),
    iconsBytes: await directorySize(path.join(dist, 'icons')),
    articlesBytes: await directorySize(path.join(dist, 'articles')),
    blogPages,
  };
}

async function testCounts() {
  const specs = await listFiles(path.join(ROOT, 'tests/e2e'), '.spec.ts');
  const perFile = [];
  let total = 0;

  for (const file of specs) {
    const contents = await readFile(file, 'utf8');
    const count = (contents.match(/^\s*test\(/gm) || []).length;
    total += count;
    perFile.push({ file: path.relative(ROOT, file), count });
  }

  return { total, perFile };
}

function gitInfo() {
  try {
    return {
      commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT }).toString().trim(),
      dirty: execFileSync('git', ['status', '--porcelain'], { cwd: ROOT }).toString().trim() !== '',
    };
  } catch {
    return { commit: '', dirty: false };
  }
}

const source = {
  scripts: await countLines(path.join(ROOT, 'src/scripts'), ['.js', '.ts']),
  lib: await countLines(path.join(ROOT, 'src/lib'), ['.js', '.ts']),
  components: await countLines(path.join(ROOT, 'src/components'), ['.astro', '.svelte']),
  styles: await countLines(path.join(ROOT, 'src/styles'), ['.css']),
};

const build = await buildOutput();
const bundle = await bundleSize('dist/_astro');
const tests = await testCounts();

const metrics = {
  label,
  capturedAt: new Date().toISOString(),
  git: gitInfo(),
  snapshot: {
    generatedAt: data.generatedAt ?? '',
    feeds: feeds.length,
    blogs: blogs.length,
    items,
  },
  source,
  build,
  bundle,
  tests,
};

const summary = [
  `# Baseline metrics — ${label}`,
  '',
  `Captured ${metrics.capturedAt} at \`${metrics.git.commit}\`${metrics.git.dirty ? ' (dirty tree)' : ''}.`,
  '',
  table(
    [
      ['Feeds in snapshot', metrics.snapshot.feeds],
      ['Merged blogs', metrics.snapshot.blogs],
      ['Stored items', metrics.snapshot.items],
      ['Browser JS', `${source.scripts.lines} lines / ${source.scripts.files} files`],
      ['Lib helpers', `${source.lib.lines} lines / ${source.lib.files} files`],
      ['Components', `${source.components.lines} lines / ${source.components.files} files`],
      ['Styles', `${source.styles.lines} lines / ${source.styles.files} files`],
      ['Test cases', tests.total],
      ['dist total', build.present ? formatBytes(build.totalBytes) : 'not built'],
      ['dist/index.html', build.present ? formatBytes(build.htmlBytes) : 'not built'],
      ['dist/_astro', build.present ? formatBytes(build.astroBytes) : 'not built'],
      ['dist/feeds', build.present ? formatBytes(build.feedsBytes) : 'not built'],
      ['JS bundle', `${formatBytes(bundle.bytes)} / ${bundle.files} files`],
      ['Blog pages built', build.present ? build.blogPages : 'not built'],
    ],
    ['Metric', 'Value']
  ),
  '',
];

await writeJson(`metrics/${label}.json`, metrics);
const summaryPath = await writeText(`metrics/${label}.md`, `${summary.join('\n')}\n`);

console.log(summary.join('\n'));
console.log(`\nWrote ${path.relative(ROOT, summaryPath)} and audit/metrics/${label}.json`);
