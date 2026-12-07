import type {
  Blog,
  BlogIndex,
  FeedItem,
  FeedSnapshot,
  PreparedBlogItem,
  PreparedPost,
} from './types.ts';
import { formatPostDate } from './dates.ts';
import { t, type Locale } from './i18n.ts';
import { initialOf } from './search.ts';
import { hostOf, safeHttpUrl, safeImageUrl } from './urls.ts';

// Promote an image only when it is close to the top of the feed; otherwise let
// every thumbnail load lazily.
export function findLcpIndex(posts: Array<{ image?: string | null }> | null | undefined): number {
  const firstImageIndex = (Array.isArray(posts) ? posts : []).findIndex(
    (post) => typeof post?.image === 'string' && post.image.trim(),
  );
  return firstImageIndex >= 0 && firstImageIndex < 6 ? firstImageIndex : -1;
}

/** The image URL a post renders with, after render validation (issue #27). */
export function sanitizedPostImage(post: FeedSnapshot): string {
  return post.image ? safeImageUrl(post.image, safeHttpUrl(post.siteUrl)) : '';
}

export function preparePosts(
  posts: FeedSnapshot[] | null | undefined,
  blogIndex: BlogIndex,
  locale: Locale = 'en',
): PreparedPost[] {
  // Rows whose post link is not a safe http(s) URL are dropped, matching
  // the blog page, instead of rendering dead href="#" title links (#36).
  const rows = (Array.isArray(posts) ? posts : []).flatMap((post): PreparedPost[] => {
    const siteUrl = safeHttpUrl(post.siteUrl);
    const postUrl = safeHttpUrl(post.link, siteUrl);
    if (!postUrl) return [];

    const blogId = blogIndex.idForPost(post);
    const blog = blogIndex.byId.get(blogId);

    return [
      {
        blogId,
        title: post.title,
        postUrl,
        date: post.date,
        dateLabel: formatPostDate(post.date, locale),
        desc: post.desc,
        imageUrl: sanitizedPostImage(post),
        siteHref: siteUrl,
        host: blog?.host || hostOf(siteUrl),
        sourceName: post.site,
        sourceInitial: initialOf(blog?.title || post.site),
        sourceIcon: blog?.icon || '',
        isLcp: false,
      },
    ];
  });

  const lcpIndex = findLcpIndex(rows.map((row) => ({ image: row.imageUrl })));
  for (const [index, row] of rows.entries()) row.isLcp = index === lcpIndex;

  return rows;
}

export function prepareBlogItems(
  items: FeedItem[] | null | undefined,
  blog: Blog | null | undefined,
  locale: Locale = 'en',
): PreparedBlogItem[] {
  const siteUrl = safeHttpUrl(blog?.siteUrl);
  const rows = (Array.isArray(items) ? items : []).flatMap((item): PreparedBlogItem[] => {
    const postUrl = safeHttpUrl(item?.link, siteUrl);
    if (!postUrl) return [];

    return [
      {
        blogId: blog?.id || '',
        title:
          typeof item?.title === 'string' && item.title.trim()
            ? item.title
            : t(locale, 'common.untitled'),
        postUrl,
        date: typeof item?.date === 'string' ? item.date : '',
        dateLabel: formatPostDate(item?.date, locale),
        desc: typeof item?.desc === 'string' ? item.desc : '',
        imageUrl: item?.image ? safeImageUrl(item.image, siteUrl) : '',
        isLcp: false,
      },
    ];
  });

  const lcpIndex = findLcpIndex(rows.map((row) => ({ image: row.imageUrl })));
  for (const [index, row] of rows.entries()) row.isLcp = index === lcpIndex;

  return rows;
}
