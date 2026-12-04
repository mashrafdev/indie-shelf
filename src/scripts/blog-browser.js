import { formatPostDate } from '../lib/dates.js';
import { hostOf, safeHttpUrl } from '../lib/urls.js';
import {
  closeSidebar,
  getBlog,
  revealSelectedBlog,
  setSelectedBlog,
} from './sidebar.js';

const NUMBER_FMT = new Intl.NumberFormat('en-US');
const compactQuery = window.matchMedia('(max-width: 64em)');
const itemCache = new Map();

export function initBlogBrowser() {
  const blogView = document.querySelector('#blog-view');
  const latestView = document.querySelector('#latest-view');
  const blogTitle = document.querySelector('#blog-title');
  const blogSitePart = document.querySelector('#blog-site-part');
  const blogSiteLink = document.querySelector('#blog-site-link');
  const blogFeedPart = document.querySelector('#blog-feed-part');
  const blogFeedLink = document.querySelector('#blog-feed-link');
  const blogMetaEmpty = document.querySelector('#blog-meta-empty');
  const blogStatusText = document.querySelector('#blog-status-text');
  const blogStatusLink = document.querySelector('#blog-status-link');
  const blogProgress = document.querySelector('#feed-progress');
  const blogItems = document.querySelector('#blog-items');
  const blogEmpty = document.querySelector('#blog-empty-state');
  const backButton = document.querySelector('#back-to-latest');
  const blogList = document.querySelector('#blog-list');
  const latestHeading = document.querySelector('#latest-heading');
  const blogItemTemplate = document.querySelector('#blog-item-template');
  if (!blogView || !latestView || !blogTitle || !blogItems || !blogItemTemplate) return;

  const latestUrl = new URL(window.location.href);
  latestUrl.searchParams.delete('blog');

  let viewRequest = 0;
  let viewController = null;

  function setStatus(message) {
    if (blogStatusText.textContent !== message) blogStatusText.textContent = message;
    blogStatusLink.hidden = true;
  }

  function renderMeta(blog) {
    const siteUrl = safeHttpUrl(blog.siteUrl);
    const feedUrl = safeHttpUrl(blog.feedUrl);

    if (siteUrl) {
      blogSiteLink.href = siteUrl;
      blogSiteLink.textContent = hostOf(siteUrl) || 'Visit site';
      blogSitePart.hidden = false;
    } else {
      blogSiteLink.removeAttribute('href');
      blogSiteLink.textContent = '';
      blogSitePart.hidden = true;
    }

    if (feedUrl) {
      blogFeedLink.href = feedUrl;
      blogFeedLink.textContent = feedUrl;
      blogFeedPart.hidden = false;
    } else {
      blogFeedLink.removeAttribute('href');
      blogFeedLink.textContent = '';
      blogFeedPart.hidden = true;
    }

    blogMetaEmpty.hidden = Boolean(siteUrl || feedUrl);
  }

  function renderItems(items, blog) {
    const fragment = document.createDocumentFragment();
    let shown = 0;

    for (const [index, item] of items.entries()) {
      const itemUrl = safeHttpUrl(item?.link, blog.siteUrl);
      if (!itemUrl) continue;

      const row = blogItemTemplate.content.firstElementChild.cloneNode(true);
      row.dataset.blogId = blog.id;
      row.querySelector('a.title').href = itemUrl;
      row.querySelector('a.title').textContent =
        typeof item?.title === 'string' && item.title.trim() ? item.title : '(untitled)';

      const image = row.querySelector('img');
      const imageUrl = item?.image ? safeHttpUrl(item.image, blog.siteUrl) : '';
      if (imageUrl) {
        image.src = imageUrl;
        image.loading = index < 3 ? 'eager' : 'lazy';
        image.addEventListener('error', () => image.remove());
      } else {
        image.remove();
      }

      const itemDate = formatPostDate(item?.date);
      const meta = row.querySelector('.meta');
      if (itemDate) {
        const time = meta.querySelector('time');
        time.dateTime = item.date;
        time.textContent = itemDate;
        meta.hidden = false;
      } else {
        meta.remove();
      }

      const desc = row.querySelector('.desc');
      if (typeof item?.desc === 'string' && item.desc) {
        desc.textContent = item.desc;
        desc.hidden = false;
      } else {
        desc.remove();
      }

      fragment.append(row);
      shown += 1;
    }

    blogItems.replaceChildren(fragment);
    return shown;
  }

  function stopPendingView() {
    viewRequest += 1;
    if (viewController) {
      viewController.abort();
      viewController = null;
    }
    blogProgress.hidden = true;
    blogView.removeAttribute('aria-busy');
  }

  function showBlog(blog, { push = false, focus = false } = {}) {
    stopPendingView();
    const token = viewRequest;

    blogView.hidden = false;
    latestView.hidden = true;
    blogTitle.textContent = blog.title;
    renderMeta(blog);
    setSelectedBlog(blog.id);
    document.title = `${blog.title} · Webring Daily`;
    if (!compactQuery.matches) requestAnimationFrame(revealSelectedBlog);

    if (push) {
      const url = new URL(window.location.href);
      url.searchParams.set('blog', blog.id);
      window.history.pushState({ view: 'blog', id: blog.id }, '', url);
    }

    if (compactQuery.matches) closeSidebar();
    if (focus) blogTitle.focus();

    const cachedItems = itemCache.get(blog.id);
    if (cachedItems) {
      const count = renderItems(cachedItems, blog);
      setStatus(`${NUMBER_FMT.format(count)} item${count === 1 ? '' : 's'} in this feed`);
      blogEmpty.hidden = count !== 0;
      return;
    }

    blogItems.replaceChildren();
    blogEmpty.hidden = true;
    setStatus('');
    blogProgress.hidden = false;
    blogView.setAttribute('aria-busy', 'true');

    const controller = new AbortController();
    viewController = controller;
    const endpoint = new URL(`feeds/${encodeURIComponent(blog.id)}.json`, document.baseURI);

    fetch(endpoint, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (token !== viewRequest) return;
        const items = Array.isArray(data.items) ? data.items : [];
        itemCache.set(blog.id, items);
        const count = renderItems(items, blog);
        setStatus(`${NUMBER_FMT.format(count)} item${count === 1 ? '' : 's'} in this feed`);
        blogEmpty.hidden = count !== 0;
      })
      .catch((error) => {
        if (error.name === 'AbortError' || token !== viewRequest) return;
        blogItems.replaceChildren();
        blogEmpty.hidden = true;
        setStatus('Could not load this feed right now.');
        const feedUrl = safeHttpUrl(blog.feedUrl);
        if (feedUrl) {
          blogStatusLink.href = feedUrl;
          blogStatusLink.hidden = false;
        }
      })
      .finally(() => {
        if (token !== viewRequest) return;
        blogProgress.hidden = true;
        blogView.removeAttribute('aria-busy');
        if (viewController === controller) viewController = null;
      });
  }

  function showLatest({ push = false, focus = false } = {}) {
    stopPendingView();
    blogView.hidden = true;
    latestView.hidden = false;
    setSelectedBlog(null);
    document.title = 'Webring Daily';

    if (push) window.history.pushState({ view: 'latest' }, '', latestUrl);
    if (focus) latestHeading.focus();
  }

  function syncFromUrl({ focus = false } = {}) {
    const id = new URL(window.location.href).searchParams.get('blog');
    const blog = id ? getBlog(id) : null;
    if (blog) {
      showBlog(blog, { focus });
      return;
    }

    if (id) {
      const clean = new URL(window.location.href);
      clean.searchParams.delete('blog');
      window.history.replaceState({ view: 'latest' }, '', clean);
    }
    showLatest({ focus: false });
  }

  backButton.addEventListener('click', () => showLatest({ push: true, focus: true }));
  window.addEventListener('popstate', () => syncFromUrl({ focus: true }));

  if (blogList) {
    blogList.addEventListener('click', (event) => {
      const link = event.target.closest('.blog-link');
      if (!link) return;
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const blog = getBlog(link.dataset.blogId);
      if (!blog) return;
      event.preventDefault();
      showBlog(blog, { push: true, focus: true });
    });
  }

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) syncFromUrl();
  });

  syncFromUrl();
}
