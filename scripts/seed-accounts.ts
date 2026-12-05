#!/usr/bin/env node
/**
 * Writes a small, deterministic demo snapshot to src/data/accounts.json.
 *
 * The real snapshot is fetched from Miniflux with `npm run fetch`. This demo
 * keeps tests, offline development, and cached builds working without
 * committing any feed content. `--if-missing` leaves an existing snapshot
 * alone so a local fetch is not overwritten by predev or build:cached.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AccountSnapshot,
  AccountsSnapshot,
  BlogDirectoryEntry,
  FeedItem,
  FeedSnapshot,
} from '../src/lib/types.ts';

const DATA_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'data',
  'accounts.json'
);
const GENERATED_AT = '2026-12-05T00:00:00.000Z';
const DAY_MS = 86_400_000;

const isoDay = (offset: number): string =>
  new Date(Date.UTC(2026, 11, 5) - offset * DAY_MS).toISOString();

const byNewest = (a: FeedSnapshot, b: FeedSnapshot): number =>
  String(b.date ?? '').localeCompare(String(a.date ?? ''));

const blog = (title: string, host: string): BlogDirectoryEntry => ({
  title,
  siteUrl: `https://${host}/`,
  feedUrl: `https://${host}/feed.xml`,
  icon: '',
});

const items = (
  title: string,
  host: string,
  count: number,
  startOffset: number
): FeedItem[] =>
  Array.from({ length: count }, (_, index) => ({
    title: `${title} #${index + 1}`,
    link: `https://${host}/posts/${index + 1}`,
    date: isoDay(startOffset + index),
    desc: `A short field note from ${title}.`,
    image:
      index < 2 ? `https://images.example/${host}-${index + 1}.jpg` : null,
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
  post(
    entry,
    items(entry.title, `notes${String(index + 1).padStart(2, '0')}.example`, 2, index)
  )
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
  posts: [post(sharedBlog, workSharedItems), post(workNotesBlog, workNoteItems)].sort(
    byNewest
  ),
};

const snapshot: AccountsSnapshot = {
  generatedAt: GENERATED_AT,
  defaultId: 'personal',
  accounts: [personal, work],
};

if (process.argv.includes('--if-missing') && existsSync(DATA_FILE)) {
  console.log('accounts.json already exists; leaving it untouched.');
} else {
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  writeFileSync(DATA_FILE, `${JSON.stringify(snapshot, null, 1)}\n`);
  console.log(`Wrote the demo accounts snapshot to ${DATA_FILE}`);
}
