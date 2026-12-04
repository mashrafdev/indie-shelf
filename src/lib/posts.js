import { formatPostDate } from './dates.js';
import { safeHttpUrl } from './urls.js';
import { initialOf } from './search.js';

// Promote an image only when it is close to the top of the feed; otherwise let
// every thumbnail load lazily.
export function findLcpIndex(posts) {
  const firstImageIndex = (Array.isArray(posts) ? posts : []).findIndex(
    (post) => typeof post?.image === 'string' && post.image.trim()
  );
  return firstImageIndex >= 0 && firstImageIndex < 6 ? firstImageIndex : -1;
}

export function preparePosts(posts, blogIndex, lcpIndex) {
  return (Array.isArray(posts) ? posts : []).map((post, index) => {
    const siteUrl = safeHttpUrl(post.siteUrl);
    const blogId = blogIndex.idForPost(post);
    const blog = blogIndex.byId.get(blogId);

    return {
      ...post,
      blogId,
      sourceName: post.site,
      sourceInitial: initialOf(blog?.title || post.site),
      sourceIcon: blog?.icon || '',
      siteHref: siteUrl || '#',
      postUrl: safeHttpUrl(post.link, siteUrl) || '#',
      imageUrl: post.image ? safeHttpUrl(post.image, siteUrl) : '',
      dateLabel: formatPostDate(post.date),
      isLcp: index === lcpIndex,
    };
  });
}
