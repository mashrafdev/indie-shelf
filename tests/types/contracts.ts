/**
 * Compile-time contracts for the domain types. This file is included in
 * `pnpm run typecheck`; it has no runtime assertions.
 */
import type {
  AccountSummary,
  AppBarProps,
  ArticleFile,
  BaseLayoutProps,
  Blog,
  BlogIndex,
  BlogListProps,
  BlogRow,
  BlogSidebarProps,
  BlogViewProps,
  DirectoryViewProps,
  FeedItem,
  FeedSnapshot,
  HighlightPart,
  IconProps,
  LatestViewProps,
  PageModel,
  PostRowModel,
  PostRowProps,
  PreparedBlogItem,
  PreparedPost,
  SearchFieldProps,
  SiteFooterProps,
  Snapshot,
  SnapshotInput,
} from '../../src/lib/types.ts';

type Assert<T extends true> = T;
type IsAssignable<From, To> = [From] extends [To] ? true : false;

function expectType<T>(value: T): T {
  return value;
}

const feedItem: FeedItem = {
  title: 'Hello world',
  link: 'https://example.com/hello',
  date: '2026-12-01T00:00:00.000Z',
  desc: 'A short summary.',
  image: 'https://example.com/hello.png',
};

const feedPost: FeedSnapshot = {
  site: 'Example',
  siteUrl: 'https://example.com/',
  feedUrl: 'https://example.com/feed.xml',
  title: feedItem.title,
  link: feedItem.link,
  date: feedItem.date,
  desc: feedItem.desc,
  image: feedItem.image,
  items: [feedItem],
};

const snapshot: Snapshot = {
  generatedAt: '2026-12-05T00:00:00.000Z',
  blogs: [
    {
      title: 'Example',
      siteUrl: 'https://example.com/',
      feedUrl: 'https://example.com/feed.xml',
      icon: '/icons/example.png',
    },
  ],
  posts: [feedPost],
};

// Helpers accept older snapshots that omit `blogs` or `generatedAt`.
const partialSnapshot: SnapshotInput = { posts: [feedPost] };

const blog: Blog = {
  id: 'example-com',
  title: 'Example',
  siteUrl: 'https://example.com/',
  feedUrl: 'https://example.com/feed.xml',
  icon: '/icons/example.png',
  host: 'example.com',
  showHost: false,
  latestDate: '2026-12-01T00:00:00.000Z',
  todayCount: 0,
};

const preparedPost: PreparedPost = {
  blogId: blog.id,
  title: feedPost.title,
  postUrl: feedPost.link,
  date: feedPost.date,
  dateLabel: 'Dec 1, 2026',
  desc: feedPost.desc,
  imageUrl: feedItem.image ?? '',
  siteHref: blog.siteUrl,
  host: blog.host,
  sourceName: blog.title,
  sourceInitial: 'E',
  sourceIcon: blog.icon,
  isLcp: true,
};

const preparedBlogItem: PreparedBlogItem = {
  blogId: blog.id,
  title: feedPost.title,
  postUrl: feedPost.link,
  date: '2026-12-01T00:00:00.000Z',
  dateLabel: 'Dec 1, 2026',
  desc: feedPost.desc,
  imageUrl: feedItem.image ?? '',
  isLcp: false,
};

const blogRow: BlogRow = {
  ...preparedBlogItem,
  siteHref: blog.siteUrl,
  sourceName: blog.title,
  sourceInitial: 'E',
  sourceIcon: blog.icon,
};

const pageModel: PageModel = {
  title: 'Indie Shelf',
  posts: [preparedPost],
  blogs: [blog],
  description: 'A reading room.',
  generatedLabel: 'December 5, 2026',
};

const blogIndex: BlogIndex = {
  byId: new Map([[blog.id, blog]]),
  idForPost: () => blog.id,
};

const articleFile: ArticleFile = {
  items: { 'https://example.com/hello': '<p>Hello</p>' },
};

const highlightPart: HighlightPart = { text: 'Hello', match: true };

