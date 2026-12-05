import data from '../data/posts.json';
import { readSnapshot } from './boundaries.ts';
import { blogItemsFromData, getBlogEntries } from './blogs.ts';
import type { Locale } from './i18n.ts';
import { prepareBlogItems } from './posts.ts';
import { initialOf } from './search.ts';
import type { Blog, BlogRow } from './types.ts';
import { safeHttpUrl } from './urls.ts';

export interface BlogPageProps {
  blog: Blog;
  rows: BlogRow[];
}

/**
 * Build the same prerendered blog routes for every locale. `rows` are prepared
 * here so date labels and fallbacks match the locale being rendered.
 */
export function blogStaticPaths(
  locale: Locale
): Array<{ params: { id: string }; props: BlogPageProps }> {
  const snapshot = readSnapshot(data);
  const blogs = getBlogEntries(snapshot);
  const itemsByBlog = blogItemsFromData(snapshot);

  return blogs.map((blog) => {
    const siteUrl = safeHttpUrl(blog.siteUrl);
    const rows = prepareBlogItems(itemsByBlog.get(blog.id) || [], blog, locale).map(
      (row) => ({
        ...row,
        siteHref: siteUrl || '#',
        sourceName: blog.title,
        sourceInitial: initialOf(blog.title),
        sourceIcon: blog.icon,
      })
    );

    return {
      params: { id: blog.id },
      props: { blog, rows },
    };
  });
}
