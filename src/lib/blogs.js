import { hostOf, siteKeyOf, urlKey } from './urls.js';

const slugOf = (value) => {
  const host = hostOf(value);
  return host.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
};

const dateOf = (value) =>
  typeof value === 'string' ? value.trim().slice(0, 10) : '';

const latestDateOf = (post) => {
  if (typeof post?.date === 'string' && post.date.trim()) return post.date.trim();

  let latest = '';
  for (const item of Array.isArray(post?.items) ? post.items : []) {
    const date = typeof item?.date === 'string' ? item.date.trim() : '';
    if (date && date > latest) latest = date;
  }
  return latest;
};

const countPostedToday = (post, today) => {
  let count = 0;
  for (const item of Array.isArray(post?.items) ? post.items : []) {
    if (dateOf(item?.date) === today) count += 1;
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
export function getBlogEntries(data) {
  const source =
    Array.isArray(data?.blogs) && data.blogs.length
      ? data.blogs
      : (data?.posts ?? []).map((post) => ({
          title: post.site,
          siteUrl: post.siteUrl,
          feedUrl: post.feedUrl,
        }));

  const postsBySite = new Map();
  for (const post of Array.isArray(data?.posts) ? data.posts : []) {
    const key = siteKeyOf(post?.siteUrl || post?.feedUrl);
    if (key && !postsBySite.has(key)) postsBySite.set(key, post);
  }

  const today = new Date().toISOString().slice(0, 10);
  const titleCounts = new Map();
  for (const blog of source) {
    const key = (blog.title || '').trim().toLowerCase();
    titleCounts.set(key, (titleCounts.get(key) || 0) + 1);
  }

  const usedIds = new Map();
  const entries = source.map((blog, index) => {
    const base = slugOf(blog.siteUrl || blog.feedUrl) || `blog-${index + 1}`;
    const count = (usedIds.get(base) || 0) + 1;
    usedIds.set(base, count);

    const title = (blog.title || '').trim();
    const host = hostOf(blog.siteUrl || blog.feedUrl);
    const titleKey = title.toLowerCase();
    const post = postsBySite.get(siteKeyOf(blog.siteUrl || blog.feedUrl));

    return {
      id: count === 1 ? base : `${base}-${count}`,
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
    if (a.latestDate !== b.latestDate) {
      if (!a.latestDate) return 1;
      if (!b.latestDate) return -1;
      return a.latestDate < b.latestDate ? 1 : -1;
    }
    return a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
  });
}

const newestFirst = (a, b) => {
  const aDate = typeof a?.date === 'string' ? a.date : '';
  const bDate = typeof b?.date === 'string' ? b.date : '';
  if (aDate === bDate) return 0;
  return aDate < bDate ? 1 : -1;
};

/**
 * Group every stored entry under its blog ID. Feeds for one site are merged
 * and entries sharing a URL are kept once, mirroring the fetch-time merge.
 */
export function blogItemsFromData(data) {
  const blogs = getBlogEntries(data);
  const blogIndex = createBlogIndex(blogs);
  const itemsByBlog = new Map(blogs.map((blog) => [blog.id, []]));
  const seenByBlog = new Map();

  for (const post of Array.isArray(data?.posts) ? data.posts : []) {
    const id = blogIndex.idForPost(post);
    if (!id || !itemsByBlog.has(id)) continue;

    const items = itemsByBlog.get(id);
    let seen = seenByBlog.get(id);
    if (!seen) {
      seen = new Set();
      seenByBlog.set(id, seen);
    }

    for (const item of Array.isArray(post?.items) ? post.items : []) {
      const key = urlKey(item?.link);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }

  for (const items of itemsByBlog.values()) items.sort(newestFirst);
  return itemsByBlog;
}

export function createBlogIndex(blogs) {
  const byId = new Map(
    (Array.isArray(blogs) ? blogs : []).map((blog) => [blog.id, blog])
  );
  const idByKey = new Map();

  for (const blog of byId.values()) {
    for (const value of [blog.siteUrl, blog.feedUrl]) {
      const key = siteKeyOf(value);
      if (key && !idByKey.has(key)) idByKey.set(key, blog.id);
    }
  }

  return {
    byId,
    idForPost(post) {
      return (
        idByKey.get(siteKeyOf(post?.siteUrl)) ||
        idByKey.get(siteKeyOf(post?.feedUrl)) ||
        ''
      );
    },
  };
}
