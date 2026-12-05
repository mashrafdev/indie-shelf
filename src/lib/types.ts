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

/** Shape written to `src/data/posts.json` by `scripts/fetch-feeds.ts`. */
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
  posts: PreparedPost[];
  blogs: Blog[];
  description: string;
  generatedLabel: string;
}

export interface HighlightPart {
  text: string;
  match: boolean;
}

/** Stored article bodies, keyed by URL without the hash. */
export interface ArticleFile {
  items: Record<string, string>;
}

export type IconName =
  | 'book'
  | 'menu'
  | 'sun'
  | 'moon'
  | 'search'
  | 'close'
  | 'arrow-up-right'
  | 'globe'
  | 'back';

export interface AppBarProps {
  generatedLabel: string;
  locale: Locale;
  /** Locale-neutral path for the current page, such as `/blog/example/`. */
  path: string;
}

export interface BlogSidebarProps {
  blogs: Blog[];
  locale: Locale;
  selectedId?: string | null;
}

export interface BlogViewProps {
  blog: Blog;
  rows: BlogRow[];
  locale: Locale;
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
  /** Locale-neutral path for the current page, such as `/blog/example/`. */
  path: string;
}

export interface LatestViewProps {
  posts: PreparedPost[];
  locale: Locale;
}

export interface ArticleReaderProps {
  locale: Locale;
}

export interface PostRowProps {
  post: PostRowModel;
  variant?: 'latest' | 'blog';
  hidden?: 'until-found' | '';
  highlight?: string;
}
