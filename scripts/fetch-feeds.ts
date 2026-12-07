#!/usr/bin/env node
/**
 * fetch-feeds.ts
 * Reads the feeds and entries stored in one Miniflux instance for every
 * configured account and writes src/data/accounts.json.
 *
 * Configuration comes from MINIFLUX_SERVER and either MINIFLUX_ACCOUNTS (JSON)
 * or MINIFLUX_TOKEN, in the environment or a local .env file. Each account uses
 * its own token. Tokens are only used at build time and never shipped to the
 * browser or printed in logs.
 *
 * Feeds that share a site identity (host + normalized site path, #21) are
 * merged into one blog. Alternate RSS/Atom/JSON feeds and comment feeds
 * therefore do not create duplicate rows, and entries are deduplicated by
 * URL, while distinct blogs hosted under different paths of one host stay
 * separate.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sanitizeHtml from 'sanitize-html';
import { parseAccountConfig } from '../src/lib/accounts.ts';
import type { AccountConfig } from '../src/lib/accounts.ts';
import { getBlogEntries } from '../src/lib/blogs.ts';
import { comparePosts } from '../src/lib/dates.ts';
import { isPrivateHost, siteIdentityOf } from '../src/lib/urls.ts';
import {
  iframeAttributes,
  iframeHtml,
  mediaAttributes,
  mediaHtml,
  resolveEmbedSrc,
  resolveMediaSrc,
} from '../src/lib/embeds.ts';
import {
  isValidMedia,
  isValidMimeType,
  isValidSizes,
  parseSrcset,
  resolveImageSource,
  sanitizeSrcset,
} from '../src/lib/srcset.ts';
import type { BlogDirectoryEntry, FeedSnapshot } from '../src/lib/types.ts';
import {
  acquireFetchOutputLock,
  describeFetchError,
  fetchAccountsSequentially,
  networkCodeLabel,
  writeAccountOutputs,
  type AccountArticle,
  type AccountFetchResult,
} from './fetch-accounts.ts';

interface MinifluxFeed {
  id: number;
  title?: string;
  site_url?: string;
  feed_url?: string;
}

interface MinifluxEnclosure {
  url?: string;
  mime_type?: string;
}

interface MinifluxEntry {
  url?: string;
  title?: string;
  content?: string;
  published_at?: string;
  created_at?: string;
  enclosures?: MinifluxEnclosure[];
}

interface NormalizedEntry {
  title: string;
  link: string;
  date: string | null;
  desc: string;
  image: string | null;
  content: string;
}

interface FeedStats {
  count: number;
  latest: string;
}

interface FeedGroup {
  /** Site identity key: host + normalized site path (#21). */
  key: string;
  /** Site host, for title and URL fallbacks. */
  site: string;
  feeds: MinifluxFeed[];
  stats: Map<number, FeedStats>;
  entries: Map<string, NormalizedEntry>;
}

interface FetchTask {
  key: string;
  site: string;
  feed: MinifluxFeed;
}

interface FetchResult extends FetchTask {
  entries: NormalizedEntry[];
  ok: boolean;
  malformed?: boolean;
}

interface SiteEntry {
  group: FeedGroup;
  primary: MinifluxFeed;
  items: NormalizedEntry[];
}

interface HttpError extends Error {
  status?: number;
  retryAfter?: string | null;
  code?: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = join(root, '.env');
const DATA_DIR = join(root, 'src', 'data');
const ACCOUNTS_OUT = join(DATA_DIR, 'accounts.json');
const ICONS_DIR = join(root, 'public', 'icons');
const ARTICLES_DIR = join(root, 'public', 'articles');

const CONCURRENCY = 12;
const ICON_CONCURRENCY = 12;
const TIMEOUT_MS = 30000;
const RETRIES = 2;
const ENTRIES_PER_FEED = 100;
/**
 * Per-blog article cap. Each stored article becomes one static asset file
 * (`public/articles/<account>/<blog>/<hash>.json`), and Cloudflare Workers
 * Free allows 20,000 static asset files per Worker version — at a 200 cap
 * the real build produced 22,796 files and the deploy was rejected
 * (error 10304). 40 keeps the real build near 16,000 files. Raise this
 * again once article bodies move to chunked files (several articles per
 * JSON file), which cuts the file count without dropping posts.
 */
const MAX_ITEMS_PER_BLOG = 40;
const MAX_DESC = 280;
const MAX_ICON_BYTES = 64 * 1024;

/**
 * Size caps (#75). Real articles are kilobytes to a few hundred kilobytes of
 * HTML; the 28.8 MB entry found in QA was pathological. The caps sit orders
 * of magnitude above legitimate content so only broken or hostile feeds hit
 * them, and every hit is logged with its reason.
 */
/** Largest Miniflux response body read into memory (a 100-entry page). */
export const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
/** Largest stored article body; longer entry content is truncated. */
export const MAX_ENTRY_CONTENT_BYTES = 2 * 1024 * 1024;
/** Largest article-body total kept for one blog. */
export const MAX_BLOG_ARTICLE_BYTES = 16 * 1024 * 1024;
/** Largest article-body total kept for one account. */
export const MAX_ACCOUNT_ARTICLE_BYTES = 128 * 1024 * 1024;
/** Longest base64 icon payload worth decoding (64 KiB decoded, plus padding). */
const MAX_ICON_BASE64_CHARS = Math.ceil(MAX_ICON_BYTES / 3) * 4 + 4;

const formatBytes = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const NAMED_ENTITIES: Record<string, string> = {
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

function isHttpError(error: unknown): error is HttpError {
  return error instanceof Error;
}

let knownTokens: string[] = [];

function redactToken(value: string, secret: string): string {
  if (!secret) return value;
  return value
    .split(secret)
    .join('[redacted]')
    .split(encodeURIComponent(secret))
    .join('[redacted]');
}

function redactKnownTokens(value: string): string {
  let redacted = value;
  for (const token of knownTokens) redacted = redactToken(redacted, token);
  return redacted;
}

function findClosingQuote(value: string, quote: string): number {
  if (quote === "'") return value.indexOf("'");
  for (let index = 0; index < value.length; index++) {
    if (value[index] === '\\') index++;
    else if (value[index] === '"') return index;
  }
  return -1;
}

function unescapeDoubleQuoted(value: string): string {
  return value.replace(/\\(.)/g, (match, char: string) => {
    switch (char) {
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case '"':
        return '"';
      case '\\':
        return '\\';
      default:
        return match;
    }
  });
}

/**
 * Parses `.env` text (#13). Supported subset, following dotenv conventions:
 * `KEY=value` lines with an optional `export` prefix, full-line and inline
 * comments (`value # comment`; a `#` without preceding whitespace stays part
 * of the value), single-quoted values (literal, may span lines), and
 * double-quoted values (may span lines; `\n`, `\r`, `\t`, `\"`, and `\\`
 * escapes expand). The first occurrence of a key wins. Malformed lines
 * throw an error naming the line or key; values are never echoed, since
 * they may be secrets.
 */
export function parseEnvText(text: string): Map<string, string> {
  const entries = new Map<string, string>();
  const lines = text.split(/\r?\n/);

  for (let index = 0; index < lines.length; index++) {
    const lineNo = index + 1;
    const line = (lines[index] ?? '').trim();
    if (!line || line.startsWith('#')) continue;

    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) {
      throw new Error(`Invalid .env line ${lineNo}: expected KEY=value.`);
    }
    const key = match[1]!;
    const rest = match[2] ?? '';

    let value: string;
    if (rest.startsWith('"') || rest.startsWith("'")) {
      const quote = rest[0]!;
      let buffer = rest.slice(1);
      let closing = findClosingQuote(buffer, quote);
      while (closing < 0 && index + 1 < lines.length) {
        index++;
        buffer += `\n${lines[index] ?? ''}`;
        closing = findClosingQuote(buffer, quote);
      }
      if (closing < 0) {
        throw new Error(
          `Invalid .env: unterminated ${quote === '"' ? 'double' : 'single'}-quoted value for ${key} starting at line ${lineNo}.`,
        );
      }
      const trailing = buffer.slice(closing + 1).trim();
      if (trailing && !trailing.startsWith('#')) {
        throw new Error(
          `Invalid .env line ${lineNo}: unexpected text after the quoted value for ${key}.`,
        );
      }
      value = buffer.slice(0, closing);
      if (quote === '"') value = unescapeDoubleQuoted(value);
    } else if (rest.startsWith('#')) {
      value = '';
    } else {
      const commentAt = rest.search(/\s#/);
      value = (commentAt >= 0 ? rest.slice(0, commentAt) : rest).trim();
    }

    if (!entries.has(key)) entries.set(key, value);
  }

  return entries;
}

/**
 * Loads `.env` values into `target` without overriding keys already set.
 * A missing or unreadable file is fine (CI passes real environment
 * variables); a malformed file throws from `parseEnvText`.
 */
export function loadEnvFile(
  file: string,
  target: Record<string, string | undefined> = process.env,
): void {
  if (!existsSync(file)) return;
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return;
  }

  for (const [key, value] of parseEnvText(text)) {
    if (target[key] === undefined) target[key] = value;
  }
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  );
}

