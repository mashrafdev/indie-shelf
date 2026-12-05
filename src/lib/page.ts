import type {
  AccountSummary,
  AccountsSnapshot,
  Blog,
  BlogRow,
  FeedSnapshot,
  PageModel,
  SnapshotInput,
} from './types.ts';
import { createBlogIndex, getBlogEntries } from './blogs.ts';
import { formatGeneratedDate } from './dates.ts';
import { formatNumber, t, tn, type Locale } from './i18n.ts';
import { findLcpIndex, preparePosts } from './posts.ts';

/** Title and description for one account's blog page. */
export interface BlogPageMeta {
  title: string;
  description: string;
}

export function buildPageModel(
  data: SnapshotInput | null | undefined,
  locale: Locale,
  account: AccountSummary
): PageModel {
  const blogs = getBlogEntries(data);
  const blogIndex = createBlogIndex(blogs);
  const feedPosts = data?.posts;
  const posts: FeedSnapshot[] = Array.isArray(feedPosts) ? feedPosts : [];
  const lcpIndex = findLcpIndex(posts);
  const count = formatNumber(locale, blogs.length);
  const accountName = account.name.trim();

  return {
    title: t(locale, 'account.home.title', { account: accountName }),
    posts: preparePosts(posts, blogIndex, lcpIndex, locale),
    blogs,
    description: t(locale, 'account.home.description', {
      count,
      account: accountName,
    }),
    generatedLabel: formatGeneratedDate(data?.generatedAt, locale),
  };
}

export function buildBlogPageMeta(
  blog: Pick<Blog, 'title' | 'host'>,
  count: number,
  locale: Locale,
  account: AccountSummary
): BlogPageMeta {
  const host = blog.host || t(locale, 'blog.siteFallbackHost');
  const accountName = account.name.trim();

  return {
    title: t(locale, 'account.blog.title', {
      blog: blog.title,
      account: accountName,
    }),
    description: tn(locale, 'account.blog.description', count, {
      host,
      account: accountName,
    }),
  };
}
