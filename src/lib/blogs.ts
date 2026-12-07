import { createHash } from 'node:crypto';
import type {
  Blog,
  BlogDirectoryEntry,
  BlogIndex,
  FeedItem,
  FeedSnapshot,
  SnapshotInput,
} from './types.ts';
import { comparePostDates, comparePosts } from './dates.ts';
import { hostOf, siteIdentityOf, siteKeyOf, urlKey, type SiteIdentity } from './urls.ts';

const hashSuffix = (value: string): string =>
  createHash('sha256').update(value).digest('hex').slice(0, 6);

/**
 * The identity a blog's ID is derived from. The site URL carries the site
 * path; a feed URL only contributes its host, since its path is the feed's,
 * not the site's.
 */
const identityOfBlog = (blog: BlogDirectoryEntry): SiteIdentity | null => {
  const fromSite = siteIdentityOf(blog.siteUrl);
  if (fromSite) return fromSite;
  const fromFeed = siteIdentityOf(blog.feedUrl);
  if (!fromFeed) return null;
  return {
    ...fromFeed,
    path: '/',
    url: `https://${fromFeed.host}/`,
    key: `${fromFeed.host}/`,
    pathSlug: '',
  };
};

/**
 * Blog IDs (issue #21): a host with one blog keeps the host slug whatever
 * its path, so existing single-blog hosts never change ID. On a multi-blog
 * host the root-path blog keeps the host slug and non-root blogs get
 * host slug + '-' + path slug. When distinct sites still slugify to the
 * same ID (or a path slugifies to nothing), every colliding blog gets a
 * '-' + SHA-256 prefix of its normalized site URL — deterministic and
 * independent of snapshot order, unlike the old numeric suffixes.
 */
function deriveBlogIds(source: BlogDirectoryEntry[]): string[] {
  const identities = source.map(identityOfBlog);

  const hostCounts = new Map<string, number>();
  for (const identity of identities) {
    if (identity?.hostSlug) hostCounts.set(identity.host, (hostCounts.get(identity.host) || 0) + 1);
  }

  const ids = identities.map((identity, index): string => {
    if (!identity?.hostSlug) return `blog-${index + 1}`;
    if ((hostCounts.get(identity.host) || 0) < 2 || identity.path === '/') {
      return identity.hostSlug;
    }
    return identity.pathSlug
      ? `${identity.hostSlug}-${identity.pathSlug}`
      : `${identity.hostSlug}-${hashSuffix(identity.url)}`;
  });

  // Resolve slug collisions. Identical normalized URLs (the same site listed
  // twice) hash alike, so later rounds mix in the feed URL to stay distinct.
  for (let round = 0; round < 4; round++) {
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    if (![...counts.values()].some((count) => count > 1)) break;

    for (let index = 0; index < ids.length; index++) {
      if ((counts.get(ids[index]) || 0) < 2) continue;
      const identity = identities[index];
      const seed =
        round === 0
          ? identity?.url || source[index]?.siteUrl || ids[index]
          : `${identity?.url || ''}|${source[index]?.feedUrl || ''}|${round}|${index}`;
      ids[index] = `${ids[index]}-${hashSuffix(seed)}`;
    }
  }

  return ids;
}

const dateOf = (value: unknown): string =>
  typeof value === 'string' ? value.trim().slice(0, 10) : '';

const latestDateOf = (post: FeedSnapshot | undefined): string => {
  if (typeof post?.date === 'string' && post.date.trim()) return post.date.trim();

  let latest = '';
  for (const item of post?.items ?? []) {
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    if (date && date > latest) latest = date;
  }
  return latest;
};

const countPostedToday = (post: FeedSnapshot | undefined, today: string): number => {
  let count = 0;
  for (const item of post?.items ?? []) {
    if (dateOf(item.date) === today) count += 1;
  }
  return count;
};

/**
 * Normalize the directory into the shape used by both the page and the
 * per-blog JSON endpoints. Falls back to the latest-post list so cached
 * snapshots written before `blogs` existed still render.
 *
 * Blogs are ordered by their newest post so active sites appear first in the
 * sidebar. The "today" count uses the UTC day of the build, matching the dates
 * shown on the cards.
 */