const postRowProps: PostRowProps = { post: preparedPost };
const blogPostRowProps: PostRowProps = {
  post: blogRow,
  variant: 'blog',
};

const account: AccountSummary = { id: 'personal', name: 'Personal' };
const appBarProps: AppBarProps = {
  generatedLabel: pageModel.generatedLabel,
  locale: 'en',
  path: '/a/personal/',
  account,
  accounts: [account],
};
const sidebarProps: BlogSidebarProps = {
  blogs: pageModel.blogs,
  locale: 'en',
  selectedId: blog.id,
  account,
};
const fullSidebarProps: BlogSidebarProps = { ...sidebarProps, variant: 'full' };
const blogListProps: BlogListProps = {
  blogs: pageModel.blogs,
  locale: 'en',
  account,
};
const directoryViewProps: DirectoryViewProps = {
  locale: 'en',
  account,
  blogCount: pageModel.blogs.length,
};
const blogViewProps: BlogViewProps = { blog, rows: [blogRow], locale: 'en', account };
const iconProps: IconProps = { name: 'book', strokeWidth: 1.6 };
const searchFieldProps: SearchFieldProps = {
  id: 'blog-filter',
  label: 'Filter blogs',
  placeholder: 'Filter blogs…',
  controls: 'blog-list',
  compact: true,
};
const footerProps: SiteFooterProps = {
  generatedLabel: pageModel.generatedLabel,
  locale: 'en',
};
const layoutProps: BaseLayoutProps = {
  title: 'Indie Shelf',
  description: pageModel.description,
  locale: 'en',
  path: '/',
};
const latestViewProps: LatestViewProps = { posts: pageModel.posts, locale: 'en' };

expectType<string>(preparedPost.title);
expectType<string>(preparedPost.postUrl);
expectType<string>(preparedPost.dateLabel);
expectType<string>(preparedPost.sourceName);
expectType<boolean>(preparedPost.isLcp);
expectType<string>(blogRow.siteHref);
expectType<string>(articleFile.items['https://example.com/hello'] ?? '');
expectType<boolean>(highlightPart.match);
expectType<PostRowModel>(preparedPost);

type PreparedPostHasNoItems = Assert<'items' extends keyof PreparedPost ? false : true>;
type PreparedPostIsPostRow = Assert<IsAssignable<PreparedPost, PostRowModel>>;
type BlogRowIsPostRow = Assert<IsAssignable<BlogRow, PostRowModel>>;
type SnapshotIsInput = Assert<IsAssignable<Snapshot, SnapshotInput>>;
type BlogViewAcceptsRows = Assert<
  IsAssignable<BlogViewProps, { blog: Blog; rows: BlogRow[]; account: AccountSummary }>
>;
type LatestViewAcceptsPosts = Assert<IsAssignable<LatestViewProps, { posts: PreparedPost[] }>>;

// @ts-expect-error a feed snapshot must carry its items array
const snapshotWithoutItems: FeedSnapshot = {
  site: 'Example',
  siteUrl: 'https://example.com/',
  feedUrl: 'https://example.com/feed.xml',
  title: 'Hello',
  link: 'https://example.com/hello',
  date: null,
  desc: '',
  image: null,
};

// Keep every fixture and assertion reachable for the type checker.
export const typeContracts = {
  snapshot,
  partialSnapshot,
  preparedBlogItem,
  blogIndex,
  postRowProps,
  blogPostRowProps,
  appBarProps,
  sidebarProps,
  fullSidebarProps,
  blogListProps,
  directoryViewProps,
  blogViewProps,
  iconProps,
  searchFieldProps,
  footerProps,
  layoutProps,
  latestViewProps,
  snapshotWithoutItems,
};

export type {
  BlogRowIsPostRow,
  BlogViewAcceptsRows,
  LatestViewAcceptsPosts,
  PreparedPostHasNoItems,
  PreparedPostIsPostRow,
  SnapshotIsInput,
};
