/**
 * Domain contracts for the Miniflux snapshot and the row models the pages and
 * islands render. These describe the data the fetch script writes; no runtime
 * code lives here.
 */

import type { Locale } from './i18n.ts';

export interface FeedItem {
  title: string;
  link: string;
  /** ISO timestamp from the feed, or null when the entry has no usable date. */
  date: string | null;
  desc: string;
  /** Absolute image URL, or null when the entry has no usable image. */
  image: string | null;
}

export interface FeedSnapshot {
  site: string;
  siteUrl: string;
  feedUrl: string;
  title: string;
  link: string;
  date: string | null;
  desc: string;
  image: string | null;
  items: FeedItem[];
}

export interface BlogDirectoryEntry {
  title: string;
  siteUrl: string;
  feedUrl: string;
  icon: string;
}

/** One account's blog and post snapshot. */
export interface Snapshot {
  generatedAt: string;
  blogs: BlogDirectoryEntry[];
  posts: FeedSnapshot[];
}

/**
 * Input accepted by the helpers. Cached snapshots written before `blogs`
 * existed may omit fields; the helpers fall back instead of throwing.
 */
export interface SnapshotInput {
  generatedAt?: string;
  blogs?: BlogDirectoryEntry[];
  posts?: FeedSnapshot[];
}

/** Account metadata shown by the switcher and page titles. */
export interface AccountSummary {
  id: string;
  name: string;
}

/** One account in the generated `src/data/accounts.json` snapshot. */
export interface AccountSnapshot extends AccountSummary {
  blogs: BlogDirectoryEntry[];
  posts: FeedSnapshot[];
}

/** Shape written to `src/data/accounts.json` by the fetch and seed scripts. */
export interface AccountsSnapshot {
  generatedAt: string;
  defaultId: string;
  accounts: AccountSnapshot[];
}

/** A site after grouping feeds and computing its stable ID and badges. */
export interface Blog {
  id: string;
  title: string;
  siteUrl: string;
  feedUrl: string;
  icon: string;
  host: string;
  showHost: boolean;
  latestDate: string;
  todayCount: number;
}

export interface BlogIndex {
  byId: Map<string, Blog>;
  idForPost(post: FeedSnapshot | null | undefined): string;
}

export interface RowBase {
  blogId: string;
  title: string;
  postUrl: string;
  date: string | null;
  dateLabel: string;
  desc: string;
  imageUrl: string;
  isLcp: boolean;
}

/** Home-page row model from `preparePosts`. Never carries feed `items`. */
export interface PreparedPost extends RowBase {
  siteHref: string;
  /** Blog host, part of the latest-search key (issue #25). */
  host: string;
  sourceName: string;
  sourceInitial: string;
  sourceIcon: string;
}

/** Blog-page row model from `prepareBlogItems`. */
export interface PreparedBlogItem extends RowBase {
  date: string;
}

/** Blog rows gain the source fields the shared row component renders. */
export interface BlogRow extends PreparedBlogItem {
  siteHref: string;
  sourceName: string;
  sourceInitial: string;
  sourceIcon: string;
}

export type PostRowModel = PreparedPost | BlogRow;

export interface PageModel {
  title: string;
  posts: PreparedPost[];
  blogs: Blog[];
  description: string;
  generatedLabel: string;
}

export interface HighlightPart {
  text: string;
  match: boolean;
}

/** One stored article body per file, fetched only when opened (#69). */
export interface ArticleFile {
  html: string;
}

export type IconName =
  | 'shelf'
  | 'book'
  | 'menu'
  | 'sun'
  | 'moon'
  | 'search'
  | 'close'
  | 'arrow-up-right'
  | 'globe'
  | 'back'
  | 'layers'
  | 'chevron';

export interface AppBarProps {
  generatedLabel: string;
  locale: Locale;
  /** Locale-neutral path for the current page, such as `/a/work/blog/example/`. */
  path: string;
  account: AccountSummary;
  accounts: AccountSummary[];
  /** Current blog id on blog pages, so the switcher can keep shared-blog context (#18). */
  blogId?: string | null;
  /** Blog ids per account id, for shared-blog switch targets (#18). */
  blogIdsByAccount?: Readonly<Record<string, readonly string[]>>;
}

export interface BlogListProps {
  blogs: Blog[];
  locale: Locale;
  selectedId?: string | null;
  account: AccountSummary;
}

export interface BlogSidebarProps {
  blogs: Blog[];
  locale: Locale;
  selectedId?: string | null;
  account: AccountSummary;
  /**
   * `shell` ships only the sidebar frame and lazy-loads the shared
   * directory fragment; `full` server-renders the list (directory page).
   */
  variant?: 'shell' | 'full';
}

export interface DirectoryViewProps {
  locale: Locale;
  account: AccountSummary;
  blogCount: number;
}

export interface BlogViewProps {
  blog: Blog;
  rows: BlogRow[];
  locale: Locale;
  account: AccountSummary;
}

export interface IconProps {
  name: IconName;
  class?: string;
  strokeWidth?: number;
}

export interface SearchFieldProps {
  id: string;
  label: string;
  placeholder: string;
  controls: string;
  name?: string;
  compact?: boolean;
  class?: string;
}

export interface SiteFooterProps {
  generatedLabel: string;
  locale: Locale;
}

export interface BaseLayoutProps {
  title: string;
  description: string;
  locale: Locale;
  /** Locale-neutral path for the current page, such as `/a/work/blog/example/`. */
  path: string;
  /** Absolute share-card image URL; defaults to the site fallback (#42). */
  ogImage?: string;
  /** Pre-serialized JSON-LD (already `<`-escaped) for this page (#42). */
  jsonLd?: string;
}

export interface LatestViewProps {
  posts: PreparedPost[];
  locale: Locale;
}

export interface ArticleReaderProps {
  locale: Locale;
  account: AccountSummary;
}

export interface PostRowProps {
  post: PostRowModel;
  variant?: 'latest' | 'blog';
  locale: Locale;
}
