import { createBlogIndex, getBlogEntries } from './blogs.js';
import { formatGeneratedDate } from './dates.js';
import { findLcpIndex, preparePosts } from './posts.js';

export function buildPageModel(data) {
  const blogs = getBlogEntries(data);
  const blogIndex = createBlogIndex(blogs);
  const lcpIndex = findLcpIndex(data?.posts);

  return {
    posts: preparePosts(data?.posts, blogIndex, lcpIndex),
    blogs,
    description: `A calm reading room for ${blogs.length} personal blogs: the latest stories from the independent web, refreshed twice daily.`,
    generatedLabel: formatGeneratedDate(data?.generatedAt),
  };
}
