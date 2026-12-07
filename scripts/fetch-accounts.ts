/**
 * Multi-account fetch orchestration. Kept separate from the Miniflux client so
 * the sequential fetch policy and the output tree can be unit-tested with fake
 * accounts and no network access.
 */
import { createHash } from 'node:crypto';
import {
  closeSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ARTICLE_HASH_LENGTH, type AccountConfig } from '../src/lib/accounts.ts';
import type { BlogDirectoryEntry, FeedSnapshot } from '../src/lib/types.ts';

/** Per-article file name hash (#69); the browser computes the same digest. */
export function articleFileHash(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex').slice(0, ARTICLE_HASH_LENGTH);
}

export interface AccountArticle {
  blogId: string;
  items: Record<string, string>;
}

export interface AccountFetchResult {
  id: string;
  name: string;
  blogs: BlogDirectoryEntry[];
  posts: FeedSnapshot[];
  articles: AccountArticle[];
}

export interface WriteAccountOptions {
  defaultId: string;
  generatedAt: string;
  dataDir: string;
  articlesDir: string;
}

export interface WriteAccountResult {
  articleFiles: number;
}

export interface FetchOutputLockOptions {
  timeoutMs?: number;
  pollMs?: number;
}

const heldLocks = new Map<string, number>();

/**
 * Serialize fetch output mutation across processes. Two fetches racing on the
 * shared article/icon trees could otherwise rename each other's temp paths.
 * The lock is re-entrant within one process so `main` can hold it across the
 * icon wipe while `writeAccountOutputs` also takes it.
 */
