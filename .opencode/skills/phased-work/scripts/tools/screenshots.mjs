import { chromium } from '@playwright/test';
import path from 'node:path';

import { getBlogEntries } from '../../src/lib/blogs.ts';
import {
  AUDIT_DIR,
  BASE_URL,
  ensureDir,
  findChromium,
  parseArgs,
  readJson,
  writeJson,
} from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const label = typeof args.label === 'string' ? args.label : 'baseline';
const outputDir = await ensureDir(path.join(AUDIT_DIR, 'screenshots', label));

const DESKTOP = { width: 1440, height: 1000 };
const MOBILE = { width: 390, height: 844 };

const probe = await fetch(BASE_URL, { redirect: 'manual' }).catch(() => null);
if (!probe) {
  console.error(`No preview server at ${BASE_URL}. Run: pnpm run build:cached && pnpm run preview`);
  process.exit(1);
}

const data = await readJson('src/data/posts.json');
const blogs = getBlogEntries(data);
const itemsByFeed = new Map(
  (data.posts || []).map((feed) => [feed.feedUrl, Array.isArray(feed.items) ? feed.items : []])
);
const sampleBlog =
  blogs.find((blog) => (itemsByFeed.get(blog.feedUrl) || []).length > 0) || blogs[0];

async function resolveBlogPath(id) {
  const routed = new URL(`/blog/${encodeURIComponent(id)}/`, BASE_URL).href;
  const response = await fetch(routed, { redirect: 'manual' }).catch(() => null);
  if (response?.ok) return `/blog/${encodeURIComponent(id)}/`;
  return `/?blog=${encodeURIComponent(id)}`;
}

const blogPath = await resolveBlogPath(sampleBlog.id);
const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--no-sandbox'],
});

const manifest = [];

async function capture(name, options) {
  const {
    viewport,
    theme = 'light',
    path: pagePath = '/',
    javaScriptEnabled = true,
    fullPage = true,
    setup,
    note = '',
  } = options;

  const context = await browser.newContext({
    viewport,
    colorScheme: theme,
    javaScriptEnabled,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.setDefaultTimeout(15_000);

  await page.goto(new URL(pagePath, BASE_URL).href, { waitUntil: 'load' }).catch(() => {});
  await page.waitForSelector('#post-list .row, #blog-items .row', { timeout: 10_000 }).catch(() => {});

  if (setup) {
    try {
      await setup(page);
    } catch (error) {
      errors.push(`setup: ${error.message}`);
    }
  }

  await page.waitForTimeout(250);
  const file = path.join(outputDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage });

  manifest.push({
    name,
    file: path.relative(AUDIT_DIR, file),
    url: new URL(pagePath, BASE_URL).href,
    viewport,
    theme,
    javaScriptEnabled,
    note,
    errors,
  });

  await context.close();
  console.log(`captured ${name}${errors.length ? ` (${errors.length} console errors)` : ''}`);
}

await capture('home-desktop-light', { viewport: DESKTOP });
await capture('home-desktop-dark', { viewport: DESKTOP, theme: 'dark' });
await capture('home-mobile-light', { viewport: MOBILE });
await capture('home-mobile-dark', { viewport: MOBILE, theme: 'dark' });

await capture('sidebar-drawer-mobile', {
  viewport: MOBILE,
  fullPage: false,
  note: 'Compact drawer open',
  setup: async (page) => {
    await page.locator('#sidebar-toggle').click();
    await page.waitForFunction(() =>
      document.querySelector('#blog-sidebar')?.matches(':popover-open')
    );
  },
});

await capture('blog-desktop-light', {
  viewport: DESKTOP,
  path: blogPath,
  note: `Sample blog ${sampleBlog.id}`,
});
await capture('blog-mobile-light', {
  viewport: MOBILE,
  path: blogPath,
  note: `Sample blog ${sampleBlog.id}`,
});

await capture('reader-desktop', {
  viewport: DESKTOP,
  fullPage: false,
  note: 'Article sheet open',
  setup: async (page) => {
    await page.locator('#post-list .row a.title').first().click();
    await page.waitForSelector('#reader[open]');
    await page
      .waitForFunction(() => !document.querySelector('#reader-body')?.hasAttribute('aria-busy'), {
        timeout: 8_000,
      })
      .catch(() => {});
  },
});
await capture('reader-mobile', {
  viewport: MOBILE,
  fullPage: false,
  note: 'Article sheet open',
  setup: async (page) => {
    await page.locator('#post-list .row a.title').first().click();
    await page.waitForSelector('#reader[open]');
    await page
      .waitForFunction(() => !document.querySelector('#reader-body')?.hasAttribute('aria-busy'), {
        timeout: 8_000,
      })
      .catch(() => {});
  },
});

await capture('search-filtered-desktop', {
  viewport: DESKTOP,
  note: 'Latest search with a match',
  setup: async (page) => {
    const title = await page.locator('#post-list .row a.title').first().textContent();
    const needle = String(title || '').trim().split(/\s+/)[0] || 'the';
    await page.locator('#q').fill(needle);
  },
});
await capture('search-empty-desktop', {
  viewport: DESKTOP,
  note: 'Latest search with no match',
  setup: async (page) => {
    await page.locator('#q').fill('zzzz-no-such-post');
    await page.waitForSelector('#empty-state:not([hidden])');
  },
});

await capture('nojs-home-desktop', {
  viewport: DESKTOP,
  javaScriptEnabled: false,
  note: 'JavaScript disabled',
});

await browser.close();

await writeJson(`screenshots/${label}/manifest.json`, {
  label,
  capturedAt: new Date().toISOString(),
  baseUrl: BASE_URL,
  blogPath,
  captures: manifest,
});

console.log(`\nWrote ${manifest.length} screenshots to audit/screenshots/${label}/`);