export function normalizeServer(value: string | undefined): string {
  const raw = (value || '').trim();
  if (!raw) {
    throw new Error('MINIFLUX_SERVER is not set. Add it to .env or the environment.');
  }

  const scheme = raw.match(/^([a-z][a-z0-9+.-]*):\/\//i)?.[1]?.toLowerCase();
  if (scheme && scheme !== 'http' && scheme !== 'https') {
    throw new Error('MINIFLUX_SERVER must use https (http is only allowed for loopback hosts).');
  }

  let url: URL;
  try {
    url = new URL(scheme ? raw : `https://${raw}`);
  } catch {
    throw new Error(
      'MINIFLUX_SERVER is not a valid URL. Set it to your Miniflux origin (for example https://rss.example.com) in .env or the environment.',
    );
  }

  if (url.username || url.password) {
    throw new Error('MINIFLUX_SERVER must not contain credentials in the URL.');
  }
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    throw new Error('MINIFLUX_SERVER must use https (http is only allowed for loopback hosts).');
  }

  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/v1$/i, '');
  url.search = '';
  url.hash = '';
  return url.href.replace(/\/+$/, '');
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelay(error: unknown, attempt: number): number {
  const retryAfter = isHttpError(error) ? error.retryAfter : null;
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.min(Math.max(seconds * 1000, 0), 30000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.min(Math.max(date - Date.now(), 0), 30000);
  }
  return Math.min(500 * 2 ** attempt + Math.random() * 250, 5000);
}

async function readBodyUpTo(response: Response, limit: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      chunks.push(value.subarray(0, value.byteLength - (total - limit)));
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
}

/**
 * Reads a response body with a hard byte cap (#75): the declared
 * Content-Length is checked first, then the stream is cancelled as soon as
 * the cap is exceeded, so an oversized payload is never fully buffered or
 * parsed.
 */
async function readBodyCapped(
  response: Response,
  maxBytes: number,
  serverUrl: string,
  path: string,
): Promise<string> {
  const tooLarge = (): HttpError =>
    Object.assign(
      new Error(
        `Miniflux response from ${new URL(serverUrl).host}${path} exceeded the ${formatBytes(maxBytes)} size limit`,
      ),
      { status: 413 },
    ) as HttpError;

  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw tooLarge();
  }
  if (!response.body) return '';

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
}

