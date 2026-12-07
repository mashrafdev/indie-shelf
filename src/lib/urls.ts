export function safeHttpUrl(value: unknown, base = ''): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), base || undefined);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export function siteKeyOf(value: unknown): string {
  return String(value || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();
}

export function hostOf(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    return new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

/** Lowercase; any run of non-[a-z0-9] becomes '-'; '-' is trimmed from both ends. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface SiteIdentity {
  /** Lowercase hostname with a leading `www.` removed, as in `hostOf`. */
  host: string;
  /** Normalized path: '/' for the root, else '/seg/seg' with decoded segments. */
  path: string;
  /** Normalized site URL (`https://host/path`), the hash input for ID suffixes. */
  url: string;
  /** Grouping key: host + normalized path. */
  key: string;
  hostSlug: string;
  /** Slugified path segments joined with '-'; '' for the root or an unslugifiable path. */
  pathSlug: string;
}

const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

/**
 * The identity of a blog site: host + normalized path of its site URL
 * (issue #21). Normalization lowercases the host, collapses duplicate
 * slashes, drops the trailing slash (the root stays '/'), percent-decodes
 * segments, and ignores scheme, query, and fragment. Path case is kept:
 * '/Alice' and '/alice' are distinct sites whose slugs collide.
 */
export function siteIdentityOf(value: unknown): SiteIdentity | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  if (!host) return null;

  const segments = parsed.pathname.split('/').filter(Boolean).map(decodeSegment);
  const path = segments.length ? `/${segments.join('/')}` : '/';

  return {
    host,
    path,
    url: `https://${host}${path}`,
    key: `${host}${path}`,
    hostSlug: slugify(host),
    pathSlug: segments.map(slugify).filter(Boolean).join('-'),
  };
}

export function urlKey(value: unknown, base = ''): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, base || undefined);
    return url.href;
  } catch {
    return value;
  }
}
