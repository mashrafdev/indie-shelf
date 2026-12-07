/**
 * Multi-account fetch orchestration. Kept separate from the Miniflux client so
 * the sequential fetch policy and the output tree can be unit-tested with fake
 * accounts and no network access.
 */
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AccountConfig } from '../src/lib/accounts.ts';
import type { BlogDirectoryEntry, FeedSnapshot } from '../src/lib/types.ts';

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

  for (const account of accounts) {
    try {
      const result = await fetchAccount(account);
      if (!result.posts.length) {
        throw new Error('no entries found');
      }
      results.push(result);
    } catch (error) {
      const message = redactTokens(describeError(error), accounts);
      if (account.id === defaultConfig.id) {
        throw new Error(`Default account ${account.id} failed: ${message}`);
      }
      log(`ACCOUNT FAIL: ${account.id} | ${message}`);
    }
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

  const tmpDir = `${options.articlesDir}.tmp`;
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });

  let articleFiles = 0;

  for (const result of results) {
    const accountDir = join(tmpDir, result.id);
    mkdirSync(accountDir, { recursive: true });

    for (const article of result.articles) {
      writeJsonAtomic(join(accountDir, `${article.blogId}.json`), {
        items: article.items,
      });
      articleFiles += 1;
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
}

function writeJsonAtomic(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 1));
  renameSync(tmp, file);
}

function describeError(error: unknown): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;

  for (let depth = 0; depth < 5 && current && !seen.has(current); depth++) {
    seen.add(current);
    if (current instanceof Error) {
      parts.push(current.message);
      const code =
        current.cause && typeof current.cause === 'object' && 'code' in current.cause
          ? current.cause.code
          : undefined;
      if (typeof code === 'string' && code) parts.push(code);
      current = current.cause;
    } else {
      parts.push(String(current));
      break;
    }
  }

  return parts.filter(Boolean).join(' caused by: ').replace(/\s+/g, ' ').slice(0, 320);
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
