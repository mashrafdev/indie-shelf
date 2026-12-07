import { normalizePath } from './i18n.ts';

/** One Miniflux account as configured for the build. */
export interface AccountConfig {
  id: string;
  name: string;
  token: string;
}

/** The subset of `process.env` that account configuration reads. */
export type AccountEnv = Readonly<Record<string, string | undefined>>;

interface NamedAccount {
  id: string;
  name: string;
}

const ACCOUNT_ID_MAX_LENGTH = 32;
const ACCOUNT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DEFAULT_ACCOUNT_ID = 'default';
const DEFAULT_ACCOUNT_NAME = 'Indie Shelf';

/** True for a lowercase slug between 1 and 32 characters. */
export function isAccountId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= ACCOUNT_ID_MAX_LENGTH &&
    ACCOUNT_ID_PATTERN.test(value)
  );
}

/**
 * Reads `MINIFLUX_ACCOUNTS` (a JSON array) or the single-token fallback.
 * Errors name the failing entry, never its token.
 */
export function parseAccountConfig(env: AccountEnv): AccountConfig[] {
  const raw = env.MINIFLUX_ACCOUNTS?.trim();
  if (!raw) return [singleAccount(env)];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      'MINIFLUX_ACCOUNTS must be valid JSON. Check for trailing commas, unescaped quotes, or a truncated value.',
    );
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('MINIFLUX_ACCOUNTS must be a non-empty JSON array.');
  }

  const seen = new Set<string>();

  return parsed.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new Error(`MINIFLUX_ACCOUNTS[${index}] must be an object.`);
    }

    const id = entry.id;
    if (!isAccountId(id)) {
      throw new Error(`MINIFLUX_ACCOUNTS[${index}] has an invalid account id.`);
    }
    if (seen.has(id)) {
      throw new Error(`MINIFLUX_ACCOUNTS has a duplicate account id: ${id}.`);
    }
    seen.add(id);

    const token = typeof entry.token === 'string' ? entry.token.trim() : '';
    if (!token) {
      throw new Error(`MINIFLUX_ACCOUNTS[${index}] (${id}) needs a non-empty token.`);
    }
    if (hasUnsafeTokenCharacters(token)) {
      throw new Error(
        `MINIFLUX_ACCOUNTS[${index}] (${id}) has a token with whitespace or control characters.`,
      );
    }

    const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : id;

    return { id, name, token };
  });
}

function singleAccount(env: AccountEnv): AccountConfig {
  const token = env.MINIFLUX_TOKEN?.trim();
  if (!token) {
    throw new Error('Set MINIFLUX_ACCOUNTS or MINIFLUX_TOKEN.');
  }
  if (hasUnsafeTokenCharacters(token)) {
    throw new Error('MINIFLUX_TOKEN contains whitespace or control characters.');
  }

  const name = env.MINIFLUX_ACCOUNT_NAME?.trim() || DEFAULT_ACCOUNT_NAME;
  return { id: DEFAULT_ACCOUNT_ID, name, token };
}

function hasUnsafeTokenCharacters(token: string): boolean {
  for (const char of token) {
    const code = char.codePointAt(0) || 0;
    if (code <= 32 || code === 127) return true;
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `/a/<id>/` plus a normalized account-relative path. */
export function accountPath(id: string, path = '/'): string {
  assertAccountId(id);
  return `/a/${id}${normalizePath(path)}`;
}

/** `/a/<id>/blog/<blogId>/` */
export function accountBlogPath(id: string, blogId: string): string {
  assertAccountId(id);
  assertBlogId(blogId);
  return accountPath(id, `/blog/${encodeURIComponent(blogId)}/`);
}

/** `/a/<id>/blogs/` — the server-rendered directory page. */
export function accountDirectoryPath(id: string): string {
  return accountPath(id, '/blogs/');
}

/** `/a/<id>/directory/` — the lazy directory fragment for one account. */
export function accountDirectoryFragmentPath(id: string): string {
  return accountPath(id, '/directory/');
}

/** Hex characters of the SHA-256 article-key hash used in file names (#69). */
export const ARTICLE_HASH_LENGTH = 32;

/**
 * Hash of one article key (its full URL, fragment included so
 * fragment-distinct posts stay distinct). The build computes the same
 * digest with node:crypto; both truncate to ARTICLE_HASH_LENGTH.
 */
export async function articleKeyHash(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, ARTICLE_HASH_LENGTH);
}

/** `/articles/<id>/<blogId>/<hash>.json` — one file per article (#69). */
export function articlePath(id: string, blogId: string, hash: string): string {
  assertAccountId(id);
  assertBlogId(blogId);
  if (!new RegExp(`^[0-9a-f]{${ARTICLE_HASH_LENGTH}}$`).test(hash)) {
    throw new Error('Invalid article hash.');
  }
  return `/articles/${id}/${encodeURIComponent(blogId)}/${hash}.json`;
}

function assertAccountId(id: string): void {
  if (!isAccountId(id)) {
    throw new Error(`Invalid account id: ${id}`);
  }
}

function assertBlogId(id: string): void {
  if (typeof id !== 'string' || !id) {
    throw new Error('Invalid blog id.');
  }
}

export function getAccount<T extends NamedAccount>(
  snapshot: { accounts: T[] },
  id: string,
): T | null {
  return snapshot.accounts.find((account) => account.id === id) ?? null;
}

export function defaultAccount<T extends NamedAccount>(snapshot: {
  defaultId?: string;
  accounts: T[];
}): T | null {
  const preferred = snapshot.defaultId
    ? snapshot.accounts.find((account) => account.id === snapshot.defaultId)
    : undefined;

  return preferred ?? snapshot.accounts[0] ?? null;
}

export function accountSummaries(snapshot: {
  accounts: NamedAccount[];
}): { id: string; name: string }[] {
  return snapshot.accounts.map(({ id, name }) => ({ id, name }));
}

/**
 * Where the account switcher points for one target account (issue #18):
 * the same blog in the target account when that blog id exists there,
 * otherwise the target account's home.
 */
export function accountSwitchPath(
  targetId: string,
  blogId: string | null | undefined,
  blogIdsByAccount: Readonly<Record<string, readonly string[]>> | undefined,
): string {
  if (blogId && blogIdsByAccount?.[targetId]?.includes(blogId)) {
    return accountBlogPath(targetId, blogId);
  }
  return accountPath(targetId);
}
