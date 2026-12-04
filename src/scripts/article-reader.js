import { safeHttpUrl, urlKey } from '../lib/urls.js';
import { sanitizeReaderHtml } from './reader-sanitize.js';
import { getBlog } from './sidebar.js';

const articleCache = new Map();
let readerDelegation = null;

const headingKey = (value) =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export function initArticleReader() {
  // ClientRouter swaps <body>, so drop the previous document-level listener
  // instead of leaving it bound to the detached reader element.
  readerDelegation?.abort();
  readerDelegation = null;

  const reader = document.querySelector('#reader');
  const readerTitle = document.querySelector('#reader-title');
  const readerMeta = document.querySelector('#reader-meta');
  const readerBody = document.querySelector('#reader-body');
  const readerStatus = document.querySelector('#reader-status');
  const readerOriginal = document.querySelector('#reader-original');
  const readerClose = document.querySelector('#reader-close');
  if (
    !reader ||
    !readerTitle ||
    !readerMeta ||
    !readerBody ||
    !readerStatus ||
    !readerOriginal ||
    !readerClose ||
    typeof reader.showModal !== 'function'
  ) {
    return;
  }

  let readerRequest = 0;

  function loadArticles(blogId) {
    if (articleCache.has(blogId)) return articleCache.get(blogId);

    const promise = fetch(
      new URL(`articles/${encodeURIComponent(blogId)}.json`, document.baseURI),
      { headers: { accept: 'application/json' } }
    )
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data) => {
        const items = data && typeof data.items === 'object' && data.items ? data.items : {};
        return new Map(Object.entries(items));
      })
      .catch(() => {
        articleCache.delete(blogId);
        return null;
      });

    articleCache.set(blogId, promise);
    return promise;
  }

  function readerMetaItem(text) {
    const span = document.createElement('span');
    span.textContent = text;
    return span;
  }

  function makeReaderLoading() {
    const state = document.createElement('p');
    state.className = 'reader-state';
    state.textContent = 'Loading the full article…';
    return state;
  }

  function showReaderFallback(summary, reason) {
    readerBody.removeAttribute('aria-busy');
    readerStatus.textContent = 'The full article is unavailable here.';

    const state = document.createElement('div');
    state.className = 'reader-state';
    const heading = document.createElement('strong');
    heading.textContent = 'Full text unavailable';
    const message = document.createElement('p');
    message.textContent = reason;
    state.append(heading, message);

    if (summary) {
      const excerpt = document.createElement('p');
      excerpt.textContent = summary;
      state.append(excerpt);
    }

    readerBody.replaceChildren(state);
  }

  function showReaderContent(html, base, title) {
    const fragment = sanitizeReaderHtml(html, base);
    const firstHeading = fragment.querySelector('h1, h2');
    if (firstHeading && headingKey(firstHeading.textContent) === headingKey(title)) {
      firstHeading.remove();
    }

    if (!fragment.childNodes.length) {
      showReaderFallback(
        '',
        'Miniflux stored an empty article body for this post. Open the original to keep reading.'
      );
      return;
    }

    readerBody.replaceChildren(fragment);
    readerBody.removeAttribute('aria-busy');
    readerStatus.textContent = 'Full article loaded.';
  }

  function openReader(row, link, original) {
    const blogId = row.dataset.blogId || '';
    const title = link.textContent.trim() || 'Article';
    const blog = getBlog(blogId);
    const site =
      row.querySelector('.row-source-name')?.textContent.trim() ||
      row.querySelector('.meta a')?.textContent.trim() ||
      blog?.title ||
      '';
    const date = row.querySelector('.meta time')?.textContent.trim() || '';
    const summary = row.querySelector('.desc')?.textContent.trim() || '';

    readerRequest += 1;
    const token = readerRequest;

    readerTitle.textContent = title;
    readerMeta.replaceChildren();
    if (site) readerMeta.append(readerMetaItem(site));
    if (date) readerMeta.append(readerMetaItem(date));
    readerOriginal.href = original;
    readerStatus.textContent = 'Loading the full article.';
    readerBody.setAttribute('aria-busy', 'true');
    readerBody.replaceChildren(makeReaderLoading());

    if (!reader.open) reader.showModal();
    readerBody.scrollTop = 0;

    if (!blogId) {
      showReaderFallback(
        summary,
        'This post is not linked to a stored blog feed, so its full text is not available here.'
      );
      return;
    }

    loadArticles(blogId).then((articles) => {
      if (token !== readerRequest || !reader.open) return;
      const html = articles?.get(urlKey(original, document.baseURI));
      if (!html) {
        showReaderFallback(
          summary,
          'Miniflux did not store the article body for this post, or it has not been fetched yet. Open the original to keep reading.'
        );
        return;
      }
      showReaderContent(html, original, title);
    });
  }

  function closeReader() {
    if (reader.open) reader.close();
  }

  readerClose.addEventListener('click', closeReader);

  reader.addEventListener('close', () => {
    readerRequest += 1;
    readerBody.removeAttribute('aria-busy');
    readerStatus.textContent = '';
  });

  readerBody.addEventListener(
    'error',
    (event) => {
      if (event.target instanceof HTMLImageElement) event.target.remove();
    },
    true
  );

  // `closedby="any"` is not supported everywhere yet. Require the press and
  // the release to happen outside the panel, so selecting text inside the
  // article and dragging onto the backdrop does not dismiss it. Browsers
  // with native support keep their own light dismiss.
  if (
    typeof HTMLDialogElement !== 'undefined' &&
    !('closedBy' in HTMLDialogElement.prototype)
  ) {
    let readerPressedOutside = false;

    const pointInReader = (event) => {
      const rect = reader.getBoundingClientRect();
      return (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
    };

    reader.addEventListener('pointerdown', (event) => {
      if (reader.open) readerPressedOutside = !pointInReader(event);
    });

    reader.addEventListener('pointerup', (event) => {
      if (reader.open && readerPressedOutside && !pointInReader(event)) closeReader();
      readerPressedOutside = false;
    });
  }

  readerDelegation = new AbortController();
  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    const link = target?.closest('a.title');
    if (!link) return;

    const row = link.closest('.row');
    if (!row?.dataset.blogId) return;

    const href = link.getAttribute('href');
    if (!href || href === '#') return;

    const original = safeHttpUrl(href);
    if (!original) return;

    event.preventDefault();
    openReader(row, link, original);
  }, { signal: readerDelegation.signal });
}
