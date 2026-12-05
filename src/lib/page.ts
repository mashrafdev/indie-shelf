import type { FeedSnapshot, PageModel, SnapshotInput } from './types.ts';
import { createBlogIndex, getBlogEntries } from './blogs.ts';
import { formatGeneratedDate } from './dates.ts';
import { findLcpIndex, preparePosts } from './posts.ts';

export function buildPageModel(data: SnapshotInput | null | undefined): PageModel {
  const blogs = getBlogEntries(data);
  const blogIndex = createBlogIndex(blogs);
  const feedPosts = data?.posts;
  const posts: FeedSnapshot[] = Array.isArray(feedPosts) ? feedPosts : [];
  const lcpIndex = findLcpIndex(posts);

  return {
    posts: preparePosts(posts, blogIndex, lcpIndex),
    blogs,
    description: `A calm reading room for ${blogs.length} personal blogs: the latest stories from the independent web, refreshed twice daily.`,
    generatedLabel: formatGeneratedDate(data?.generatedAt),
  };
}
