import type {
  AccountSnapshot,
  AccountsSnapshot,
  BlogDirectoryEntry,
  FeedItem,
  FeedSnapshot,
  Snapshot,
} from './types.ts';
import { isAccountId } from './accounts.ts';
import { safeHttpUrl, safeImageUrl } from './urls.ts';

/**
 * Narrowing guards for the untrusted edges of the build: the generated JSON
 * snapshot, the fetched article file, and (next to the fetch script) Miniflux.
 * Valid data is returned unchanged; anything malformed is dropped or replaced
 * with the same empty fallbacks the renderers already used.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOr(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function compact<T>(values: Array<T | null>): T[] {
  return values.filter((value): value is T => value !== null);
}

function httpUrlOrEmpty(value: unknown): string {
  return safeHttpUrl(value);
}

function imageUrlOrNull(value: unknown): string | null {
  // Images auto-load in visitors' browsers, so private/reserved hosts are
  // dropped here too, not only at fetch time (#74).
  const http = safeImageUrl(value);
  if (http) return http;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !/[\s\\]/.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

function iconUrlOrEmpty(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\/icons\/[A-Za-z0-9._-]+$/.test(trimmed)) return trimmed;
  }
  return safeHttpUrl(value);
}

function readBlog(value: unknown): BlogDirectoryEntry | null {
  if (!isRecord(value)) return null;
  return {
    title: stringOr(value.title),
    siteUrl: httpUrlOrEmpty(value.siteUrl),
    feedUrl: httpUrlOrEmpty(value.feedUrl),
    icon: iconUrlOrEmpty(value.icon),
  };
}

function readItem(value: unknown): FeedItem | null {
  if (!isRecord(value)) return null;
  return {
    title: stringOr(value.title),
    link: httpUrlOrEmpty(value.link),
    date: nullableString(value.date),
    desc: stringOr(value.desc),
    image: imageUrlOrNull(value.image),
  };
}

function readFeed(value: unknown): FeedSnapshot | null {
  if (!isRecord(value)) return null;
  const items = Array.isArray(value.items) ? compact(value.items.map(readItem)) : [];
  return {
    site: stringOr(value.site),
    siteUrl: httpUrlOrEmpty(value.siteUrl),
    feedUrl: httpUrlOrEmpty(value.feedUrl),
    title: stringOr(value.title),
    link: httpUrlOrEmpty(value.link),
    date: nullableString(value.date),
    desc: stringOr(value.desc),
    image: imageUrlOrNull(value.image),
    items,
  };
}

/** Read one account snapshot; a missing or malformed root yields empty fallbacks. */
export function readSnapshot(value: unknown): Snapshot {
  const root = isRecord(value) ? value : {};
  return {
    generatedAt: stringOr(root.generatedAt),
    blogs: Array.isArray(root.blogs) ? compact(root.blogs.map(readBlog)) : [],
    posts: Array.isArray(root.posts) ? compact(root.posts.map(readFeed)) : [],
  };
}

/**
 * Read `src/data/accounts.json`. Malformed accounts are dropped, duplicate IDs
 * keep the first record, and `defaultId` falls back to the first account when
 * it is missing or unknown.
 */
export function readAccounts(value: unknown): AccountsSnapshot {
  const root = isRecord(value) ? value : {};
  const seen = new Set<string>();
  const accounts: AccountSnapshot[] = [];

  if (Array.isArray(root.accounts)) {
    for (const candidate of root.accounts) {
      if (!isRecord(candidate) || !isAccountId(candidate.id)) continue;
      if (seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      accounts.push({
        id: candidate.id,
        name: stringOr(candidate.name) || candidate.id,
        blogs: Array.isArray(candidate.blogs) ? compact(candidate.blogs.map(readBlog)) : [],
        posts: Array.isArray(candidate.posts) ? compact(candidate.posts.map(readFeed)) : [],
      });
    }
  }

  const requested = stringOr(root.defaultId);
  const defaultId = accounts.some((account) => account.id === requested)
    ? requested
    : (accounts[0]?.id ?? '');

  return {
    generatedAt: stringOr(root.generatedAt),
    defaultId,
    accounts,
  };
}

/**
 * Read the accounts snapshot for build configuration. Unlike the page-level
 * guard, a snapshot with no valid accounts is a build error: silently
 * building an empty site that redirects to `/a/undefined/` hides a broken
 * fetch or seed step.
 */
export function requireValidAccounts(value: unknown): AccountsSnapshot {
  const snapshot = readAccounts(value);
  if (!snapshot.accounts.length || !snapshot.defaultId) {
    throw new Error(
      'Invalid src/data/accounts.json: no valid accounts. Run pnpm run fetch or pnpm run seed to regenerate the snapshot.',
    );
  }
  return snapshot;
}

/** Error for a missing generated snapshot, naming the regeneration commands (#14). */
export function accountsSnapshotMissingError(): Error {
  return new Error(
    'Missing generated snapshot src/data/accounts.json. Run pnpm run fetch to generate it from Miniflux, or pnpm run seed for the offline demo fixture.',
  );
}

/**
 * Parse `src/data/accounts.json` text for build configuration. Corrupt JSON
 * is reported as a snapshot problem naming the file and the remedy, instead
 * of surfacing a bare JSON or Vite-internal parse error (#14).
 */
export function loadAccountsSnapshotText(text: string): AccountsSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      'Invalid JSON in src/data/accounts.json: the generated snapshot is corrupt. Regenerate it with pnpm run fetch (live Miniflux data) or pnpm run seed (demo fixture).',
    );
  }
  return requireValidAccounts(parsed);
}

/** Read `/articles/<id>.json`; non-string bodies are dropped, not rendered. */ export function readArticleItems(
  value: unknown,
): Map<string, string> {
  const record = isRecord(value) && isRecord(value.items) ? value.items : {};
  const items = new Map<string, string>();
  for (const [key, entry] of Object.entries(record)) {
    if (typeof entry === 'string') items.set(key, entry);
  }
  return items;
}
