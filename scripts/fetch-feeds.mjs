#!/usr/bin/env node
/**
 * fetch-feeds.mjs
 * Reads data/webring.opml, fetches every feed, and writes src/data/posts.json
 * with the latest post from each feed (title, link, date, short description,
 * image). Zero dependencies, tolerant of broken XML (regex-based parsing).
 *
 * A small cache in data/feed-cache.json stores ETag/Last-Modified values and
 * the last post/image per feed. Unchanged feeds are revalidated with
 * conditional requests, failed feeds fall back to the last successful result,
 * and article pages are only fetched when a post still needs an og:image.
 */
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OPML = join(root, 'data', 'webring.opml');
const OUT = join(root, 'src', 'data', 'posts.json');
const CACHE = join(root, 'data', 'feed-cache.json');
const CONCURRENCY = 12;
const OG_CONCURRENCY = 8;
const TIMEOUT_MS = 15000;
const OG_TIMEOUT_MS = 10000;
const MAX_FEED_BYTES = 3_000_000;
const MAX_PAGE_BYTES = 1_000_000;
const RETRIES = 1;
const OG_RETRY_MS = 7 * 24 * 60 * 60 * 1000;

const DEFAULT_HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept:
    'application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/xml;q=0.8, text/html;q=0.7, */*;q=0.5',
  'accept-language': 'en-US,en;q=0.9',
};

// Common named HTML entities. Numeric entities are handled separately.
const NAMED_ENTITIES = {
  quot: '"',
  amp: '&',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: '\u00a0',
  ensp: '\u2002',
  emsp: '\u2003',
  thinsp: '\u2009',
  zwnj: '\u200c',
  zwj: '\u200d',
  lrm: '\u200e',
  rlm: '\u200f',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  lsquo: '\u2018',
  rsquo: '\u2019',
  sbquo: '\u201a',
  ldquo: '\u201c',
  rdquo: '\u201d',
  bdquo: '\u201e',
  laquo: '\u00ab',
  raquo: '\u00bb',
  lsaquo: '\u2039',
  rsaquo: '\u203a',
  bull: '\u2022',
  middot: '\u00b7',
  dagger: '\u2020',
  Dagger: '\u2021',
  permil: '\u2030',
  prime: '\u2032',
  Prime: '\u2033',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
  deg: '\u00b0',
  plusmn: '\u00b1',
  times: '\u00d7',
  divide: '\u00f7',
  frac12: '\u00bd',
  frac14: '\u00bc',
  frac34: '\u00be',
  euro: '\u20ac',
  pound: '\u00a3',
  yen: '\u00a5',
  cent: '\u00a2',
  curren: '\u00a4',
  sect: '\u00a7',
  para: '\u00b6',
  iexcl: '\u00a1',
  iquest: '\u00bf',
  oline: '\u203e',
  frasl: '\u2044',
  shy: '\u00ad',
  uml: '\u00a8',
  acute: '\u00b4',
  cedil: '\u00b8',
  macr: '\u00af',
  sup1: '\u00b9',
  sup2: '\u00b2',
  sup3: '\u00b3',
  ordf: '\u00aa',
  ordm: '\u00ba',
  not: '\u00ac',
  agrave: '\u00e0',
  aacute: '\u00e1',
  acirc: '\u00e2',
  atilde: '\u00e3',
  auml: '\u00e4',
  aring: '\u00e5',
  aelig: '\u00e6',
  ccedil: '\u00e7',
  egrave: '\u00e8',
  eacute: '\u00e9',
  ecirc: '\u00ea',
  euml: '\u00eb',
  igrave: '\u00ec',
  iacute: '\u00ed',
  icirc: '\u00ee',
  iuml: '\u00ef',
  ntilde: '\u00f1',
  ograve: '\u00f2',
  oacute: '\u00f3',
  ocirc: '\u00f4',
  otilde: '\u00f5',
  ouml: '\u00f6',
  oslash: '\u00f8',
  ugrave: '\u00f9',
  uacute: '\u00fa',
  ucirc: '\u00fb',
  uuml: '\u00fc',
  yacute: '\u00fd',
  yuml: '\u00ff',
  szlig: '\u00df',
  Agrave: '\u00c0',
  Aacute: '\u00c1',
  Acirc: '\u00c2',
  Atilde: '\u00c3',
  Auml: '\u00c4',
  Aring: '\u00c5',
  AElig: '\u00c6',
  Ccedil: '\u00c7',
  Egrave: '\u00c8',
  Eacute: '\u00c9',
  Ecirc: '\u00ca',
  Euml: '\u00cb',
  Igrave: '\u00cc',
  Iacute: '\u00cd',
  Icirc: '\u00ce',
  Iuml: '\u00cf',
  Ntilde: '\u00d1',
  Ograve: '\u00d2',
  Oacute: '\u00d3',
  Ocirc: '\u00d4',
  Otilde: '\u00d5',
  Ouml: '\u00d6',
  Oslash: '\u00d8',
  Ugrave: '\u00d9',
  Uacute: '\u00da',
  Ucirc: '\u00db',
  Uuml: '\u00dc',
  Yacute: '\u00dd',
  OElig: '\u0152',
  oelig: '\u0153',
  Scaron: '\u0160',
  scaron: '\u0161',
  Yuml: '\u0178',
};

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