export function acquireFetchOutputLock(
  dataDir: string,
  { timeoutMs = 120_000, pollMs = 50 }: FetchOutputLockOptions = {},
): () => void {
  mkdirSync(dataDir, { recursive: true });
  const lockPath = resolve(join(dataDir, '.fetch-output.lock'));
  const held = heldLocks.get(lockPath) || 0;
  if (held > 0) {
    heldLocks.set(lockPath, held + 1);
    return () => {
      const count = (heldLocks.get(lockPath) || 1) - 1;
      if (count <= 0) heldLocks.delete(lockPath);
      else heldLocks.set(lockPath, count);
    };
  }

  const started = Date.now();
  for (;;) {
    try {
      const fd = openSync(lockPath, 'wx');
      writeSync(fd, String(process.pid));
      heldLocks.set(lockPath, 1);
      return () => {
        heldLocks.delete(lockPath);
        try {
          closeSync(fd);
        } catch {
          // Already closed.
        }
        try {
          unlinkSync(lockPath);
        } catch {
          // Already removed.
        }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      try {
        const age = Date.now() - statSync(lockPath).mtimeMs;
        if (age > 10 * 60_000) {
          unlinkSync(lockPath);
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - started > timeoutMs) {
        throw new Error(
          'Timed out waiting for the fetch output lock; another fetch may be running.',
          { cause: error },
        );
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, pollMs);
    }
  }
}

/**
 * Fetches accounts one at a time, in configuration order. A default-account
 * failure rejects; a secondary failure is logged and omitted.
 */
export async function fetchAccountsSequentially<T extends AccountFetchResult>(
  accounts: AccountConfig[],
  fetchAccount: (account: AccountConfig) => Promise<T>,
  log: (message: string) => void = (message) => console.log(message),
): Promise<T[]> {
  const [defaultConfig] = accounts;
  if (!defaultConfig) {
    throw new Error('No accounts are configured.');
  }

  const results: T[] = [];
  let defaultFailure: string | null = null;

  for (const account of accounts) {
    try {
      const result = await fetchAccount(account);
      if (!result.posts.length) {
        throw new Error('no entries found');
      }
      results.push(result);
    } catch (error) {
      // The raw error is never rethrown or attached as a cause: its cause
      // chain can carry the Miniflux token (#1). Only the redacted summary
      // leaves this scope.
      const message = redactTokens(describeError(error), accounts);
      if (account.id === defaultConfig.id) {
        defaultFailure = message;
        break;
      }
      log(`ACCOUNT FAIL: ${account.id} | ${message}`);
    }
  }

  if (defaultFailure !== null) {
    throw new Error(`Default account ${defaultConfig.id} failed: ${defaultFailure}`, {
      cause: new Error(defaultFailure),
    });
  }

  return results;
}

/**
 * Writes the namespaced article tree and `accounts.json`. Article files are
 * built in a sibling temp directory and swapped in, so a failure leaves the
 * previous deployment untouched.
 */
export function writeAccountOutputs(
  results: AccountFetchResult[],
  options: WriteAccountOptions,
): WriteAccountResult {
  const defaultRun = results.find((result) => result.id === options.defaultId);
  if (!defaultRun) {
    throw new Error(`Default account ${options.defaultId} is missing from the fetch results.`);
  }

  const release = acquireFetchOutputLock(options.dataDir);
  try {
    const tmpDir = `${options.articlesDir}.tmp-${process.pid}-${Date.now()}`;
    rmSync(tmpDir, { recursive: true, force: true });
    mkdirSync(tmpDir, { recursive: true });

    let articleFiles = 0;

    for (const result of results) {
      const accountDir = join(tmpDir, result.id);
      mkdirSync(accountDir, { recursive: true });

      // One file per article (#69): the reader fetches only the opened
      // article instead of the blog's whole archive.
      for (const article of result.articles) {
        for (const [key, html] of Object.entries(article.items)) {
          writeJsonAtomic(join(accountDir, article.blogId, `${articleFileHash(key)}.json`), {
            html,
          });
          articleFiles += 1;
        }
      }
    }

    rmSync(options.articlesDir, { recursive: true, force: true });
    renameSync(tmpDir, options.articlesDir);

    writeJsonAtomic(join(options.dataDir, 'accounts.json'), {
      generatedAt: options.generatedAt,
      defaultId: options.defaultId,
      accounts: results.map(({ id, name, blogs, posts }) => ({
        id,
        name,
        blogs,
        posts,
      })),
    });

    return { articleFiles };
  } finally {
    release();
  }
}

function writeJsonAtomic(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(value, null, 1));
  renameSync(tmp, file);
}

const NETWORK_CODE_LABELS: Record<string, string> = {
  ECONNREFUSED: 'connection refused',
  ECONNRESET: 'connection reset',
  ECONNABORTED: 'connection aborted',
  ETIMEDOUT: 'connection timed out',
  ENOTFOUND: 'DNS lookup failed (host not found)',
  EAI_AGAIN: 'DNS lookup failed (temporary failure)',
  EPIPE: 'broken pipe',
  EHOSTUNREACH: 'host unreachable',
  ENETUNREACH: 'network unreachable',
  UND_ERR_CONNECT_TIMEOUT: 'connection timed out',
  UND_ERR_HEADERS_TIMEOUT: 'timed out waiting for response headers',
  UND_ERR_BODY_TIMEOUT: 'timed out reading the response body',
  UND_ERR_SOCKET: 'socket error',
  ERR_SSL_WRONG_VERSION_NUMBER: 'TLS error (wrong SSL version)',
  CERT_HAS_EXPIRED: 'TLS certificate expired',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'TLS certificate verification failed',
  SELF_SIGNED_CERT_IN_CHAIN: 'TLS certificate verification failed',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'TLS certificate verification failed',
  ERR_TLS_CERT_ALTNAME_INVALID: 'TLS certificate name mismatch',
};

/** Human label for a Node/undici network error code, e.g. `connection refused (ECONNREFUSED)`. */
export function networkCodeLabel(code: string): string {
  const label =
    NETWORK_CODE_LABELS[code] ??
    (code.startsWith('ERR_SSL') || code.startsWith('ERR_TLS') ? 'TLS error' : 'network error');
  return `${label} (${code})`;
}

function errorCodeOf(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  return undefined;
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

/**
 * One-line, operator-facing description of a fetch failure (#12). Timeouts
 * and network causes are named by kind (`timeout`, `connection refused
 * (ECONNREFUSED)`) instead of surfacing undici's generic `fetch failed` or
 * `This operation was aborted` as the headline. Callers redact tokens from
 * the result before printing; this helper never sees them.
 */
export function describeFetchError(error: unknown): string {
  if (!error) return 'unknown error';

  const chain: unknown[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && !seen.has(current); depth++) {
    seen.add(current);
    chain.push(current);
    current = current instanceof Error ? current.cause : undefined;
  }

  const timeout = chain.find(isTimeoutError);
  if (timeout instanceof Error) {
    // Prefer a specific timeout message (it names the target and limit);
    // replace the platform's generic abort text with the plain kind.
    return /timed out|timeout/i.test(timeout.message) && timeout.message.length > 'timeout'.length
      ? timeout.message.replace(/\s+/g, ' ').slice(0, 320)
      : 'timeout';
  }

  const parts: string[] = [];
  for (const entry of chain) {
    if (entry instanceof Error) {
      const code = errorCodeOf(entry) ?? errorCodeOf(entry.cause);
      if (entry.message && entry.message !== 'fetch failed') parts.push(entry.message);
      if (code) parts.push(networkCodeLabel(code));
    } else if (entry != null) {
      parts.push(String(entry));
    }
  }
  if (!parts.length) parts.push('network request failed');

  const deduped = parts.filter((part, index) => part && part !== parts[index - 1]);
  return deduped.join(' caused by: ').replace(/\s+/g, ' ').slice(0, 320);
}

function describeError(error: unknown): string {
  return describeFetchError(error);
}

function redactTokens(message: string, accounts: AccountConfig[]): string {
  let redacted = message;
  for (const account of accounts) {
    if (account.token) {
      redacted = redacted.split(account.token).join('[redacted]');
      redacted = redacted.split(encodeURIComponent(account.token)).join('[redacted]');
    }
  }
  return redacted;
}
