/**
 * English UI copy. This catalog is the source of truth for message keys; every
 * other locale must provide the same set.
 */
export const en = {
  'common.untitled': '(untitled)',

  'app.home': 'Indie Shelf home',
  'app.tagline': 'Independent web reader',
  'app.updated': 'Updated {date}',
  'app.blogsToggle': 'Blogs',
  'app.blogsToggleHide': 'Hide blogs',
  'app.themeLight': 'Use light',
  'app.themeDark': 'Use dark',
  'app.switchTo': 'Switch to {language}',
  'app.skip': 'Skip to the reading list',

  'sidebar.heading': 'Blogs',
  'sidebar.close': 'Close blogs',
  'sidebar.filterLabel': 'Filter blogs by name or site',
  'sidebar.filterPlaceholder': 'Filter blogs…',
  'sidebar.legend': 'Newest first. Badges count posts published today (UTC).',
  'sidebar.navLabel': 'All blogs',
  'sidebar.empty': 'No blogs match that filter.',
  'sidebar.loading': 'Loading blogs…',
  'sidebar.loadError': 'The blog list could not be loaded.',
  'sidebar.browseAll': 'Browse all blogs',
  'sidebar.noscript':
    'JavaScript is off. Blog and post links still open normally, but search, theme switching, and the reading sheet are unavailable.',
  'sidebar.countBlogs.zero': '{count} blogs',
  'sidebar.countBlogs.one': '{count} blog',
  'sidebar.countBlogs.two': '{count} blogs',
  'sidebar.countBlogs.few': '{count} blogs',
  'sidebar.countBlogs.many': '{count} blogs',
  'sidebar.countBlogs.other': '{count} blogs',
  'sidebar.countFiltered.zero': '{shown} of {count} blogs',
  'sidebar.countFiltered.one': '{shown} of {count} blog',
  'sidebar.countFiltered.two': '{shown} of {count} blogs',
  'sidebar.countFiltered.few': '{shown} of {count} blogs',
  'sidebar.countFiltered.many': '{shown} of {count} blogs',
  'sidebar.countFiltered.other': '{shown} of {count} blogs',
  'sidebar.today.zero': '{count} posts published today (UTC)',
  'sidebar.today.one': '{count} post published today (UTC)',
  'sidebar.today.two': '{count} posts published today (UTC)',
  'sidebar.today.few': '{count} posts published today (UTC)',
  'sidebar.today.many': '{count} posts published today (UTC)',
  'sidebar.today.other': '{count} posts published today (UTC)',

  'home.eyebrow': 'The daily edition',
  'home.heading': 'Latest posts',
  'home.sub': 'One story from each corner of the personal web, refreshed twice a day.',
  'home.searchLabel': 'Search posts by title, blog name, or host',
  'home.searchRegion': 'Search posts',
  'home.searchPlaceholder': 'Search titles, blogs, hosts…',
  'home.clear': 'Clear',
  'home.clearLabel': 'Clear search',
  'home.empty': 'No posts match those filters.',
  'home.listLabel': 'Latest posts',
  'home.count.zero': '{count} posts',
  'home.count.one': '{count} post',
  'home.count.two': '{count} posts',
  'home.count.few': '{count} posts',
  'home.count.many': '{count} posts',
  'home.count.other': '{count} posts',

  'account.home.title': '{account} · Indie Shelf',
  'account.home.description.zero':
    'The latest stories from {count} personal blogs in {account}, refreshed twice a day.',
  'account.home.description.one':
    'The latest stories from {count} personal blog in {account}, refreshed twice a day.',
  'account.home.description.two':
    'The latest stories from {count} personal blogs in {account}, refreshed twice a day.',
  'account.home.description.few':
    'The latest stories from {count} personal blogs in {account}, refreshed twice a day.',
  'account.home.description.many':
    'The latest stories from {count} personal blogs in {account}, refreshed twice a day.',
  'account.home.description.other':
    'The latest stories from {count} personal blogs in {account}, refreshed twice a day.',
  'account.switchLabel': 'Switch collection. Current: {account}',
  'account.switchEyebrow': 'Collection',
  'account.menuLabel': 'Choose a collection',

  'directory.title': '{account} blogs · Indie Shelf',
  'directory.description':
    'Browse every blog in {account} on Indie Shelf, newest first, and choose one to start reading.',
  'directory.eyebrow': 'Blog directory',
  'directory.heading': 'All blogs',
  'directory.sub':
    'Every blog in this collection, newest first. Choose a blog from the directory to start reading, or head back to the latest posts.',

  'blog.back': 'All latest posts',
  'blog.eyebrow': 'Blog feed',
  'blog.siteLabel': 'Site:',
  'blog.siteFallback': 'Visit site',
  'blog.feedLabel': 'Feed:',
  'blog.itemCount.zero': '{count} items in this feed',
  'blog.itemCount.one': '{count} item in this feed',
  'blog.itemCount.two': '{count} items in this feed',
  'blog.itemCount.few': '{count} items in this feed',
  'blog.itemCount.many': '{count} items in this feed',
  'blog.itemCount.other': '{count} items in this feed',
  'blog.listLabel': 'Feed items',
  'blog.empty': 'No items are available for this feed right now.',
  'blog.siteFallbackHost': 'this site',

  'account.blog.title': '{blog} · {account} · Indie Shelf',
  'account.blog.description.zero': 'No posts from {host} in {account}, collected by Indie Shelf.',
  'account.blog.description.one':
    '{count} post from {host} in {account}, collected by Indie Shelf.',
  'account.blog.description.two':
    '{count} posts from {host} in {account}, collected by Indie Shelf.',
  'account.blog.description.few':
    '{count} posts from {host} in {account}, collected by Indie Shelf.',
  'account.blog.description.many':
    '{count} posts from {host} in {account}, collected by Indie Shelf.',
  'account.blog.description.other':
    '{count} posts from {host} in {account}, collected by Indie Shelf.',

  'notFound.title': 'Page not found · Indie Shelf',
  'notFound.heading': 'This page is not on the shelf',
  'notFound.body':
    'The page you asked for does not exist, or it moved when the shelf was rebuilt. Start again from a collection home:',
  'notFound.accountHome': '{account} home',

  'footer.note':
    'A daily reading room for the independent web. Posts are stored by a self-hosted Miniflux reader.',
  'footer.updated': 'Updated {date}.',
  'footer.fontBefore': 'Set in ',
  'footer.fontName': 'IBM Plex Mono',
  'footer.fontAfter': ', SIL OFL 1.1.',

  'reader.article': 'Article',
  'reader.articleText': 'Article text',
  'reader.eyebrow': 'Reading',
  'reader.close': 'Close article',
  'reader.loading': 'Loading the full article…',
  'reader.loadingStatus': 'Loading the full article.',
  'reader.loadedStatus': 'Full article loaded.',
  'reader.unavailableHead': 'Full text unavailable',
  'reader.unavailableStatus': 'The full article is unavailable here.',
  'reader.emptyReason':
    'Miniflux stored an empty article body for this post. Open the original to keep reading.',
  'reader.blankReason':
    'This article has no readable text or images to show here. Open the original to keep reading.',
  'reader.noBlogReason':
    'This post is not linked to a stored blog feed, so its full text is not available here.',
  'reader.missingReason':
    'Miniflux did not store the article body for this post, or it has not been fetched yet. Open the original to keep reading.',
  'reader.truncatedNotice': 'This article is very long, so only the first part is shown here.',
  'reader.truncatedStatus':
    'Article loaded. Only the first part is shown because the article is very long.',
  'reader.footNote': 'Reading stored feed content',
  'reader.openOriginal': 'Open original article',
} as const;

export type MessageKey = keyof typeof en;
