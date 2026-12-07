import type { AccountSummary, Blog, FeedSnapshot, PageModel, SnapshotInput } from './types.ts';
import { createBlogIndex, getBlogEntries } from './blogs.ts';
import { comparePosts, formatGeneratedDate } from './dates.ts';
import { formatNumber, t, tn, type Locale } from './i18n.ts';
import { findLcpIndex, preparePosts, sanitizedPostImage } from './posts.ts';

/** Title and description for one account's blog page. */
export interface BlogPageMeta {
  title: string;
  description: string;
}

export function buildPageModel(
  data: SnapshotInput | null | undefined,
  locale: Locale,
  account: AccountSummary,
): PageModel {
  const blogs = getBlogEntries(data);
  const blogIndex = createBlogIndex(blogs);
  const feedPosts = data?.posts;
  const unordered: FeedSnapshot[] = Array.isArray(feedPosts) ? feedPosts : [];
  // Canonical home order (issue #24), independent of snapshot producer order.
  const now = new Date();
  const posts = [...unordered].sort((a, b) =>
    comparePosts(
      { date: a.date, blogId: blogIndex.idForPost(a), url: a.link },
      { date: b.date, blogId: blogIndex.idForPost(b), url: b.link },
      now,
    ),
  );
  // LCP follows render validation (issue #27): a rejected first image
  // string must not consume the promotion slot.
  const lcpIndex = findLcpIndex(posts.map((post) => ({ image: sanitizedPostImage(post) })));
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
  account: AccountSummary,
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
