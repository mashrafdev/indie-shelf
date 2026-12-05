import type {
  BlogDirectoryEntry,
  FeedItem,
  FeedSnapshot,
  Snapshot,
} from './types.ts';

/**
 * Narrowing guards for the untrusted edges of the build: the committed JSON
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

function readBlog(value: unknown): BlogDirectoryEntry | null {
  if (!isRecord(value)) return null;
  return {
    title: stringOr(value.title),
    siteUrl: stringOr(value.siteUrl),
    feedUrl: stringOr(value.feedUrl),
    icon: stringOr(value.icon),
  };
}

function readItem(value: unknown): FeedItem | null {
  if (!isRecord(value)) return null;
  return {
    title: stringOr(value.title),
    link: stringOr(value.link),
    date: nullableString(value.date),
    desc: stringOr(value.desc),
    image: nullableString(value.image),
  };
}

function readFeed(value: unknown): FeedSnapshot | null {
  if (!isRecord(value)) return null;
  const items = Array.isArray(value.items)
    ? compact(value.items.map(readItem))
    : [];
  return {
    site: stringOr(value.site),
    siteUrl: stringOr(value.siteUrl),
    feedUrl: stringOr(value.feedUrl),
    title: stringOr(value.title),
    link: stringOr(value.link),
    date: nullableString(value.date),
    desc: stringOr(value.desc),
    image: nullableString(value.image),
    items,
  };
}

/** Read `src/data/posts.json`; a missing or malformed root yields an empty snapshot. */
export function readSnapshot(value: unknown): Snapshot {
  const root = isRecord(value) ? value : {};
  return {
    generatedAt: stringOr(root.generatedAt),
    blogs: Array.isArray(root.blogs) ? compact(root.blogs.map(readBlog)) : [],
    posts: Array.isArray(root.posts) ? compact(root.posts.map(readFeed)) : [],
  };
}

/** Read `/articles/<id>.json`; non-string bodies are dropped, not rendered. */
export function readArticleItems(value: unknown): Map<string, string> {
  const record = isRecord(value) && isRecord(value.items) ? value.items : {};
  const items = new Map<string, string>();
  for (const [key, entry] of Object.entries(record)) {
    if (typeof entry === 'string') items.set(key, entry);
  }
  return items;
}
