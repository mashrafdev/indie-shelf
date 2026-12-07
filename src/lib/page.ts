import type { AccountSummary, Blog, FeedSnapshot, PageModel, SnapshotInput } from './types.ts';
import { createBlogIndex, getBlogEntries } from './blogs.ts';
import { comparePosts, formatGeneratedDate } from './dates.ts';
import { formatNumber, t, tn, type Locale } from './i18n.ts';
import { findLcpIndex, preparePosts, sanitizedPostImage } from './posts.ts';
import { safeHttpUrl } from './urls.ts';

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

/** Title and description for one account's directory page. */
export function buildDirectoryPageMeta(locale: Locale, account: AccountSummary): BlogPageMeta {
  const accountName = account.name.trim();

  return {
    title: t(locale, 'directory.title', { account: accountName }),
    description: t(locale, 'directory.description', { account: accountName }),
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

/** Site-wide share-card fallback when a blog has no icon or post image (#42). */
export const DEFAULT_OG_IMAGE_PATH = '/og-default.svg';

export interface ShareImageRow {
  title: string;
  postUrl: string;
  date: string | null;
  imageUrl: string;
}

/**
 * Share-card image for a blog page (issue #42): the blog icon when one
 * exists, else the newest available post image, else the site fallback.
 * Always absolute, as og:image requires.
 */
export function blogShareImage(
  blog: Pick<Blog, 'icon'>,
  rows: readonly ShareImageRow[],
  site: string,
): string {
  const icon = blog.icon ? safeHttpUrl(blog.icon, site) : '';
  if (icon) return icon;
  for (const row of rows) {
    const image = row.imageUrl ? safeHttpUrl(row.imageUrl, site) : '';
    if (image) return image;
  }
  return new URL(DEFAULT_OG_IMAGE_PATH, site).href;
}

export interface BlogJsonLdInput {
  blog: Blog;
  rows: readonly ShareImageRow[];
  locale: Locale;
  account: AccountSummary;
  canonicalUrl: string;
  imageUrl: string;
  description: string;
}

/**
 * Blog JSON-LD for a blog page (issue #42): the blog itself plus its
 * latest posts as BlogPosting entries, capped so the block stays small
 * on 200-item feeds.
 */
export function buildBlogJsonLd({
  blog,
  rows,
  locale,
  account,
  canonicalUrl,
  imageUrl,
  description,
}: BlogJsonLdInput): Record<string, unknown> {
  const siteUrl = safeHttpUrl(blog.siteUrl);
  const blogPost = rows.slice(0, 5).map((row) => ({
    '@type': 'BlogPosting',
    headline: row.title,
    url: row.postUrl,
    ...(row.date ? { datePublished: row.date } : {}),
    ...(row.imageUrl ? { image: row.imageUrl } : {}),
  }));

  return {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: blog.title,
    url: canonicalUrl,
    description,
    inLanguage: locale,
    image: imageUrl,
    ...(siteUrl ? { sameAs: siteUrl } : {}),
    isPartOf: {
      '@type': 'WebSite',
      name: 'Indie Shelf',
      url: new URL('/', canonicalUrl).href,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Indie Shelf',
      url: new URL('/', canonicalUrl).href,
    },
    about: { '@type': 'Thing', name: account.name },
    blogPost,
  };
}
