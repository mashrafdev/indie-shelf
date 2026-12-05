import type { FeedSnapshot, PageModel, SnapshotInput } from './types.ts';
import { createBlogIndex, getBlogEntries } from './blogs.ts';
import { formatGeneratedDate } from './dates.ts';
import { formatNumber, t, type Locale } from './i18n.ts';
import { findLcpIndex, preparePosts } from './posts.ts';

export function buildPageModel(
  data: SnapshotInput | null | undefined,
  locale: Locale = 'en'
): PageModel {
  const blogs = getBlogEntries(data);
  const blogIndex = createBlogIndex(blogs);
  const feedPosts = data?.posts;
  const posts: FeedSnapshot[] = Array.isArray(feedPosts) ? feedPosts : [];
  const lcpIndex = findLcpIndex(posts);

  return {
    posts: preparePosts(posts, blogIndex, lcpIndex, locale),
    blogs,
    description: t(locale, 'home.description', {
      count: formatNumber(locale, blogs.length),
    }),
    generatedLabel: formatGeneratedDate(data?.generatedAt, locale),
  };
}