export function getBlogEntries(data: SnapshotInput | null | undefined): Blog[] {
  const directory = data?.blogs;
  const feedPosts = data?.posts;
  const posts: FeedSnapshot[] = Array.isArray(feedPosts) ? feedPosts : [];

  const source: BlogDirectoryEntry[] =
    Array.isArray(directory) && directory.length
      ? directory
      : posts.map((post) => ({
          title: post.site,
          siteUrl: post.siteUrl,
          feedUrl: post.feedUrl,
          icon: '',
        }));

  const postsBySite = new Map<string, FeedSnapshot>();
  const postsByIdentity = new Map<string, FeedSnapshot>();
  for (const post of posts) {
    const key = siteKeyOf(post.siteUrl || post.feedUrl);
    if (key && !postsBySite.has(key)) postsBySite.set(key, post);
    const identityKey = siteIdentityOf(post.siteUrl)?.key;
    if (identityKey && !postsByIdentity.has(identityKey)) postsByIdentity.set(identityKey, post);
  }

  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const titleCounts = new Map<string, number>();
  for (const blog of source) {
    const key = (blog.title || '').trim().toLowerCase();
    titleCounts.set(key, (titleCounts.get(key) || 0) + 1);
  }

  const blogIds = deriveBlogIds(source);
  const entries = source.map((blog, index): Blog => {
    const title = (blog.title || '').trim();
    const host = hostOf(blog.siteUrl || blog.feedUrl);
    const titleKey = title.toLowerCase();
    const identityKey = identityOfBlog(blog)?.key;
    const post =
      (identityKey ? postsByIdentity.get(identityKey) : undefined) ||
      postsBySite.get(siteKeyOf(blog.siteUrl || blog.feedUrl));

    return {
      id: blogIds[index],
      title: title || host || 'Untitled blog',
      siteUrl: blog.siteUrl || '',
      feedUrl: blog.feedUrl || '',
      icon: blog.icon || '',
      host,
      showHost: (titleCounts.get(titleKey) || 0) > 1,
      latestDate: latestDateOf(post),
      todayCount: countPostedToday(post, today),
    };
  });

  return entries.sort((a, b) => {
    const byDate = comparePostDates({ date: a.latestDate }, { date: b.latestDate }, now);
    if (byDate !== 0) return byDate;
    // Canonical tie-break (issue #24): blog id ascending.
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

const newestFirst =
  (blogId: string) =>
  (a: FeedItem, b: FeedItem): number =>
    comparePosts({ date: a.date, blogId, url: a.link }, { date: b.date, blogId, url: b.link });

/**
 * Group every stored entry under its blog ID. Feeds for one site are merged
 * and entries sharing a URL are kept once, mirroring the fetch-time merge.
 */
export function blogItemsFromData(data: SnapshotInput | null | undefined): Map<string, FeedItem[]> {
  const blogs = getBlogEntries(data);
  const blogIndex = createBlogIndex(blogs);
  const itemsByBlog = new Map<string, FeedItem[]>(
    blogs.map((blog): [string, FeedItem[]] => [blog.id, []]),
  );
  const seenByBlog = new Map<string, Set<string>>();

  const feedPosts = data?.posts;
  const posts: FeedSnapshot[] = Array.isArray(feedPosts) ? feedPosts : [];

  for (const post of posts) {
    const id = blogIndex.idForPost(post);
    if (!id) continue;

    const items = itemsByBlog.get(id);
    if (!items) continue;

    let seen = seenByBlog.get(id);
    if (!seen) {
      seen = new Set();
      seenByBlog.set(id, seen);
    }

    for (const item of post.items) {
      const key = urlKey(item.link);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }

  for (const [blogId, items] of itemsByBlog) items.sort(newestFirst(blogId));
  return itemsByBlog;
}

export function createBlogIndex(blogs: Blog[]): BlogIndex {
  const byId = new Map<string, Blog>(
    (Array.isArray(blogs) ? blogs : []).map((blog): [string, Blog] => [blog.id, blog]),
  );
  const idByKey = new Map<string, string>();
  const idByIdentity = new Map<string, string>();

  for (const blog of byId.values()) {
    const identityKey = siteIdentityOf(blog.siteUrl)?.key;
    if (identityKey && !idByIdentity.has(identityKey)) idByIdentity.set(identityKey, blog.id);
    for (const value of [blog.siteUrl, blog.feedUrl]) {
      const key = siteKeyOf(value);
      if (key && !idByKey.has(key)) idByKey.set(key, blog.id);
    }
  }

  return {
    byId,
    idForPost(post) {
      if (!post) return '';
      const identityKey = siteIdentityOf(post.siteUrl)?.key;
      return (
        (identityKey ? idByIdentity.get(identityKey) : undefined) ||
        idByKey.get(siteKeyOf(post.siteUrl)) ||
        idByKey.get(siteKeyOf(post.feedUrl)) ||
        ''
      );
    },
  };
}