export async function minifluxGet(
  serverUrl: string,
  authToken: string,
  path: string,
  {
    timeout = TIMEOUT_MS,
    maxBytes = MAX_RESPONSE_BYTES,
  }: { timeout?: number; maxBytes?: number } = {},
): Promise<unknown> {
  if (
    [...authToken].some((char) => (char.codePointAt(0) || 0) <= 32 || char.codePointAt(0) === 127)
  ) {
    throw Object.assign(new Error('Miniflux token contains whitespace or control characters.'), {
      status: 400,
    }) as HttpError;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const serverOrigin = new URL(serverUrl).origin;
    let current = `${serverUrl}${path}`;
    let response: Response | undefined;

    for (let redirects = 0; redirects <= 3; redirects++) {
      response = await fetch(current, {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'X-Auth-Token': authToken,
          accept: 'application/json',
        },
      });

      if (response.status < 300 || response.status >= 400) break;

      const location = response.headers.get('location');
      if (!location || redirects === 3) break;

      const next = new URL(location, current);
      const downgrade = current.startsWith('https:') && next.protocol === 'http:';
      if (next.origin !== serverOrigin || downgrade) {
        await response.body?.cancel().catch(() => undefined);
        throw Object.assign(
          new Error(`Refused redirect from Miniflux API (HTTP ${response.status})`),
          { status: response.status },
        ) as HttpError;
      }

      await response.body?.cancel().catch(() => undefined);
      current = next.href;
    }

    if (!response) throw new Error('Miniflux request did not return a response.');

    if (!response.ok) {
      const body = redactToken(await readBodyUpTo(response, 64 * 1024).catch(() => ''), authToken);
      const error: HttpError = Object.assign(
        new Error(
          `HTTP ${response.status}${body ? `: ${body.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`,
        ),
        {
          status: response.status,
          retryAfter: response.headers.get('retry-after'),
        },
      );
      throw error;
    }

    const text = await readBodyCapped(response, maxBytes, serverUrl, path);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw Object.assign(
        new Error(`Miniflux returned invalid JSON from ${new URL(serverUrl).host}${path}`),
        { status: 502 },
      ) as HttpError;
    }
  } catch (error) {
    throw classifyRequestError(error, serverUrl, path, timeout);
  } finally {
    clearTimeout(timer);
  }
}

const formatTimeout = (timeout: number): string =>
  timeout >= 1000 && timeout % 1000 === 0 ? `${timeout / 1000}s` : `${timeout}ms`;

/**
 * Translates transport failures into operator-facing errors that name the
 * failure kind, the target host, and the operation (#12), without ever
 * including the auth token. HTTP and size-limit errors already carry their
 * context and pass through unchanged.
 */
function classifyRequestError(
  error: unknown,
  serverUrl: string,
  path: string,
  timeout: number,
): unknown {
  if (isHttpError(error) && typeof error.status === 'number') return error;
  const target = `${new URL(serverUrl).host}${path}`;

  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
    const timedOut: HttpError = new Error(
      `Miniflux request to ${target} timed out after ${formatTimeout(timeout)}`,
    );
    timedOut.name = 'AbortError';
    return timedOut;
  }

  const code =
    error && typeof error === 'object' && 'code' in error
      ? (error as { code?: unknown }).code
      : error instanceof Error &&
          error.cause &&
          typeof error.cause === 'object' &&
          'code' in error.cause
        ? (error.cause as { code?: unknown }).code
        : undefined;
  if (typeof code === 'string' && code) {
    return Object.assign(
      new Error(`Miniflux request to ${target} failed: ${networkCodeLabel(code)}`),
      { code },
    ) as HttpError;
  }

  if (error instanceof TypeError) {
    return new Error(`Miniflux request to ${target} failed: network request failed`);
  }
  return error;
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = isHttpError(error) ? error.status : undefined;
      const retryable =
        (error instanceof Error && error.name === 'AbortError') ||
        !status ||
        status === 429 ||
        status >= 500;
      if (attempt >= RETRIES || !retryable) {
        // Name the attempt count when retries actually happened, so a
        // timeout reads as "timed out after 30s (after 3 attempts)" (#12).
        if (attempt >= RETRIES && retryable && error instanceof Error) {
          const wrapped: HttpError = new Error(`${error.message} (after ${attempt + 1} attempts)`);
          wrapped.name = error.name;
          if (isHttpError(error)) {
            wrapped.status = error.status;
            wrapped.retryAfter = error.retryAfter;
            wrapped.code = error.code;
          }
          throw wrapped;
        }
        throw error;
      }
      await sleep(retryDelay(error, attempt));
    }
  }
  throw lastError;
}

const decodeCodePoint = (codepoint: number, fallback: string): string => {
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

const decodeEntities = (value: unknown): string =>
  String(value ?? '')
    .replace(/&#(\d+);/g, (match, number) => decodeCodePoint(Number.parseInt(number, 10), match))
    .replace(/&#x([0-9a-f]+);/gi, (match, number) =>
      decodeCodePoint(Number.parseInt(number, 16), match),
    )
    .replace(/&([a-zA-Z][a-zA-Z0-9]+);/g, (match, name) =>
      Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : match,
    );

const stripMarkup = (value: unknown): string => {
  let out = typeof value === 'string' ? value : '';
  for (let i = 0; i < 3; i++) {
    out = decodeEntities(
      out.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' '),
    );
  }
  return out.replace(/\s+/g, ' ').trim();
};

const httpUrl = (value: unknown, base = ''): string | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(decodeEntities(value).trim(), base || undefined);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

const originOf = (value: unknown): string => {
  const url = httpUrl(value);
  if (!url) return '';
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
};

const hostOf = (value: unknown): string => {
  const url = httpUrl(value);
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
};

const isBadImage = (value: unknown): boolean => {
  if (typeof value !== 'string' || !value) return true;
  if (/favicon/i.test(value)) return true;
  if (/(?:feedburner\.com\/~r\/|google-analytics|doubleclick)/i.test(value)) return true;
  // Segment-bounded tracker names (#40): "pixel.gif" and "/beacon/" match,
  // while photo names like PXL_20261201.jpg and words like "account" do not.
  if (
    /(?:^|[/_.?&=-])(?:spacer|blank|tracking|1x1|pixel|beacon|count|counter)(?:[/_.?&=-]|$)/i.test(
      value,
    )
  ) {
    return true;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
    // Loopback/private/reserved hosts (e.g. Miniflux media-proxy URLs minted
    // against a localhost base) can never load for visitors and would send
    // their browsers to local addresses (#74).
    if (isPrivateHost(url.hostname)) return true;
    if (url.pathname === '/' && !url.search) return true;
  } catch {
    return true;
  }
  return false;
};

const cleanImage = (value: unknown): string | null => {
  if (isBadImage(value)) return null;
  try {
    const url = new URL(String(value));
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

const declaredDimension = (value: string): number | null => {
  const match = value.trim().match(/^(\d{1,5})(?:px)?$/i);
  return match ? Number.parseInt(match[1] ?? '', 10) : null;
};

// Thumbnail selection (#40): tracking pixels (declared ≤2px or tracker
// names) never win, and among usable candidates the largest declared
// image beats the first. Candidates without declared dimensions score 0,
// so ordinary feeds keep first-image behavior.
const firstImg = (baseUrl: string, ...htmls: unknown[]): string | null => {
  const candidates: Array<{ url: string; score: number }> = [];

  const consider = (candidate: string, score: number): void => {
    const url = httpUrl(candidate, baseUrl);
    if (!url || isBadImage(url)) return;
    candidates.push({ url, score });
  };

  for (const html of htmls) {
    if (!html || typeof html !== 'string') continue;
    for (const match of decodeEntities(html).matchAll(/<(?:img|source)\b[^>]*>/gi)) {
      const element = match[0];
      const attr = (name: string): string =>
        element.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1] || '';

      const width = declaredDimension(attr('width'));
      const height = declaredDimension(attr('height'));
      // A declared 1x1 (or any ≤2px side) is a tracking pixel, whatever
      // its URL is called.
      if ((width !== null && width <= 2) || (height !== null && height <= 2)) continue;

      const elementScore =
        width !== null && height !== null ? width * height : width !== null ? width * width : 0;

      consider(attr('src'), elementScore);
      consider(attr('data-src'), elementScore);
      consider(attr('data-original'), elementScore);

      for (const candidate of parseSrcset(attr('srcset') || attr('data-srcset'))) {
        const widthDescriptor = candidate.descriptor.match(/^(\d+)w$/);
        const densityDescriptor = candidate.descriptor.match(/^(\d+(?:\.\d+)?)x$/);
        const score = widthDescriptor
          ? Number(widthDescriptor[1]) ** 2
          : densityDescriptor
            ? Number(densityDescriptor[1]) * 10_000
            : elementScore;
        consider(candidate.url, score);
      }
    }
    if (candidates.length) break;
  }

  let best: { url: string; score: number } | null = null;
  for (const candidate of candidates) {
    if (!best || candidate.score > best.score) best = candidate;
  }
  return best?.url ?? null;
};

const truncate = (value: string, length = MAX_DESC): string => {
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
  'audio',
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
  'iframe',
  'img',
  'ins',
  'kbd',
  'li',
  'main',
  'mark',
  'ol',
  'p',
  'picture',
  'pre',
  'q',
  's',
  'samp',
  'section',
  'small',
  'source',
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
  'video',
];

const ARTICLE_ATTRS: Record<string, string[]> = {
  '*': ['id'],
  a: ['href', 'title'],
  audio: ['src', 'controls', 'preload'],
  iframe: [
    'src',
    'sandbox',
    'loading',
    'referrerpolicy',
    'allow',
    'allowfullscreen',
    'title',
    'width',
    'height',
  ],
  img: [
    'src',
    'srcset',
    'sizes',
    'alt',
    'title',
    'width',
    'height',
    'loading',
    'decoding',
    'referrerpolicy',
  ],
  source: ['srcset', 'sizes', 'media', 'type'],
  time: ['datetime'],
  ol: ['start'],
  th: ['colspan', 'rowspan', 'scope'],
  td: ['colspan', 'rowspan'],
  blockquote: ['cite'],
  q: ['cite'],
  video: ['src', 'controls', 'preload', 'width', 'height', 'poster'],
};

const articleUrl = (
  value: unknown,
  base: string,
  { mailto = false }: { mailto?: boolean } = {},
): string => {
  if (typeof value !== 'string' || !value.trim()) return '';
  const raw = decodeEntities(value).trim();
  if (raw.startsWith('#')) {
    const fragment = [...raw.slice(1)]
      .filter((char) => {
        const code = char.codePointAt(0) || 0;
        return code > 32 && code !== 127;
      })
      .join('');
    return fragment ? `#${fragment}` : '';
  }
  try {
    const url = new URL(raw, base || undefined);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      if (url.hash && base) {
        try {
          const baseUrl = new URL(base);
          if (
            url.origin === baseUrl.origin &&
            url.pathname === baseUrl.pathname &&
            url.search === baseUrl.search
          ) {
            return url.hash;
          }
        } catch {
          // Fall through to the absolute URL.
        }
      }
      return url.href;
    }
    if (mailto && url.protocol === 'mailto:') return url.href;
  } catch {
    // Ignore malformed URLs.
  }
  return '';
};

const escapeAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Opening-tag body that tolerates `>` inside quoted attribute values.
const TAG_BODY = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;

/** Attributes of a tag's opening element; the first occurrence wins. */
function parseAttrs(tag: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const open = tag.match(new RegExp(`^<[a-z][^\\s/>]*(${TAG_BODY})>`, 'i'))?.[1] ?? '';
  const pattern = /([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of open.matchAll(pattern)) {
    const name = (match[1] ?? '').toLowerCase();
    if (!name || attrs.has(name)) continue;
    attrs.set(name, decodeEntities(match[2] ?? match[3] ?? match[4] ?? ''));
  }
  return attrs;
}

function embedPlaceholder(rawUrl: string, base: string): string {
  const url = articleUrl(rawUrl, base);
  if (!url || url.startsWith('#')) return '';
  let host = url;
  try {
    host = new URL(url).hostname;
  } catch {
    // Keep the URL as the label.
  }
  // Never republish a private-host media URL, even as a placeholder link (#74).
  if (isPrivateHost(host)) return '';
  return `<p><a href="${escapeAttr(url)}">${escapeAttr(host)}</a></p>`;
}

function iframeReplacement(tag: string, base: string): string {
  const attrs = parseAttrs(tag);
  const src = attrs.get('src') ?? '';
  // `srcdoc` would let feed markup script the frame directly, so an iframe
  // carrying it is never preserved, even with an allowlisted `src`.
  if (attrs.has('srcdoc')) return embedPlaceholder(src, base);
  const embed = resolveEmbedSrc(src, base);
  if (!embed) return embedPlaceholder(src, base);
  return iframeHtml(embed, {
    title: attrs.get('title'),
    width: attrs.get('width'),
    height: attrs.get('height'),
  });
}

function mediaReplacement(tagName: 'video' | 'audio', tag: string, base: string): string {
  const attrs = parseAttrs(tag);
  const srcAttr = attrs.get('src') ?? '';
  let candidate = srcAttr.trim() ? srcAttr : '';
  if (!candidate) {
    // Mirror the browser layer: without a `src` attribute, preserve the
    // first `<source>` child that resolves to https.
    let firstSource = '';
    for (const match of tag.matchAll(new RegExp(`<source\\b${TAG_BODY}>`, 'gi'))) {
      const sourceSrc = parseAttrs(match[0]).get('src') ?? '';
      if (!firstSource && sourceSrc) firstSource = sourceSrc;
      if (sourceSrc && resolveMediaSrc(sourceSrc, base)) {
        candidate = sourceSrc;
        break;
      }
    }
    if (!candidate) candidate = firstSource;
  }
  const src = resolveMediaSrc(candidate, base);
  if (!src) return embedPlaceholder(candidate, base);
  return mediaHtml(
    tagName,
    src,
    { width: attrs.get('width'), height: attrs.get('height'), poster: attrs.get('poster') },
    base,
  );
}

function replaceEmbeds(content: string, base: string): string {
  const paired = (name: string) =>
    new RegExp(`<${name}\\b${TAG_BODY}>[\\s\\S]*?</${name}\\s*>`, 'gi');
  const single = (name: string) => new RegExp(`<${name}\\b${TAG_BODY}>`, 'gi');
  return content
    .replace(paired('object'), (tag) => embedPlaceholder(parseAttrs(tag).get('data') ?? '', base))
    .replace(single('object'), (tag) => embedPlaceholder(parseAttrs(tag).get('data') ?? '', base))
    .replace(paired('iframe'), (tag) => iframeReplacement(tag, base))
    .replace(single('iframe'), (tag) => iframeReplacement(tag, base))
    .replace(paired('video'), (tag) => mediaReplacement('video', tag, base))
    .replace(single('video'), (tag) => mediaReplacement('video', tag, base))
    .replace(paired('audio'), (tag) => mediaReplacement('audio', tag, base))
    .replace(single('audio'), (tag) => mediaReplacement('audio', tag, base))
    .replace(single('embed'), (tag) => embedPlaceholder(parseAttrs(tag).get('src') ?? '', base));
}

export function sanitizeArticle(content: unknown, base: string): string {
  if (typeof content !== 'string' || !content.trim()) return '';

  return sanitizeHtml(replaceEmbeds(content, base), {
    allowedTags: ARTICLE_TAGS,
    allowedAttributes: ARTICLE_ATTRS,
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: {
      // Backstops: replaceEmbeds already rewrote every embed, so these only
      // fire on markup the regex pass could not see. Re-validate and enforce
      // the same attribute sets instead of trusting the input.
      iframe(tagName, attribs) {
        const embed = resolveEmbedSrc(attribs.src, base);
        if (!embed) return { tagName: 'span', attribs: {} };
        return { tagName, attribs: iframeAttributes(embed, attribs) };
      },
      video(tagName, attribs) {
        const src = resolveMediaSrc(attribs.src, base);
        if (!src) return { tagName: 'span', attribs: {} };
        return { tagName, attribs: mediaAttributes('video', src, attribs, base) };
      },
      audio(tagName, attribs) {
        const src = resolveMediaSrc(attribs.src, base);
        if (!src) return { tagName: 'span', attribs: {} };
        return { tagName, attribs: mediaAttributes('audio', src, attribs, base) };
      },
      a(tagName, attribs) {
        const href = articleUrl(attribs.href, base, { mailto: true });
        const next: Record<string, string> = {};
        if (href) next.href = href;
        if (attribs.title) next.title = attribs.title;
        return { tagName, attribs: next };
      },
      // Demote article headings one level and map main to section so the
      // reader dialog keeps a single h1/main structure (#34).
      h1(_tagName, attribs) {
        return { tagName: 'h2', attribs };
      },
      h2(_tagName, attribs) {
        return { tagName: 'h3', attribs };
      },
      h3(_tagName, attribs) {
        return { tagName: 'h4', attribs };
      },
      h4(_tagName, attribs) {
        return { tagName: 'h5', attribs };
      },
      h5(_tagName, attribs) {
        return { tagName: 'h6', attribs };
      },
      main(_tagName, attribs) {
        return { tagName: 'section', attribs };
      },
      // cite is a URL-bearing attribute: keep only http(s) values,
      // resolved against the post, like href/src (#35).
      blockquote(tagName, attribs) {
        const cite = articleUrl(attribs.cite, base);
        const next: Record<string, string> = {};
        if (cite && !cite.startsWith('#')) next.cite = cite;
        if (attribs.id) next.id = attribs.id;
        return { tagName, attribs: next };
      },
      q(tagName, attribs) {
        const cite = articleUrl(attribs.cite, base);
        const next: Record<string, string> = {};
        if (cite && !cite.startsWith('#')) next.cite = cite;
        if (attribs.id) next.id = attribs.id;
        return { tagName, attribs: next };
      },
      img(tagName, attribs) {
        // Responsive candidates are validated one by one and lazy-load
        // data-* sources are promoted, mirroring the browser layer
        // (#31, #32). transformTags sees the raw attributes, so the
        // data-* values are still available here.
        const { src, srcset } = resolveImageSource(
          {
            src: attribs.src,
            srcset: attribs.srcset,
            dataSrc: attribs['data-src'],
            dataOriginal: attribs['data-original'],
            dataLazySrc: attribs['data-lazy-src'],
            dataSrcset: attribs['data-srcset'],
          },
          (url) => articleUrl(url, base),
        );
        if (!src || isBadImage(src)) return { tagName: 'span', attribs: {} };
        // Declared tracking pixels are not article content (#40).
        const declaredWidth = declaredDimension(attribs.width || '');
        const declaredHeight = declaredDimension(attribs.height || '');
        if (
          (declaredWidth !== null && declaredWidth <= 2) ||
          (declaredHeight !== null && declaredHeight <= 2)
        ) {
          return { tagName: 'span', attribs: {} };
        }
        const next: Record<string, string> = {
          src,
          loading: 'lazy',
          decoding: 'async',
          referrerpolicy: 'no-referrer',
        };
        if (srcset) next.srcset = srcset;
        if (srcset && isValidSizes(attribs.sizes)) next.sizes = attribs.sizes;
        if (attribs.alt) next.alt = attribs.alt;
        if (attribs.title) next.title = attribs.title;
        if (/^\d{1,5}$/.test(attribs.width || '')) next.width = attribs.width;
        if (/^\d{1,5}$/.test(attribs.height || '')) next.height = attribs.height;
        return { tagName, attribs: next };
      },
      source(tagName, attribs) {
        // <source> reaches here only inside <picture>: media elements
        // were already rewritten by replaceEmbeds. Keep validated
        // responsive candidates; drop the element otherwise (#31).
        const srcset = sanitizeSrcset(attribs.srcset || attribs['data-srcset'], (url) =>
          articleUrl(url, base),
        );
        if (!srcset) return { tagName: 'span', attribs: {} };
        const next: Record<string, string> = { srcset };
        if (isValidSizes(attribs.sizes)) next.sizes = attribs.sizes;
        if (isValidMedia(attribs.media)) next.media = attribs.media;
        if (isValidMimeType(attribs.type)) next.type = attribs.type;
        return { tagName, attribs: next };
      },
    },
  }).trim();
}

const parseDate = (value: unknown): string | null => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

// Canonical order (issue #24): date desc (future demoted), blog id asc,
// URL asc. Within one blog the id is constant, so items break ties by URL;
// the cross-blog post sort below supplies real blog ids.
const byNewest = (
  a: { date?: string | null; link?: string },
  b: { date?: string | null; link?: string },
): number => comparePosts({ date: a.date, url: a.link }, { date: b.date, url: b.link });

function imageFromEntry(entry: MinifluxEntry, link: string): string | null {
  for (const enclosure of Array.isArray(entry.enclosures) ? entry.enclosures : []) {
    const url = httpUrl(enclosure.url, link || entry.url || '');
    const type = typeof enclosure.mime_type === 'string' ? enclosure.mime_type : '';
    if (!url) continue;
    if (
      type.startsWith('image/') ||
      (!type && /\.(?:png|jpe?g|gif|webp|avif|svg)(?:[?#]|$)/i.test(url))
    ) {
      const image = cleanImage(url);
      if (image) return image;
    }
  }
  return cleanImage(firstImg(link || entry.url || '', entry.content));
}

const truncateBytes = (value: string, maxBytes: number): string =>
  Buffer.from(value, 'utf8').subarray(0, maxBytes).toString('utf8');

/**
 * Caps entry content before any parsing or sanitizing (#75). Oversized
 * content is truncated (the entry itself is kept) and the truncation is
 * logged with the entry link and both sizes.
 */
function capEntryContent(content: string, link: string): string {
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes <= MAX_ENTRY_CONTENT_BYTES) return content;
  console.log(
    'OVERSIZED ENTRY:',
    link.slice(0, 80),
    `| content ${formatBytes(bytes)} truncated to the ${formatBytes(MAX_ENTRY_CONTENT_BYTES)} cap`,
  );
  return truncateBytes(content, MAX_ENTRY_CONTENT_BYTES);
}

/** Sanitizes capped entry content and guarantees the stored HTML respects the cap (#75). */
function cappedArticleHtml(content: string, link: string): string {
  let stored = sanitizeArticle(content, link);
  if (Buffer.byteLength(stored, 'utf8') > MAX_ENTRY_CONTENT_BYTES) {
    // Sanitizing can add attributes; re-sanitize a truncated copy so the
    // stored markup stays well-formed, then hard-truncate as a last resort
    // (the browser reader sanitizes again before rendering).
    stored = sanitizeArticle(truncateBytes(stored, MAX_ENTRY_CONTENT_BYTES), link);
    if (Buffer.byteLength(stored, 'utf8') > MAX_ENTRY_CONTENT_BYTES) {
      stored = truncateBytes(stored, MAX_ENTRY_CONTENT_BYTES);
    }
  }
  return stored;
}

function normalizeEntry(entry: MinifluxEntry): NormalizedEntry | null {
  const link = httpUrl(entry.url);
  if (!link) return null;

  const rawContent = typeof entry.content === 'string' ? entry.content : '';
  const content = capEntryContent(rawContent, link);
  const date = parseDate(entry.published_at) || parseDate(entry.created_at);

  return {
    title: stripMarkup(entry.title) || '(untitled)',
    link,
    date,
    desc: truncate(stripMarkup(content)),
    image: imageFromEntry({ ...entry, content }, link),
    content: cappedArticleHtml(content, link),
  };
}

type IconDataResult = { kind: 'ok'; buffer: Buffer } | { kind: 'oversized' } | { kind: 'invalid' };

/**
 * Decodes an icon data URI, rejecting oversized payloads by length before
 * any decoding happens (#75): a base64 payload longer than the 64 KiB cap
 * allows is never handed to the decoder.
 */
function classifyIconData(value: unknown): IconDataResult {
  if (typeof value !== 'string') return { kind: 'invalid' };
  const comma = value.indexOf(',');
  if (comma <= 0) return { kind: 'invalid' };

  const metadata = value.slice(0, comma);
  const payload = value.slice(comma + 1);
  try {
    if (/;base64(?:;|$)/i.test(metadata)) {
      if (payload.replace(/\s+/g, '').length > MAX_ICON_BASE64_CHARS) {
        return { kind: 'oversized' };
      }
      const buffer = Buffer.from(payload, 'base64');
      return buffer.length > MAX_ICON_BYTES ? { kind: 'oversized' } : { kind: 'ok', buffer };
    }
    // Percent-encoding expands bytes at most 3x, so anything longer than
    // 3x the cap cannot decode under it.
    if (payload.length > MAX_ICON_BYTES * 3) return { kind: 'oversized' };
    const buffer = Buffer.from(decodeURIComponent(payload), 'utf8');
    return buffer.length > MAX_ICON_BYTES ? { kind: 'oversized' } : { kind: 'ok', buffer };
  } catch {
    return { kind: 'invalid' };
  }
}

function iconExtension(buffer: Buffer): string | null {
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

const ACTIVE_SVG_PATTERN =
  /<script\b|<foreignObject\b|<iframe\b|<object\b|<embed\b|<form\b|\son[a-z]+\s*=|javascript:|vbscript:|data\s*:\s*text\/html/i;

/**
 * SVG icons are served as same-origin files, so active SVG content must never
 * reach disk. Reject icons carrying scriptable markup; benign SVGs are kept
 * byte-for-byte so legitimate artwork is not mangled.
 */
export function sanitizeSvgIcon(buffer: Buffer): Buffer | null {
  const text = buffer.toString('utf8');
  return ACTIVE_SVG_PATTERN.test(text) ? null : buffer;
}

function writeIconFile(
  feed: MinifluxFeed,
  buffer: Buffer,
  extension: string,
  iconsDir: string,
): string {
  mkdirSync(iconsDir, { recursive: true });
  const id = String(feed.id).replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `feed-${id}.${extension}`;
  writeFileSync(join(iconsDir, filename), buffer);
  return `/icons/${filename}`;
}

/** Why a blog does or does not have an icon, for the fetch summary (#8). */
export type IconReason = 'ok' | 'not-found' | 'invalid' | 'oversized' | 'http-error';

export interface IconOutcome {
  icon: string;
  reason: IconReason;
}

/**
 * Fetches one feed icon and reports the outcome reason (#8): a 404 means
 * Miniflux has no icon for the feed, `invalid` covers undecodable data,
 * unknown image types, and active SVGs, `oversized` covers payloads over
 * the 64 KiB cap, and `http-error` covers other request failures. Only
 * `http-error` keeps the per-icon ICON FAIL log line; the rest are counted
 * in the per-account summary instead of failing silently.
 */
export async function fetchIcon(
  serverUrl: string,
  authToken: string,
  feed: MinifluxFeed,
  iconsDir: string = ICONS_DIR,
): Promise<IconOutcome> {
  if (!feed?.id) return { icon: '', reason: 'invalid' };

  try {
    const payload = await withRetry(() =>
      minifluxGet(serverUrl, authToken, `/v1/feeds/${encodeURIComponent(feed.id)}/icon`),
    );
    const data = iconDataFromPayload(payload);
    const decoded = classifyIconData(data);
    if (decoded.kind === 'oversized') return { icon: '', reason: 'oversized' };
    if (decoded.kind !== 'ok') return { icon: '', reason: 'invalid' };
    const buffer = decoded.buffer;

    const extension = iconExtension(buffer);
    if (!extension) return { icon: '', reason: 'invalid' };
    const safeBuffer = extension === 'svg' ? sanitizeSvgIcon(buffer) : buffer;
    if (!safeBuffer) return { icon: '', reason: 'invalid' };
    return { icon: writeIconFile(feed, safeBuffer, extension, iconsDir), reason: 'ok' };
  } catch (error) {
    const status = isHttpError(error) ? error.status : undefined;
    if (status === 404) return { icon: '', reason: 'not-found' };
    console.log(
      'ICON FAIL:',
      String(feed.title || feed.feed_url || feed.id).slice(0, 50),
      '|',
      redactToken(describeError(error), authToken),
    );
    return { icon: '', reason: 'http-error' };
  }
}

/** Per-account icon tally for the fetch summary line (#8). */
export function formatIconSummary(outcomes: IconOutcome[]): string {
  const counts: Record<IconReason, number> = {
    ok: 0,
    'not-found': 0,
    invalid: 0,
    oversized: 0,
    'http-error': 0,
  };
  for (const outcome of outcomes) counts[outcome.reason] += 1;
  return `icons ${counts.ok} (not-found ${counts['not-found']}, invalid ${counts.invalid}, oversized ${counts.oversized}, http-error ${counts['http-error']})`;
}

function urlKey(value: string): string {
  const url = httpUrl(value);
  if (!url) return value;
  try {
    const parsed = new URL(url);
    return parsed.href;
  } catch {
    return url;
  }
}

const siteKeyOf = (value: unknown): string =>
  String(value || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();

function isCommentsFeed(feed: MinifluxFeed | null | undefined): boolean {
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

function describeError(error: unknown): string {
  return redactKnownTokens(describeFetchError(error));
}

async function pool<T, R>(
  list: T[],
  size: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(list.length);
  let index = 0;
  const workers = Math.min(size, list.length);
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (index < list.length) {
        const current = index++;
        out[current] = await fn(list[current], current);
      }
    }),
  );
  return out;
}

function pickPrimaryFeed(group: FeedGroup): MinifluxFeed {
  return [...group.feeds].sort((a, b) => {
    const aComments = isCommentsFeed(a) ? 1 : 0;
    const bComments = isCommentsFeed(b) ? 1 : 0;
    if (aComments !== bComments) return aComments - bComments;

    const aStats = group.stats.get(a.id) || { count: 0, latest: '' };
    const bStats = group.stats.get(b.id) || { count: 0, latest: '' };
    if (aStats.count !== bStats.count) return bStats.count - aStats.count;
    if (aStats.latest !== bStats.latest) return aStats.latest < bStats.latest ? 1 : -1;
    return (a.id || 0) - (b.id || 0);
  })[0]!;
}

function mergeEntry(group: FeedGroup, entry: NormalizedEntry): void {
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

function isMinifluxFeed(value: unknown): value is MinifluxFeed {
  return (
    typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'number'
  );
}

function isMinifluxEntry(value: unknown): value is MinifluxEntry {
  return typeof value === 'object' && value !== null;
}

interface EntriesPage {
  entries: MinifluxEntry[];
  rawCount: number;
  total: number | null;
  malformed: boolean;
}

function entriesPageFromPayload(payload: unknown): EntriesPage {
  if (!payload || typeof payload !== 'object' || !('entries' in payload)) {
    return { entries: [], rawCount: 0, total: null, malformed: true };
  }
  const entries = payload.entries;
  if (!Array.isArray(entries)) {
    return { entries: [], rawCount: 0, total: null, malformed: true };
  }
  const total =
    'total' in payload && typeof payload.total === 'number' && Number.isFinite(payload.total)
      ? payload.total
      : null;
  return {
    entries: entries.filter(isMinifluxEntry),
    rawCount: entries.length,
    total,
    malformed: false,
  };
}

async function fetchFeedEntries(
  serverUrl: string,
  authToken: string,
  feed: MinifluxFeed,
): Promise<{ entries: NormalizedEntry[]; malformed: boolean }> {
  const collected: NormalizedEntry[] = [];
  let rawSeen = 0;
  let offset = 0;

  while (rawSeen < MAX_ITEMS_PER_BLOG) {
    const payload = await withRetry(() =>
      minifluxGet(
        serverUrl,
        authToken,
        `/v1/feeds/${encodeURIComponent(feed.id)}/entries?limit=${ENTRIES_PER_FEED}&offset=${offset}&order=published_at&direction=desc`,
      ),
    );
    const page = entriesPageFromPayload(payload);
    if (page.malformed) return { entries: collected, malformed: true };

    collected.push(
      ...page.entries
        .map(normalizeEntry)
        .filter((entry): entry is NormalizedEntry => entry !== null),
    );
    rawSeen += page.rawCount;
    if (page.rawCount < ENTRIES_PER_FEED) break;
    if (page.total !== null && rawSeen >= page.total) break;
    offset += ENTRIES_PER_FEED;
  }

  return { entries: collected, malformed: false };
}

function iconDataFromPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || !('data' in payload)) return null;
  return payload.data;
}

interface AccountRunStats {
  feeds: number;
  sites: number;
  failedFeeds: number;
  malformedFeeds: number;
  emptySites: number;
  withImage: number;
  articleCount: number;
  articleBytes: number;
}

interface AccountRun extends AccountFetchResult {
  /** Primary feed for each entry in `blogs`, in the same order. */
  iconFeeds: MinifluxFeed[];
  /** Icon outcome per entry in `blogs`, filled by `main` after fetching (#8). */
  iconOutcomes: IconOutcome[];
  stats: AccountRunStats;
}

export async function fetchAccount(config: AccountConfig, serverUrl: string): Promise<AccountRun> {
  const payload = await withRetry(() => minifluxGet(serverUrl, config.token, '/v1/feeds'));
  if (!Array.isArray(payload)) {
    throw new Error(`Account ${config.id} returned a malformed feeds payload (expected an array)`);
  }
  const feeds = payload.filter(isMinifluxFeed);
  let malformedFeeds = payload.length - feeds.length;
  if (malformedFeeds > 0) {
    console.log(
      `MALFORMED FEEDS: ${config.id} | ${malformedFeeds} feed record(s) without a numeric id`,
    );
  }
  if (!feeds.length) {
    throw new Error(
      malformedFeeds > 0
        ? `Account ${config.id} returned a malformed feeds payload (no valid feed records)`
        : `Account ${config.id} returned no feeds`,
    );
  }
  console.log(`account ${config.id}: feeds ${feeds.length}`);

  // Group feeds by site identity (host + normalized site path, #21). A feed
  // without a usable site_url falls back to its feed host alone, matching
  // the host-only grouping such feeds always had.
  const sites = new Map<string, { site: string; feeds: MinifluxFeed[] }>();
  for (const feed of feeds) {
    const identity = siteIdentityOf(feed.site_url);
    const site = identity?.host || hostOf(feed.feed_url);
    if (!site) {
      malformedFeeds += 1;
      console.log(`MALFORMED FEED: ${config.id} feed ${feed.id} | missing site_url and feed_url`);
      continue;
    }
    const key = identity?.key || `${site}/`;
    let entry = sites.get(key);
    if (!entry) {
      entry = { site, feeds: [] };
      sites.set(key, entry);
    }
    entry.feeds.push(feed);
  }

  const tasks: FetchTask[] = [];
  for (const [key, { site, feeds: siteFeeds }] of sites) {
    const primaryFeeds = siteFeeds.filter((feed) => !isCommentsFeed(feed));
    const feedsToFetch = primaryFeeds.length ? primaryFeeds : siteFeeds;
    for (const feed of feedsToFetch) tasks.push({ key, site, feed });
  }

  console.log(`account ${config.id}: sites ${sites.size}  feed requests ${tasks.length}`);

  const results = await pool(
    tasks,
    CONCURRENCY,
    async ({ key, site, feed }): Promise<FetchResult> => {
      try {
        const { entries, malformed } = await fetchFeedEntries(serverUrl, config.token, feed);
        if (malformed) {
          console.log(
            'MALFORMED FEED:',
            config.id,
            String(feed.title || feed.feed_url || feed.id).slice(0, 50),
            '| entries payload is not an entries array',
          );
          return { key, site, feed, entries: [], ok: false, malformed: true };
        }
        return { key, site, feed, entries, ok: true };
      } catch (error) {
        console.log(
          'FAIL:',
          config.id,
          String(feed.title || feed.feed_url || feed.id).slice(0, 50),
          '|',
          redactToken(describeError(error), config.token),
        );
        return { key, site, feed, entries: [], ok: false };
      }
    },
  );

  const groups = new Map<string, FeedGroup>();
  for (const result of results) {
    let group = groups.get(result.key);
    if (!group) {
      group = {
        key: result.key,
        site: result.site,
        feeds: [],
        stats: new Map<number, FeedStats>(),
        entries: new Map<string, NormalizedEntry>(),
      };
      groups.set(result.key, group);
    }
    group.feeds.push(result.feed);
    group.stats.set(result.feed.id, {
      count: result.entries.length,
      latest: result.entries.reduce(
        (latest, entry) => (entry.date && entry.date > latest ? entry.date : latest),
        '',
      ),
    });
    for (const entry of result.entries) mergeEntry(group, entry);
  }

  const siteEntries: SiteEntry[] = [];
  for (const group of groups.values()) {
    const items = [...group.entries.values()].sort(byNewest).slice(0, MAX_ITEMS_PER_BLOG);
    if (!items.length) continue;
    siteEntries.push({ group, primary: pickPrimaryFeed(group), items });
  }

  const records = siteEntries.map(({ group, primary, items }) => {
    const siteUrl =
      httpUrl(primary.site_url) ||
      originOf(primary.feed_url) ||
      originOf(primary.site_url) ||
      `https://${group.site}`;
    const title = stripMarkup(primary.title) || group.site;
    const feedUrl = httpUrl(primary.feed_url) || '';

    return { siteUrl, feedUrl, title, items, feed: primary };
  });

  const posts: FeedSnapshot[] = records.map(({ siteUrl, feedUrl, title, items }) => {
    const latest = items[0]!;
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
      // per-article files under public/articles/<account>/<blog-id>/
      // and is fetched only when an article opens (#69).
      items: items.map(({ title: itemTitle, link, date, desc, image }) => ({
        title: itemTitle,
        link,
        date,
        desc,
        image,
      })),
    };
  });

  const blogRecords = records.map(({ siteUrl, feedUrl, title, feed }) => ({
    blog: { title, siteUrl, feedUrl, icon: '' } satisfies BlogDirectoryEntry,
    feed,
  }));
  blogRecords.sort((a, b) =>
    a.blog.title.localeCompare(b.blog.title, 'en', { sensitivity: 'base' }),
  );
  const blogs = blogRecords.map(({ blog }) => blog);
  const iconFeeds = blogRecords.map(({ feed }) => feed);

  malformedFeeds += results.filter((result) => result.malformed).length;

  if (!posts.length) {
    throw new Error(
      malformedFeeds > 0
        ? `Account ${config.id} returned no entries; ${malformedFeeds} feed(s) were malformed`
        : `Account ${config.id} returned no entries`,
    );
  }

  // Reuse the same stable per-blog IDs as the page so the reader endpoint and
  // the data-blog-id attributes on each row always agree.
  const blogEntries = getBlogEntries({ blogs, posts });
  const blogIdByKey = new Map<string, string>();
  const blogIdByIdentity = new Map<string, string>();
  for (const blog of blogEntries) {
    const identityKey = siteIdentityOf(blog.siteUrl)?.key;
    if (identityKey && !blogIdByIdentity.has(identityKey)) {
      blogIdByIdentity.set(identityKey, blog.id);
    }
    for (const key of [siteKeyOf(blog.siteUrl), siteKeyOf(blog.feedUrl)]) {
      if (key && !blogIdByKey.has(key)) blogIdByKey.set(key, blog.id);
    }
  }

  // Home order is canonical (issue #24) once blog ids are known.
  const blogIdOfPost = (post: FeedSnapshot): string => {
    const identityKey = siteIdentityOf(post.siteUrl)?.key;
    return (
      (identityKey ? blogIdByIdentity.get(identityKey) : undefined) ||
      blogIdByKey.get(siteKeyOf(post.siteUrl)) ||
      blogIdByKey.get(siteKeyOf(post.feedUrl)) ||
      ''
    );
  };
  posts.sort((a, b) =>
    comparePosts(
      { date: a.date, blogId: blogIdOfPost(a), url: a.link },
      { date: b.date, blogId: blogIdOfPost(b), url: b.link },
    ),
  );

  const articles: AccountArticle[] = [];
  let articleCount = 0;
  let articleBytes = 0;
  let accountArticleBytes = 0;

  for (const record of records) {
    const identityKey = siteIdentityOf(record.siteUrl)?.key;
    const id =
      (identityKey ? blogIdByIdentity.get(identityKey) : undefined) ||
      blogIdByKey.get(siteKeyOf(record.siteUrl)) ||
      blogIdByKey.get(siteKeyOf(record.feedUrl));
    if (!id) continue;

    // Items are newest-first, so the budgets drop the oldest bodies first.
    // Dropped articles keep their snapshot row; the reader falls back to the
    // summary and the original link (#75).
    const items: Record<string, string> = {};
    let blogArticleBytes = 0;
    let droppedForBlogBudget = 0;
    let droppedForAccountBudget = 0;
    for (const item of record.items) {
      if (!item.content) continue;
      const key = urlKey(item.link);
      if (!key) continue;
      const bytes = Buffer.byteLength(item.content, 'utf8');
      if (blogArticleBytes + bytes > MAX_BLOG_ARTICLE_BYTES) {
        droppedForBlogBudget += 1;
        continue;
      }
      if (accountArticleBytes + bytes > MAX_ACCOUNT_ARTICLE_BYTES) {
        droppedForAccountBudget += 1;
        continue;
      }
      items[key] = item.content;
      blogArticleBytes += bytes;
      accountArticleBytes += bytes;
      articleCount += 1;
      articleBytes += item.content.length;
    }
    if (droppedForBlogBudget || droppedForAccountBudget) {
      const reasons: string[] = [];
      if (droppedForBlogBudget) {
        reasons.push(
          `${droppedForBlogBudget} over the ${formatBytes(MAX_BLOG_ARTICLE_BYTES)} per-blog budget`,
        );
      }
      if (droppedForAccountBudget) {
        reasons.push(
          `${droppedForAccountBudget} over the ${formatBytes(MAX_ACCOUNT_ARTICLE_BYTES)} account budget`,
        );
      }
      console.log(
        'OVERSIZED ARTICLES:',
        config.id,
        id,
        `| dropped ${droppedForBlogBudget + droppedForAccountBudget} article bodies (${reasons.join('; ')})`,
      );
    }

    articles.push({ blogId: id, items });
  }

  return {
    id: config.id,
    name: config.name,
    blogs,
    posts,
    articles,
    iconFeeds,
    iconOutcomes: [],
    stats: {
      feeds: feeds.length,
      sites: sites.size,
      failedFeeds: results.filter((result) => !result.ok).length,
      malformedFeeds,
      emptySites: groups.size - blogs.length,
      withImage: posts.filter((post) => post.image).length,
      articleCount,
      articleBytes,
    },
  };
}

async function main(): Promise<void> {
  loadEnvFile(ENV_FILE);

  const accounts = parseAccountConfig(process.env);
  knownTokens = accounts.map((account) => account.token);
  const server = normalizeServer(process.env.MINIFLUX_SERVER);
  const defaultId = accounts[0]?.id;
  if (!defaultId) {
    throw new Error('No accounts are configured.');
  }

  const runs = await fetchAccountsSequentially(accounts, (config) => fetchAccount(config, server));

  // Icons are shared because feed IDs are unique on one server. Wipe only
  // after every account fetched, so a failed run keeps the previous icons.
  // Hold the output lock across the icon wipe and the snapshot write so a
  // parallel fetch cannot interleave temp paths or icon files.
  const releaseOutputLock = acquireFetchOutputLock(DATA_DIR);
  let written: { articleFiles: number };
  try {
    rmSync(ICONS_DIR, { recursive: true, force: true });
    const iconCache = new Map<number, Promise<IconOutcome>>();
    const configById = new Map(accounts.map((account) => [account.id, account]));

    for (const run of runs) {
      const config = configById.get(run.id)!;
      const outcomes = await pool(run.iconFeeds, ICON_CONCURRENCY, (feed) => {
        let pending = iconCache.get(feed.id);
        if (!pending) {
          pending = fetchIcon(server, config.token, feed);
          iconCache.set(feed.id, pending);
        }
        return pending;
      });

      run.iconOutcomes = outcomes;
      run.blogs.forEach((blog, index) => {
        blog.icon = outcomes[index]?.icon || '';
      });
    }

    const generatedAt = new Date().toISOString();
    written = writeAccountOutputs(runs, {
      defaultId,
      generatedAt,
      dataDir: DATA_DIR,
      articlesDir: ARTICLES_DIR,
    });
  } finally {
    releaseOutputLock();
  }

  for (const run of runs) {
    console.log(
      `account ${run.id}: blogs ${run.blogs.length}  posts ${run.posts.length}  ${formatIconSummary(run.iconOutcomes)}  failed feeds ${run.stats.failedFeeds}  malformed feeds ${run.stats.malformedFeeds}  empty sites ${run.stats.emptySites}  with image ${run.stats.withImage}`,
    );
    console.log(
      `account ${run.id}: articles ${run.stats.articleCount}  html ${(run.stats.articleBytes / 1048576).toFixed(1)} MB`,
    );
  }

  console.log(
    `accounts: ${runs.length}/${accounts.length}  article files: ${written.articleFiles}`,
  );
  console.log('wrote', ACCOUNTS_OUT);
  console.log('wrote', ARTICLES_DIR);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(describeError(error));
    process.exitCode = 1;
  });
}
