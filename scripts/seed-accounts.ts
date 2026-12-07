#!/usr/bin/env node
/**
 * Writes a small, deterministic demo snapshot to src/data/accounts.json.
 *
 * The real snapshot is fetched from Miniflux with `pnpm run fetch`. This demo
 * keeps tests, offline development, and cached builds working without
 * committing any feed content. `--if-missing` leaves an existing snapshot
 * alone so a local fetch is not overwritten by predev or build:cached.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AccountSnapshot,
  AccountsSnapshot,
  BlogDirectoryEntry,
  FeedItem,
  FeedSnapshot,
} from '../src/lib/types.ts';

// The snapshot path can be overridden for tests; production runs always use
// the generated src/data/accounts.json.
const DATA_FILE =
  process.env.INDIE_SHELF_SNAPSHOT_FILE ||
  join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'accounts.json');
const GENERATED_AT = '2026-12-05T00:00:00.000Z';
const SEED_ACCOUNT_IDS = ['personal', 'work'];
const DAY_MS = 86_400_000;

const isoDay = (offset: number): string =>
  new Date(Date.UTC(2026, 11, 5) - offset * DAY_MS).toISOString();

const byNewest = (a: FeedSnapshot, b: FeedSnapshot): number => {
  const byDate = String(b.date ?? '').localeCompare(String(a.date ?? ''));
  if (byDate !== 0) return byDate;
  const byBlog = a.siteUrl.localeCompare(b.siteUrl);
  return byBlog !== 0 ? byBlog : a.link.localeCompare(b.link);
};

const blog = (title: string, host: string): BlogDirectoryEntry => ({
  title,
  siteUrl: `https://${host}/`,
  feedUrl: `https://${host}/feed.xml`,
  icon: '',
});

const items = (title: string, host: string, count: number, startOffset: number): FeedItem[] =>
  Array.from({ length: count }, (_, index) => ({
    title: `${title} #${index + 1}`,
    link: `https://${host}/posts/${index + 1}`,
    date: isoDay(startOffset + index),
    desc: `A short field note from ${title}.`,
    image: index < 2 ? `https://images.example/${host}-${index + 1}.jpg` : null,
  }));

const post = (entry: BlogDirectoryEntry, entryItems: FeedItem[]): FeedSnapshot => {
  const first = entryItems[0];
  if (!first) throw new Error(`Demo blog ${entry.title} needs at least one item.`);

  return {
    site: entry.title,
    siteUrl: entry.siteUrl,
    feedUrl: entry.feedUrl,
    title: first.title,
    link: first.link,
    date: first.date,
    desc: first.desc,
    image: first.image,
    items: entryItems,
  };
};

const fieldNotes = Array.from({ length: 39 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  return blog(`Field Notes ${number}`, `notes${number}.example`);
});
const sharedBlog = blog('Shared Journal', 'shared.example');
const workNotesBlog = blog('Work Notes', 'work-notes.example');

const fieldNotePosts = fieldNotes.map((entry, index) =>
  post(entry, items(entry.title, `notes${String(index + 1).padStart(2, '0')}.example`, 2, index)),
);
const sharedItems = items(sharedBlog.title, 'shared.example', 4, 1);
const workSharedItems = sharedItems.slice(0, 2);
const workNoteItems = items(workNotesBlog.title, 'work-notes.example', 2, 20);

const personal: AccountSnapshot = {
  id: 'personal',
  name: 'Personal',
  blogs: [...fieldNotes, sharedBlog],
  posts: [...fieldNotePosts, post(sharedBlog, sharedItems)].sort(byNewest),
};

const work: AccountSnapshot = {
  id: 'work',
  name: 'Work',
  blogs: [sharedBlog, workNotesBlog],
  posts: [post(sharedBlog, workSharedItems), post(workNotesBlog, workNoteItems)].sort(byNewest),
};

const snapshot: AccountsSnapshot = {
  generatedAt: GENERATED_AT,
  defaultId: 'personal',
  accounts: [personal, work],
};

/**
 * True only for the demo fixture this script writes: the fixed generatedAt
 * stamp plus the demo account ids. A fetched snapshot that happens to reuse
 * the demo ids has a live timestamp and does not count (#10).
 */
export function isSeedSnapshot(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.generatedAt !== GENERATED_AT || record.defaultId !== 'personal') return false;
  if (!Array.isArray(record.accounts)) return false;
  const ids = record.accounts.map((account) =>
    typeof account === 'object' && account !== null && 'id' in account
      ? (account as { id?: unknown }).id
      : undefined,
  );
  return ids.length === SEED_ACCOUNT_IDS.length && ids.every((id, i) => id === SEED_ACCOUNT_IDS[i]);
}

function describeExistingSnapshot(text: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return 'unreadable/corrupt content';
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return 'unreadable/corrupt content';
  }
  const record = parsed as Record<string, unknown>;
  const ids = Array.isArray(record.accounts)
    ? record.accounts
        .map((account) =>
          typeof account === 'object' && account !== null && 'id' in account
            ? String((account as { id?: unknown }).id ?? '')
            : '',
        )
        .filter(Boolean)
    : [];
  const generatedAt = typeof record.generatedAt === 'string' ? record.generatedAt : '';
  const accounts = ids.length ? `accounts ${ids.join(', ')}` : 'no accounts';
  return generatedAt ? `${accounts}, generated ${generatedAt}` : accounts;
}

/**
 * The warning printed when seeding replaces a snapshot that is not already
 * the demo fixture (#10), or null when seeding is a no-op replacement
 * (missing file or the fixture itself). Seeding still proceeds: test entry
 * points depend on it, so this warns loudly instead of failing.
 */
export function seedOverwriteWarning(existingText: string | null, file: string): string | null {
  if (existingText === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(existingText);
  } catch {
    parsed = undefined;
  }
  if (parsed !== undefined && isSeedSnapshot(parsed)) return null;
  return `WARNING: overwriting the existing snapshot at ${file} (${describeExistingSnapshot(existingText)}) with the demo fixture. Run pnpm run fetch to restore live content.`;
}

function main(): void {
  if (process.argv.includes('--if-missing') && existsSync(DATA_FILE)) {
    console.log('accounts.json already exists; leaving it untouched.');
    return;
  }

  if (existsSync(DATA_FILE)) {
    let existingText: string | null;
    try {
      existingText = readFileSync(DATA_FILE, 'utf8');
    } catch {
      existingText = null;
    }
    const warning = seedOverwriteWarning(existingText, DATA_FILE);
    if (warning) console.warn(warning);
  }

  mkdirSync(dirname(DATA_FILE), { recursive: true });
  writeFileSync(DATA_FILE, `${JSON.stringify(snapshot, null, 1)}\n`);
  console.log(`Wrote the demo accounts snapshot to ${DATA_FILE}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
