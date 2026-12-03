#!/usr/bin/env node
/**
 * fetch-feeds.mjs
 * Reads the feeds and entries stored in a Miniflux instance and writes
 * src/data/posts.json with one blog per site and its latest stored entries.
 *
 * Configuration comes from MINIFLUX_SERVER and MINIFLUX_TOKEN, either in the
 * environment or in a local .env file. The Miniflux API token is only used at
 * build time; it is never shipped to the browser.
 *
 * Feeds that share a site hostname are merged into one blog. Alternate
 * RSS/Atom/JSON feeds and comment feeds therefore do not create duplicate
 * rows, and entries are deduplicated by URL.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sanitizeHtml from 'sanitize-html';
import { getBlogEntries } from '../src/lib/blogs.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = join(root, '.env');
const OUT = join(root, 'src', 'data', 'posts.json');
const ICONS_DIR = join(root, 'public', 'icons');
const ARTICLES_DIR = join(root, 'public', 'articles');

const CONCURRENCY = 12;
const ICON_CONCURRENCY = 12;
const TIMEOUT_MS = 30000;
const RETRIES = 2;
const ENTRIES_PER_FEED = 100;
const MAX_ITEMS_PER_BLOG = 200;
const MAX_DESC = 280;
const MAX_ICON_BYTES = 64 * 1024;

const NAMED_ENTITIES = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  quot: '"',
  nbsp: ' ',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  laquo: '\u00ab',
  raquo: '\u00bb',
  bull: '\u2022',
  middot: '\u00b7',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
  deg: '\u00b0',
  times: '\u00d7',
  divide: '\u00f7',
  euro: '\u20ac',
  pound: '\u00a3',
  yen: '\u00a5',
  cent: '\u00a2',
};

let server = '';
let token = '';

function loadEnvFile(file) {
  if (!existsSync(file)) return;
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return;
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined) continue;

    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value.replace(/\\n/g, '\n');
  }
}

function normalizeServer(value) {
  const raw = (value || '').trim();
  if (!raw) {
    throw new Error('MINIFLUX_SERVER is not set. Add it to .env or the environment.');
  }

  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error(`MINIFLUX_SERVER is not a valid URL: ${raw}`);
  }

  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/v1$/i, '');
  url.search = '';
  url.hash = '';
  return url.href.replace(/\/+$/, '');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelay(error, attempt) {
  const retryAfter = error?.retryAfter;
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.min(Math.max(seconds * 1000, 0), 30000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.min(Math.max(date - Date.now(), 0), 30000);
  }
  return Math.min(500 * 2 ** attempt + Math.random() * 250, 5000);
}

async function minifluxGet(path, { timeout = TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${server}${path}`, {
      signal: controller.signal,
      headers: {
        'X-Auth-Token': token,
        accept: 'application/json',
      },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const error = new Error(
        `HTTP ${response.status}${body ? `: ${body.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`
      );
      error.status = response.status;
      error.retryAfter = response.headers.get('retry-after');
      throw error;
    }

    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function withRetry(fn) {
  let lastError;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const retryable =
        error?.name === 'AbortError' ||
        !error?.status ||
        error.status === 429 ||
        error.status >= 500;
      if (attempt >= RETRIES || !retryable) throw error;
      await sleep(retryDelay(error, attempt));
    }
  }
  throw lastError;
}

const decodeCodePoint = (codepoint, fallback) => {
  if (
    !Number.isInteger(codepoint) ||
    codepoint <= 0 ||
    codepoint > 0x10ffff ||
    (codepoint >= 0xd800 && codepoint <= 0xdfff)
  ) {
    return fallback;
  }
  return String.fromCodePoint(codepoint);
};

const decodeEntities = (value) =>
  String(value ?? '')
    .replace(/&#(\d+);/g, (match, number) =>
      decodeCodePoint(Number.parseInt(number, 10), match)
    )
    .replace(/&#x([0-9a-f]+);/gi, (match, number) =>
      decodeCodePoint(Number.parseInt(number, 16), match)
    )
    .replace(/&([a-zA-Z][a-zA-Z0-9]+);/g, (match, name) =>
      Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : match
    );

const stripMarkup = (value) => {
  let out = typeof value === 'string' ? value : '';
  for (let i = 0; i < 3; i++) {
    out = decodeEntities(
      out
        .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
    );
  }
  return out.replace(/\s+/g, ' ').trim();
};

const httpUrl = (value, base = '') => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(decodeEntities(value).trim(), base || undefined);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

const originOf = (value) => {
  const url = httpUrl(value);
  if (!url) return '';
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
};

const hostOf = (value) => {
  const url = httpUrl(value);
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
};

const isBadImage = (value) => {
  if (typeof value !== 'string' || !value) return true;
  if (/favicon/i.test(value)) return true;
  if (/(?:feedburner\.com\/~r\/|google-analytics|doubleclick)/i.test(value)) return true;
  if (/(?:^|[/_.-])(?:spacer|blank|tracking|1x1)(?:[/_.-]|$)/i.test(value)) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
    if (url.pathname === '/' && !url.search) return true;
  } catch {
    return true;
  }
  return false;
};

const cleanImage = (value) => {
  if (isBadImage(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

const firstImg = (baseUrl, ...htmls) => {
  for (const html of htmls) {
    if (!html || typeof html !== 'string') continue;
    for (const match of decodeEntities(html).matchAll(/<(?:img|source)\b[^>]*>/gi)) {
      const element = match[0];
      const attr = (name) =>
        element.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1] || '';
      const srcset = attr('srcset') || attr('data-srcset');
      const candidates = [
        attr('src'),
        attr('data-src'),
        attr('data-original'),
        srcset.split(',')[0]?.trim().split(/\s+/)[0],
      ];
      for (const candidate of candidates) {
        const url = httpUrl(candidate, baseUrl);
        if (url && !isBadImage(url)) return url;
      }
    }
  }
  return null;
};

const truncate = (value, length = MAX_DESC) => {
  if (!value) return '';
  if (value.length <= length) return value;
  let cut = value.slice(0, length);
  if (/[\ud800-\udbff]$/.test(cut)) cut = cut.slice(0, -1);
  const space = cut.lastIndexOf(' ');
  return `${(space > length * 0.6 ? cut.slice(0, space) : cut).trimEnd()}\u2026`;
};

// The reader view stores article HTML separately from the feed snapshot. Keep
// only the elements that make sense inside an article and resolve relative
// links and images against the original post so the drawer can render them.
const ARTICLE_TAGS = [
  'a',
  'abbr',
  'article',
  'aside',
  'b',
  'blockquote',
  'br',
  'caption',
  'cite',
  'code',
  'dd',
  'del',
  'details',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'main',
  'mark',
  'ol',
  'p',
  'pre',
  'q',
  's',
  'samp',
  'section',
  'small',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'time',
  'tr',
  'u',
  'ul',
  'var',
];

const ARTICLE_ATTRS = {
  a: ['href', 'title'],
  img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'decoding', 'referrerpolicy'],
  time: ['datetime'],
  ol: ['start'],
  th: ['colspan', 'rowspan', 'scope'],
  td: ['colspan', 'rowspan'],
  blockquote: ['cite'],
  q: ['cite'],
};

const articleUrl = (value, base, { mailto = false } = {}) => {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(decodeEntities(value).trim(), base || undefined);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    if (mailto && url.protocol === 'mailto:') return url.href;
  } catch {
    // Ignore malformed URLs.
  }
  return '';
};

function sanitizeArticle(content, base) {
  if (typeof content !== 'string' || !content.trim()) return '';

  return sanitizeHtml(content, {
    allowedTags: ARTICLE_TAGS,
    allowedAttributes: ARTICLE_ATTRS,
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: {
      a(tagName, attribs) {
        const href = articleUrl(attribs.href, base, { mailto: true });
        const next = {};
        if (href) next.href = href;
        if (attribs.title) next.title = attribs.title;
        return { tagName, attribs: next };
      },
      img(tagName, attribs) {
        const src = articleUrl(attribs.src, base);
        if (!src || isBadImage(src)) return { tagName: 'span', attribs: {} };
        const next = {
          src,
          loading: 'lazy',
          decoding: 'async',
          referrerpolicy: 'no-referrer',
        };
        if (attribs.alt) next.alt = attribs.alt;
        if (attribs.title) next.title = attribs.title;
        if (/^\d{1,5}$/.test(attribs.width || '')) next.width = attribs.width;
        if (/^\d{1,5}$/.test(attribs.height || '')) next.height = attribs.height;
        return { tagName, attribs: next };
      },
    },
  }).trim();
}

const parseDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const byNewest = (a, b) => {
  const aDate = a.date || '';
  const bDate = b.date || '';
  if (aDate === bDate) return 0;
  return aDate < bDate ? 1 : -1;
};

function imageFromEntry(entry, link) {
  for (const enclosure of Array.isArray(entry?.enclosures) ? entry.enclosures : []) {
    const url = httpUrl(enclosure?.url, link || entry?.url || '');
    const type = typeof enclosure?.mime_type === 'string' ? enclosure.mime_type : '';
    if (!url) continue;
    if (
      type.startsWith('image/') ||
      (!type && /\.(?:png|jpe?g|gif|webp|avif|svg)(?:[?#]|$)/i.test(url))
    ) {
      const image = cleanImage(url);
      if (image) return image;
    }
  }
  return cleanImage(firstImg(link || entry?.url || '', entry?.content));
}

function normalizeEntry(entry) {
  const link = httpUrl(entry?.url);
  if (!link) return null;

  const content = typeof entry.content === 'string' ? entry.content : '';
  const date = parseDate(entry.published_at) || parseDate(entry.created_at);

  return {
    title: stripMarkup(entry.title) || '(untitled)',
    link,
    date,
    desc: truncate(stripMarkup(content)),
    image: imageFromEntry(entry, link),
    content: sanitizeArticle(content, link),
  };
}

function decodeIconData(value) {
  if (typeof value !== 'string') return null;
  const comma = value.indexOf(',');
  if (comma <= 0) return null;

  const metadata = value.slice(0, comma);
  const payload = value.slice(comma + 1);
  try {
    if (/;base64(?:;|$)/i.test(metadata)) {
      return Buffer.from(payload, 'base64');
    }
    return Buffer.from(decodeURIComponent(payload), 'utf8');
  } catch {
    return null;
  }
}

function iconExtension(buffer) {
  if (!buffer || buffer.length < 4) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  if (buffer[0] === 0 && buffer[1] === 0 && buffer[2] === 1 && buffer[3] === 0) return 'ico';
  if (buffer.subarray(4, 12).toString('ascii') === 'ftypavif') return 'avif';
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) return 'bmp';

  const head = buffer.subarray(0, 1024).toString('utf8').trimStart();
  if (/^<svg[\s>]/i.test(head) || (/^<\?xml/i.test(head) && /<svg[\s>]/i.test(head))) {
    return 'svg';
  }
  return null;
}

function writeIconFile(feed, buffer, extension) {
  mkdirSync(ICONS_DIR, { recursive: true });
  const id = String(feed.id).replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `feed-${id}.${extension}`;
  writeFileSync(join(ICONS_DIR, filename), buffer);
  return `/icons/${filename}`;
}

async function fetchIcon(feed) {
  if (!feed?.id) return '';

  try {
    const payload = await withRetry(() =>
      minifluxGet(`/v1/feeds/${encodeURIComponent(feed.id)}/icon`)
    );
    const buffer = decodeIconData(payload?.data);
    if (!buffer || buffer.length > MAX_ICON_BYTES) return '';

    const extension = iconExtension(buffer);
    if (!extension) return '';
    return writeIconFile(feed, buffer, extension);
  } catch (error) {
    if (error?.status !== 404) {
      console.log(
        'ICON FAIL:',
        (feed.title || feed.feed_url || feed.id).slice(0, 50),
        '|',
        describeError(error)
      );
    }
    return '';
  }
}

function urlKey(value) {
  const url = httpUrl(value);
  if (!url) return value;
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return url;
  }
}

const siteKeyOf = (value) => String(value || '').trim().replace(/\/+$/, '').toLowerCase();

function isCommentsFeed(feed) {
  const url = httpUrl(feed?.feed_url);
  if (!url) return false;
  try {
    const path = `${new URL(url).pathname}${new URL(url).search}`.toLowerCase();
    return (
      /comments?[^/]*\/feed/.test(path) ||
      /\/feed\/(?:comments?|replies)/.test(path) ||
      /[?&](?:feed|type)=comments?/.test(path) ||
      /\/comments?\/?$/.test(path)
    );
  } catch {
    return false;
  }
}

function describeError(error) {
  if (!error) return 'unknown error';
  if (error.name === 'AbortError') return 'timeout';
  const cause = error.cause?.code || error.cause?.message;
  const base = error.status ? `HTTP ${error.status}` : error.message || String(error);
  const text = cause && !base.includes(cause) ? `${base} (${cause})` : base;
  return text.replace(/\s+/g, ' ').slice(0, 160);
}

function writeJsonAtomic(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 1));
  renameSync(tmp, file);
}

async function pool(list, size, fn) {
  const out = new Array(list.length);
  let index = 0;
  const workers = Math.min(size, list.length);
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (index < list.length) {
        const current = index++;
        out[current] = await fn(list[current], current);
      }
    })
  );
  return out;
}

function pickPrimaryFeed(group) {
  return [...group.feeds].sort((a, b) => {
    const aComments = isCommentsFeed(a) ? 1 : 0;
    const bComments = isCommentsFeed(b) ? 1 : 0;
    if (aComments !== bComments) return aComments - bComments;

    const aStats = group.stats.get(a.id) || { count: 0, latest: '' };
    const bStats = group.stats.get(b.id) || { count: 0, latest: '' };
    if (aStats.count !== bStats.count) return bStats.count - aStats.count;
    if (aStats.latest !== bStats.latest) return aStats.latest < bStats.latest ? 1 : -1;
    return (a.id || 0) - (b.id || 0);
  })[0];
}

function mergeEntry(group, entry) {
  const key = urlKey(entry.link);
  const existing = group.entries.get(key);
  if (!existing) {
    group.entries.set(key, entry);
    return;
  }

  if (!existing.image && entry.image) existing.image = entry.image;
  if ((entry.desc || '').length > (existing.desc || '').length) existing.desc = entry.desc;
  if ((entry.content || '').length > (existing.content || '').length) {
    existing.content = entry.content;
  }
  if (!existing.date && entry.date) existing.date = entry.date;
  if (!existing.title && entry.title) existing.title = entry.title;
}

async function main() {
  loadEnvFile(ENV_FILE);

  token = (process.env.MINIFLUX_TOKEN || '').trim();
  if (!token) {
    throw new Error('MINIFLUX_TOKEN is not set. Add it to .env or the environment.');
  }
  server = normalizeServer(process.env.MINIFLUX_SERVER);

  const feeds = await withRetry(() => minifluxGet('/v1/feeds'));
  if (!Array.isArray(feeds) || !feeds.length) {
    throw new Error('Miniflux returned no feeds');
  }
  console.log(`feeds in miniflux: ${feeds.length}`);

  const sites = new Map();
  for (const feed of feeds) {
    if (!feed || typeof feed !== 'object') continue;
    const site = hostOf(feed.site_url) || hostOf(feed.feed_url);
    if (!site) continue;
    if (!sites.has(site)) sites.set(site, []);
    sites.get(site).push(feed);
  }

  const tasks = [];
  for (const [site, siteFeeds] of sites) {
    const primaryFeeds = siteFeeds.filter((feed) => !isCommentsFeed(feed));
    const feedsToFetch = primaryFeeds.length ? primaryFeeds : siteFeeds;
    for (const feed of feedsToFetch) tasks.push({ site, feed });
  }

  console.log(`sites: ${sites.size}  feed requests: ${tasks.length}`);

  const results = await pool(tasks, CONCURRENCY, async ({ site, feed }) => {
    try {
      const payload = await withRetry(() =>
        minifluxGet(
          `/v1/feeds/${encodeURIComponent(feed.id)}/entries?limit=${ENTRIES_PER_FEED}&order=published_at&direction=desc`
        )
      );
      const entries = (Array.isArray(payload?.entries) ? payload.entries : [])
        .map(normalizeEntry)
        .filter(Boolean);
      return { site, feed, entries, ok: true };
    } catch (error) {
      console.log(
        'FAIL:',
        (feed.title || feed.feed_url || feed.id).slice(0, 50),
        '|',
        describeError(error)
      );
      return { site, feed, entries: [], ok: false };
    }
  });

  const groups = new Map();
  for (const result of results) {
    if (!groups.has(result.site)) {
      groups.set(result.site, { site: result.site, feeds: [], stats: new Map(), entries: new Map() });
    }
    const group = groups.get(result.site);
    group.feeds.push(result.feed);
    group.stats.set(result.feed.id, {
      count: result.entries.length,
      latest: result.entries.reduce(
        (latest, entry) => (entry.date && entry.date > latest ? entry.date : latest),
        ''
      ),
    });
    for (const entry of result.entries) mergeEntry(group, entry);
  }

  const siteEntries = [];
  for (const group of groups.values()) {
    const items = [...group.entries.values()].sort(byNewest).slice(0, MAX_ITEMS_PER_BLOG);
    if (!items.length) continue;
    siteEntries.push({ group, primary: pickPrimaryFeed(group), items });
  }

  rmSync(ICONS_DIR, { recursive: true, force: true });
  const icons = await pool(siteEntries, ICON_CONCURRENCY, async (entry) =>
    fetchIcon(entry.primary)
  );

  const records = siteEntries.map(({ group, primary, items }, index) => {
    const siteUrl =
      httpUrl(primary.site_url) ||
      originOf(primary.feed_url) ||
      originOf(primary.site_url) ||
      `https://${group.site}`;
    const title = stripMarkup(primary.title) || group.site;
    const feedUrl = primary.feed_url || '';

    return {
      siteUrl,
      feedUrl,
      title,
      icon: icons[index] || '',
      items,
    };
  });

  const posts = records.map(({ siteUrl, feedUrl, title, items }) => {
    const latest = items[0];
    return {
      site: title,
      siteUrl,
      feedUrl,
      title: latest.title || '(untitled)',
      link: latest.link,
      date: latest.date || null,
      desc: latest.desc,
      image: cleanImage(latest.image),
      // The feed snapshot stays small; full article HTML lives in
      // public/articles/<blog-id>.json and is fetched only on demand.
      items: items.map(({ title, link, date, desc, image }) => ({
        title,
        link,
        date,
        desc,
        image,
      })),
    };
  });

  const blogs = records.map(({ siteUrl, feedUrl, title, icon }) => ({
    title,
    siteUrl,
    feedUrl,
    icon,
  }));

  if (!posts.length) {
    throw new Error('no entries found in Miniflux; refusing to write an empty page');
  }

  blogs.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
  posts.sort(byNewest);

  // Reuse the same stable per-blog IDs as the page so the reader endpoint and
  // the data-blog-id attributes on each row always agree.
  const blogEntries = getBlogEntries({ blogs, posts });
  const blogIdByKey = new Map();
  for (const blog of blogEntries) {
    for (const key of [siteKeyOf(blog.siteUrl), siteKeyOf(blog.feedUrl)]) {
      if (key && !blogIdByKey.has(key)) blogIdByKey.set(key, blog.id);
    }
  }

  // Write to a temporary directory first so a failed fetch cannot leave the
  // previously deployed article directory half-replaced.
  const articlesTmpDir = `${ARTICLES_DIR}.tmp`;
  rmSync(articlesTmpDir, { recursive: true, force: true });
  mkdirSync(articlesTmpDir, { recursive: true });

  let articleCount = 0;
  let articleBytes = 0;

  for (const record of records) {
    const id =
      blogIdByKey.get(siteKeyOf(record.siteUrl)) ||
      blogIdByKey.get(siteKeyOf(record.feedUrl));
    if (!id) continue;

    const items = {};
    for (const item of record.items) {
      if (!item.content) continue;
      const key = urlKey(item.link);
      if (!key) continue;
      items[key] = item.content;
      articleCount += 1;
      articleBytes += item.content.length;
    }

    // No generatedAt here: unchanged blogs keep byte-identical files, so
    // Wrangler only uploads the assets that actually changed.
    writeJsonAtomic(join(articlesTmpDir, `${id}.json`), { items });
  }

  rmSync(ARTICLES_DIR, { recursive: true, force: true });
  renameSync(articlesTmpDir, ARTICLES_DIR);

  const now = new Date().toISOString();
  writeJsonAtomic(OUT, { generatedAt: now, blogs, posts });

  const failed = results.filter((result) => !result.ok).length;
  const empty = groups.size - blogs.length;
  console.log(
    `blogs: ${blogs.length}  posts: ${posts.length}  icons: ${
      icons.filter(Boolean).length
    }  failed feeds: ${failed}  empty sites: ${empty}  with image: ${
      posts.filter((post) => post.image).length
    }`
  );
  console.log(
    `articles: ${articleCount}  html: ${(articleBytes / 1048576).toFixed(1)} MB  files: ${
      records.length
    }`
  );
  console.log('wrote', OUT);
  console.log('wrote', ARTICLES_DIR);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
