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
      blogId,
      title: post.title,
      postUrl: safeHttpUrl(post.link, siteUrl) || '#',
      date: post.date,
      dateLabel: formatPostDate(post.date),
      desc: post.desc,
      imageUrl: post.image ? safeHttpUrl(post.image, siteUrl) : '',
      siteHref: siteUrl || '#',
      sourceName: post.site,
      sourceInitial: initialOf(blog?.title || post.site),
      sourceIcon: blog?.icon || '',
      isLcp: index === lcpIndex,
    };
  });
}

export function prepareBlogItems(items, blog) {
  const siteUrl = safeHttpUrl(blog?.siteUrl);
  const rows = (Array.isArray(items) ? items : []).flatMap((item) => {
    const postUrl = safeHttpUrl(item?.link, siteUrl);
    if (!postUrl) return [];

    return [
      {
        blogId: blog?.id || '',
        title:
          typeof item?.title === 'string' && item.title.trim()
            ? item.title
            : '(untitled)',
        postUrl,
        date: typeof item?.date === 'string' ? item.date : '',
        dateLabel: formatPostDate(item?.date),
        desc: typeof item?.desc === 'string' ? item.desc : '',
        imageUrl: item?.image ? safeHttpUrl(item.image, siteUrl) : '',
        isLcp: false,
      },
    ];
  });

  const lcpIndex = findLcpIndex(rows.map((row) => ({ image: row.imageUrl })));
  for (const [index, row] of rows.entries()) row.isLcp = index === lcpIndex;

  return rows;
}
