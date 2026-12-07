import { blogItemsFromData, getBlogEntries } from './blogs.ts';
import type { Locale } from './i18n.ts';
import { prepareBlogItems } from './posts.ts';
import { initialOf } from './search.ts';
import type {
  AccountSummary,
  AccountsSnapshot,
  Blog,
  BlogRow,
  FeedItem,
  Snapshot,
} from './types.ts';
import { safeHttpUrl } from './urls.ts';

export interface AccountHomeProps {
  account: AccountSummary;
  accounts: AccountSummary[];
  /** The selected account's blogs and posts, plus the snapshot timestamp. */
  data: Snapshot;
}

export interface AccountBlogProps {
  account: AccountSummary;
  accounts: AccountSummary[];
  /** Blog ids per account id, so the switcher can keep shared blogs (#18). */
  blogIdsByAccount: Record<string, string[]>;
  /** The selected account's blogs and posts, plus the snapshot timestamp. */
  data: Snapshot;
  blog: Blog;
  rows: BlogRow[];
}

function prepareRows(items: FeedItem[], blog: Blog, locale: Locale): BlogRow[] {
  const siteUrl = safeHttpUrl(blog.siteUrl);

  return prepareBlogItems(items, blog, locale).map((row) => ({
    ...row,
    siteHref: siteUrl || '#',
    sourceName: blog.title,
    sourceInitial: initialOf(blog.title),
    sourceIcon: blog.icon,
  }));
}

function summaryOf(account: { id: string; name: string }): AccountSummary {
  return { id: account.id, name: account.name };
}

/** One `/a/<id>/` route per account, in configuration order. */
export function accountHomePaths(
  snapshot: AccountsSnapshot,
  _locale: Locale,
): Array<{ params: { account: string }; props: AccountHomeProps }> {
  const accounts = snapshot.accounts.map(summaryOf);

  return snapshot.accounts.map((account) => ({
    params: { account: account.id },
    props: {
      account: summaryOf(account),
      accounts,
      data: {
        generatedAt: snapshot.generatedAt,
        blogs: account.blogs,
        posts: account.posts,
      },
    },
  }));
}

/** One `/a/<id>/blog/<blog-id>/` route per account blog. */
export function accountBlogPaths(
  snapshot: AccountsSnapshot,
  locale: Locale,
): Array<{ params: { account: string; id: string }; props: AccountBlogProps }> {
  const accounts = snapshot.accounts.map(summaryOf);
  const blogIdsByAccount = Object.fromEntries(
    snapshot.accounts.map((account) => [
      account.id,
      getBlogEntries(account).map((blog) => blog.id),
    ]),
  );

  return snapshot.accounts.flatMap((account) => {
    const accountSummary = summaryOf(account);
    const itemsByBlog = blogItemsFromData(account);

    return getBlogEntries(account).map((blog) => ({
      params: { account: account.id, id: blog.id },
      props: {
        account: accountSummary,
        accounts,
        blogIdsByAccount,
        data: {
          generatedAt: snapshot.generatedAt,
          blogs: account.blogs,
          posts: account.posts,
        },
        blog,
        rows: prepareRows(itemsByBlog.get(blog.id) || [], blog, locale),
      },
    }));
  });
}