// Decode named and numeric entities. Repeating catches double-escaped markup.
const decodeEntities = (value) => {
  if (!value) return '';
  let out = String(value);
  for (let pass = 0; pass < 3; pass++) {
    const next = out
      .replace(/&#(\d+);/g, (match, number) => decodeCodePoint(Number.parseInt(number, 10), match))
      .replace(/&#x([0-9a-f]+);/gi, (match, number) => decodeCodePoint(Number.parseInt(number, 16), match))
      .replace(/&([a-zA-Z][a-zA-Z0-9]+);/g, (match, name) =>
        Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : match
      );
    if (next === out) break;
    out = next;
  }
  return out;
};

const stripCdata = (value) => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

// Strip markup, including double-escaped markup: decode, strip, repeat.
const stripMarkup = (value) => {
  let out = typeof value === 'string' ? value : String(value ?? '');
  for (let i = 0; i < 3; i++) {
    out = decodeEntities(stripCdata(out).replace(/<[^>]*>/g, ' '));
  }
  return out.replace(/\s+/g, ' ').trim();
};

const httpUrl = (value, base = '') => {
  if (typeof value !== 'string') return null;
  const trimmed = decodeEntities(value).trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed, base || undefined);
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

const xmlText = (xml, name, { exact = false } = {}) => {
  const prefix = exact ? '' : '(?:[\\w.-]+:)?';
  const match = xml.match(
    new RegExp(`<${prefix}${name}\\b[^>]*>([\\s\\S]*?)<\\/${prefix}${name}\\s*>`, 'i')
  );
  return match ? match[1] : '';
};

const parseDate = (value) => {
  if (!value) return null;
  const date = new Date(stripMarkup(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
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
    if (!html) continue;
    for (const match of stripCdata(html).matchAll(/<(?:img|source)\b[^>]*>/gi)) {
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

function parseJsonFeed(json, baseUrl) {
  const items = Array.isArray(json.items) ? json.items : [];
  return items
    .map((item) => {
      const link = httpUrl(item.url || item.external_url, baseUrl);
      const contentHtml = typeof item.content_html === 'string' ? item.content_html : '';
      const contentText = typeof item.content_text === 'string' ? item.content_text : '';
      const summary = typeof item.summary === 'string' ? item.summary : '';
      let image = httpUrl(item.image || item.banner_image, link || baseUrl);

      if (!image && Array.isArray(item.attachments)) {
        for (const attachment of item.attachments) {
          if (
            attachment &&
            typeof attachment.mime_type === 'string' &&
            attachment.mime_type.startsWith('image/') &&
            attachment.url
          ) {
            image = httpUrl(attachment.url, link || baseUrl);
            if (image) break;
          }
        }
      }
      if (!image) image = firstImg(link || baseUrl, contentHtml);

      return {
        title: stripMarkup(item.title || ''),
        link,
        date: parseDate(item.date_published || item.date_modified || ''),
        desc:
          stripMarkup(contentHtml) ||
          contentText.replace(/\s+/g, ' ').trim() ||
          stripMarkup(summary),
        image,
      };
    })
    .filter((item) => item.link);
}

function parseItems(xml, baseUrl) {
  const items = [];
  const rss = [...xml.matchAll(/<item\b[\s\S]*?<\/item\s*>/gi)];
  const atom = rss.length ? [] : [...xml.matchAll(/<entry\b[\s\S]*?<\/entry\s*>/gi)];

  for (const match of rss) {
    const element = match[0];
    const link =
      httpUrl(stripMarkup(xmlText(element, 'link')), baseUrl) ||
      httpUrl(
        stripMarkup(element.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i)?.[1] || ''),
        baseUrl
      ) ||
      httpUrl(stripMarkup(xmlText(element, 'guid')), baseUrl);

    const description = xmlText(element, 'description') || xmlText(element, 'summary');
    const content = xmlText(element, 'encoded') || xmlText(element, 'content', { exact: true });
    let image = null;

    for (const enclosure of element.matchAll(/<enclosure\b[^>]*>/gi)) {
      const tag = enclosure[0];
      const url = tag.match(/\burl=["']([^"']+)["']/i)?.[1];
      const type = tag.match(/\btype=["']([^"']+)["']/i)?.[1] || '';
      if (!url) continue;
      if (type.startsWith('image/') || /\.(?:png|jpe?g|gif|webp|avif|svg)(?:[?#]|$)/i.test(url)) {
        image = httpUrl(url, link || baseUrl);
        if (image) break;
      }
    }

    if (!image) {
      for (const media of element.matchAll(/<media:(?:content|thumbnail)\b[^>]*>/gi)) {
        const tag = media[0];
        const url = tag.match(/\burl=["']([^"']+)["']/i)?.[1];
        const type = tag.match(/\btype=["']([^"']+)["']/i)?.[1] || '';
        if (!url) continue;
        if (type && !type.startsWith('image/')) continue;
        if (!type && !/\.(?:png|jpe?g|gif|webp|avif|svg)(?:[?#]|$)/i.test(url)) continue;
        image = httpUrl(url, link || baseUrl);
        if (image) break;
      }
    }

    if (!image) image = firstImg(link || baseUrl, content, description);

    items.push({
      title: stripMarkup(xmlText(element, 'title')),
      link,
      date: parseDate(
        xmlText(element, 'pubDate') ||
          xmlText(element, 'published') ||
          xmlText(element, 'date') ||
          xmlText(element, 'updated')
      ),
      desc: stripMarkup(content) || stripMarkup(description),
      image,
    });
  }

  for (const match of atom) {
    const element = match[0];
    let link = '';
    let fallback = '';
    for (const linkTag of element.matchAll(/<link\b[^>]*>/gi)) {
      const tag = linkTag[0];
      const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1];
      if (!href) continue;
      const rel = tag.match(/\brel=["']([^"']+)["']/i)?.[1]?.toLowerCase();
      const resolved = httpUrl(href, baseUrl);
      if (!resolved) continue;
      if (!rel || rel === 'alternate') {
        link = resolved;
        break;
      }
      if (!fallback) fallback = resolved;
    }
    link ||= httpUrl(stripMarkup(xmlText(element, 'id')), baseUrl) || fallback;

    const content = xmlText(element, 'content', { exact: true }) || xmlText(element, 'content');
    const summary = xmlText(element, 'summary');

    items.push({
      title: stripMarkup(xmlText(element, 'title')),
      link,
      date: parseDate(xmlText(element, 'published') || xmlText(element, 'updated')),
      desc: stripMarkup(content) || stripMarkup(summary),
      image: firstImg(link || baseUrl, content, summary),
    });
  }

  const seen = new Set();
  return items.filter((item) => {
    if (!item.link || seen.has(item.link)) return false;
    seen.add(item.link);
    return true;
  });
}

function parseFeed(text, contentType, baseUrl) {
  const trimmed = text.trimStart();
  if (/json/i.test(contentType) || trimmed.startsWith('{')) {
    return parseJsonFeed(JSON.parse(trimmed), baseUrl);
  }
  if (
    !/<item\b|<entry\b/i.test(trimmed.slice(0, 2000)) &&
    /<html[\s>]/i.test(trimmed.slice(0, 500))
  ) {
    throw new Error('HTML response (blocked?)');
  }
  return parseItems(trimmed, baseUrl);
}

async function readCapped(response, cap) {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (size < cap) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const chunk = Buffer.from(value);
      chunks.push(chunk);
      size += chunk.byteLength;
    }
  } finally {
    if (size >= cap) {
      await reader.cancel().catch(() => {});
    }
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks).subarray(0, cap);
}

function decodeBuffer(buffer, contentType = '') {
  if (!buffer.length) return '';
  let charset = '';
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) charset = 'utf-8';
  else if (buffer[0] === 0xff && buffer[1] === 0xfe) charset = 'utf-16le';
  else if (buffer[0] === 0xfe && buffer[1] === 0xff) charset = 'utf-16be';

  if (!charset) {
    charset = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] || '';
  }
  if (!charset) {
    const head = buffer.subarray(0, 256).toString('latin1');
    charset = /<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(head)?.[1] || '';
  }

  try {
    return new TextDecoder(charset || 'utf-8', { fatal: false }).decode(buffer);
  } catch {
    return buffer.toString('utf8');
  }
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

async function fetchOnce(url, { cap, timeout = TIMEOUT_MS, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { ...DEFAULT_HEADERS, ...headers },
      redirect: 'follow',
    });

    if (response.status === 304) {
      if (response.body) await response.body.cancel().catch(() => {});
      return {
        status: 304,
        url: response.url || url,
        headers: response.headers,
        buffer: Buffer.alloc(0),
      };
    }

    if (!response.ok) {
      if (response.body) await response.body.cancel().catch(() => {});
      const error = new Error(`HTTP ${response.status}`);
      error.status = response.status;
      error.retryAfter = response.headers.get('retry-after');
      throw error;
    }

    const buffer = await readCapped(response, cap);
    return {
      status: response.status,
      url: response.url || url,
      headers: response.headers,
      buffer,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDocument(url, options = {}) {
  const retries = options.retries ?? RETRIES;
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchOnce(url, options);
    } catch (error) {
      lastError = error;
      const retryable = error?.status
        ? error.status === 429 || error.status >= 500
        : true;
      if (attempt >= retries || !retryable) throw error;
      await sleep(retryDelay(error, attempt));
    }
  }
  throw lastError;
}

async function fetchFeed(feed, cached, { allowRefetch = true } = {}) {
  const headers = {};
  if (cached?.etag) headers['if-none-match'] = cached.etag;
  if (cached?.lastModified) headers['if-modified-since'] = cached.lastModified;

  const response = await fetchDocument(feed.xmlUrl, {
    cap: MAX_FEED_BYTES,
    headers,
    retries: RETRIES,
  });

  const notModified = response.status === 304;
  const etag = response.headers.get('etag') || (notModified ? cached?.etag : null) || null;
  const lastModified =
    response.headers.get('last-modified') || (notModified ? cached?.lastModified : null) || null;
  const finalUrl = response.url || cached?.finalUrl || feed.xmlUrl;

  if (notModified) {
    if (!cached?.post) throw new Error('HTTP 304 without a cached post');
    if (!Array.isArray(cached.items) || !cached.items.length) {
      // The cache predates full-feed storage: request the feed again without
      // validators so the sidebar can show every item in it.
      if (!allowRefetch) throw new Error('HTTP 304 without cached feed items');
      return fetchFeed(feed, { ...cached, etag: null, lastModified: null }, { allowRefetch: false });
    }
    return {
      post: cached.post,
      items: cached.items,
      etag,
      lastModified,
      finalUrl,
      notModified: true,
    };
  }

  const contentType = response.headers.get('content-type') || '';
  const text = decodeBuffer(response.buffer, contentType);
  const items = parseFeed(text, contentType, finalUrl);
  if (!items.length) throw new Error('no items');

  const dated = items.filter((item) => item.date).sort((a, b) => (a.date < b.date ? 1 : -1));
  const posts = [...dated, ...items.filter((item) => !item.date)];
  return {
    post: posts[0],
    items: posts,
    etag,
    lastModified,
    finalUrl,
    notModified: false,
  };
}

function parseOpml(opml) {
  const feeds = [];
  const seen = new Set();

  for (const match of opml.matchAll(/<outline\b[^>]*\bxmlUrl\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    const tag = match[0];
    const attr = (name) =>
      tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] || '';

    const xmlUrl = httpUrl(match[1]);
    if (!xmlUrl || seen.has(xmlUrl)) continue;
    seen.add(xmlUrl);

    feeds.push({
      title: stripMarkup(attr('title') || attr('text')) || originOf(xmlUrl) || xmlUrl,
      xmlUrl,
      htmlUrl: httpUrl(attr('htmlUrl'), xmlUrl) || '',
    });
  }

  return feeds;
}

function loadCache() {
  try {
    const parsed = JSON.parse(readFileSync(CACHE, 'utf8'));
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.feeds &&
      typeof parsed.feeds === 'object' &&
      !Array.isArray(parsed.feeds)
    ) {
      return parsed;
    }
  } catch {
    // First run or unreadable cache.
  }
  return { version: 1, feeds: {} };
}

function loadPrevious() {
  try {
    const parsed = JSON.parse(readFileSync(OUT, 'utf8'));
    if (!Array.isArray(parsed.posts)) return new Map();
    return new Map(
      parsed.posts.filter((post) => post && post.feedUrl).map((post) => [post.feedUrl, post])
    );
  } catch {
    return new Map();
  }
}

const pickPost = (post) => ({
  title: typeof post?.title === 'string' ? post.title : '',
  link: typeof post?.link === 'string' ? post.link : '',
  date: typeof post?.date === 'string' ? post.date : null,
  desc: truncate(typeof post?.desc === 'string' ? post.desc : '', 280),
  image: cleanImage(typeof post?.image === 'string' ? post.image : null),
});

const pickStoredItems = (items) => {
  const picked = (Array.isArray(items) ? items : []).map(pickPost).filter((item) => item.link);
  return picked;
};

function shouldTryOg(prior, link) {
  if (!link) return false;
  if (!prior || prior.link !== link) return true;
  if (prior.image && !isBadImage(prior.image)) return false;
  if (prior.imageFor !== link) return true;
  const checkedAt = Date.parse(prior.imageCheckedAt || '');
  return !Number.isFinite(checkedAt) || Date.now() - checkedAt > OG_RETRY_MS;
}

function metaContent(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(
      `<meta\\b[^>]*\\b(?:property|name)\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']+)["']`,
      'i'
    ),
    new RegExp(
      `<meta\\b[^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*\\b(?:property|name)\\s*=\\s*["']${escaped}["']`,
      'i'
    ),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[1];
  }
  return '';
}

function extractOgImage(html, baseUrl) {
  const raw =
    metaContent(html, 'og:image') ||
    metaContent(html, 'og:image:secure_url') ||
    metaContent(html, 'twitter:image') ||
    metaContent(html, 'twitter:image:src');
  if (raw) {
    const url = httpUrl(raw, baseUrl);
    if (url && !isBadImage(url)) return url;
  }

  const imageSrc =
    html.match(
      /<link\b[^>]*\brel\s*=\s*["']image_src["'][^>]*\bhref\s*=\s*["']([^"']+)["']/i
    )?.[1] ||
    html.match(
      /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*\brel\s*=\s*["']image_src["']/i
    )?.[1];
  if (imageSrc) {
    const url = httpUrl(imageSrc, baseUrl);
    if (url && !isBadImage(url)) return url;
  }
  return null;
}

const truncate = (value, length = 280) => {
  if (!value) return '';
  if (value.length <= length) return value;
  let cut = value.slice(0, length);
  if (/[\ud800-\udbff]$/.test(cut)) cut = cut.slice(0, -1);
  const space = cut.lastIndexOf(' ');
  return `${(space > length * 0.6 ? cut.slice(0, space) : cut).trimEnd()}\u2026`;
};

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

async function main() {
  const opml = readFileSync(OPML, 'utf8');
  const feeds = parseOpml(opml);
  console.log(`feeds in opml: ${feeds.length}`);
  if (!feeds.length) throw new Error('no feeds found in OPML');

  const cache = loadCache();
  const previous = loadPrevious();
  let ogFetched = 0;

  const results = await pool(feeds, CONCURRENCY, async (feed) => {
    const cached = cache.feeds[feed.xmlUrl];
    const previousEntry = previous.get(feed.xmlUrl);
    const cachedItems = Array.isArray(cached?.items) && cached.items.length ? cached.items : null;
    const prior = cached?.post
      ? {
          ...cached.post,
          items: cachedItems || previousEntry?.items || null,
          imageFor: cached.imageFor || null,
          imageCheckedAt: cached.imageCheckedAt || null,
        }
      : previousEntry;
    const cachedFinalUrl = cached?.finalUrl || feed.xmlUrl;

    const carryForward = () => {
      const items = pickStoredItems(prior?.items);
      if (items[0] && !items[0].image) {
        const image = cleanImage(prior?.image);
        if (image) items[0].image = image;
      }
      const post = items[0] || pickPost(prior);
      if (!items.length && post.link) items.push(post);

      return {
        ...feed,
        siteUrl: feed.htmlUrl || originOf(cachedFinalUrl) || originOf(feed.xmlUrl),
        ok: true,
        post,
        items,
        carriedOver: true,
        etag: cached?.etag || null,
        lastModified: cached?.lastModified || null,
        finalUrl: cached?.finalUrl || feed.xmlUrl,
        imageFor: cached?.imageFor || null,
        imageCheckedAt: cached?.imageCheckedAt || null,
        needsOg: false,
      };
    };

    let fetched;
    try {
      fetched = await fetchFeed(feed, cached);
    } catch (error) {
      if (prior) {
        console.log(
          'STALE:',
          feed.title.slice(0, 50),
          '|',
          describeError(error),
          '- kept previous entry'
        );
        return carryForward();
      }
      return { ...feed, ok: false, error: describeError(error) };
    }

    const items = pickStoredItems(fetched.items);
    const post = items[0] || pickPost(fetched.post);
    if (!items.length && post.link) items.push(post);

    if (!post.image && prior && prior.link === post.link) {
      const priorImage = cleanImage(prior.image);
      if (priorImage) {
        post.image = priorImage;
        if (items[0]?.link === post.link) items[0].image = priorImage;
      }
    }

    const needsOg = !post.image && shouldTryOg(prior, post.link);
    const siteUrl = feed.htmlUrl || originOf(fetched.finalUrl) || originOf(feed.xmlUrl);

    return {
      ...feed,
      siteUrl,
      ok: true,
      post,
      items,
      etag: fetched.etag,
      lastModified: fetched.lastModified,
      finalUrl: fetched.finalUrl,
      notModified: fetched.notModified,
      needsOg,
      imageFor: post.image ? post.link : cached?.imageFor || null,
      imageCheckedAt: cached?.imageCheckedAt || null,
    };
  });

  const enrich = results.filter((result) => result.ok && result.needsOg);
  await pool(enrich, OG_CONCURRENCY, async (result) => {
    ogFetched += 1;
    try {
      const page = await fetchDocument(result.post.link, {
        cap: MAX_PAGE_BYTES,
        timeout: OG_TIMEOUT_MS,
        retries: 0,
      });
      const html = decodeBuffer(page.buffer, page.headers.get('content-type') || '');
      const image = cleanImage(extractOgImage(html, page.url || result.post.link));
      if (image) {
        result.post.image = image;
        if (result.items[0]?.link === result.post.link) result.items[0].image = image;
      }
    } catch {
      // Leave the row without an image; it will be retried after OG_RETRY_MS.
    } finally {
      result.imageFor = result.post.link;
      result.imageCheckedAt = new Date().toISOString();
    }
  });

  const ok = results.filter((result) => result.ok);
  for (const result of results.filter((item) => !item.ok)) {
    console.log('FAIL:', result.title.slice(0, 50), '|', result.error);
  }
  if (!ok.length) throw new Error('no feeds succeeded; refusing to write an empty page');

  const posts = ok
    .map((result) => ({
      site: result.title,
      siteUrl: result.siteUrl || '',
      feedUrl: result.xmlUrl,
      title: result.post.title || '(untitled)',
      link: result.post.link,
      date: result.post.date || null,
      desc: result.post.desc,
      image: cleanImage(result.post.image),
      items: result.items,
    }))
    .filter((post) => post.link)
    .sort((a, b) => ((a.date || '') < (b.date || '') ? 1 : -1));
  if (!posts.length) throw new Error('no posts with links; refusing to write an empty page');

  const blogs = results.map((result) => ({
    title: result.title,
    siteUrl:
      result.siteUrl ||
      result.htmlUrl ||
      originOf(result.finalUrl || result.xmlUrl) ||
      originOf(result.xmlUrl) ||
      '',
    feedUrl: result.xmlUrl,
  }));

  const now = new Date().toISOString();
  const nextCache = { version: 2, generatedAt: now, feeds: {} };
  for (const result of results) {
    if (!result.ok) continue;
    nextCache.feeds[result.xmlUrl] = {
      etag: result.etag || null,
      lastModified: result.lastModified || null,
      finalUrl: result.finalUrl || result.xmlUrl,
      post: pickPost(result.post),
      items: result.items.map(pickPost),
      imageFor: result.imageFor || (result.post.image ? result.post.link : null),
      imageCheckedAt: result.imageCheckedAt || null,
      updatedAt: now,
    };
  }

  writeJsonAtomic(OUT, { generatedAt: now, blogs, posts });
  writeJsonAtomic(CACHE, nextCache);

  const notModified = results.filter((result) => result.notModified).length;
  const stale = results.filter((result) => result.carriedOver).length;
  console.log(
    `ok: ${ok.length} (304: ${notModified}, stale: ${stale})  fail: ${
      results.length - ok.length
    }  with image: ${posts.filter((post) => post.image).length} (og lookups: ${ogFetched})`
  );
  console.log('wrote', OUT);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
