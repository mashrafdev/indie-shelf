const hostOf = (value) => {
  try {
    return new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
};

const slugOf = (value) => {
  const host = hostOf(value);
  return host.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
};

/**
 * Normalize the directory into the shape used by both the page and the
 * per-blog JSON endpoints. Falls back to the latest-post list so cached
 * snapshots written before `blogs` existed still render.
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

  const titleCounts = new Map();
  for (const blog of source) {
    const key = (blog.title || '').trim().toLowerCase();
    titleCounts.set(key, (titleCounts.get(key) || 0) + 1);
  }

  const usedIds = new Map();
  return source.map((blog, index) => {
    const base = slugOf(blog.feedUrl || blog.siteUrl) || `blog-${index + 1}`;
    const count = (usedIds.get(base) || 0) + 1;
    usedIds.set(base, count);

    const title = (blog.title || '').trim();
    const host = hostOf(blog.siteUrl || blog.feedUrl);
    const titleKey = title.toLowerCase();

    return {
      id: count === 1 ? base : `${base}-${count}`,
      title: title || host || 'Untitled blog',
      siteUrl: blog.siteUrl || '',
      feedUrl: blog.feedUrl || '',
      host,
      showHost: (titleCounts.get(titleKey) || 0) > 1,
    };
  });
}
