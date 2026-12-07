import { articleKeyHash, articlePath } from '../lib/accounts.ts';
import { readArticleBody } from '../lib/boundaries.ts';
import { langForContent } from '../lib/content-lang.ts';
import { localeOf, t, type Locale } from '../lib/i18n.ts';
import { safeHttpUrl, urlKey } from '../lib/urls.ts';
import { sanitizeReaderHtml } from './reader-sanitize.ts';

interface ReaderFallback {
  reason: string;
  summary: string;
}

interface ReaderState {
  title: string;
  meta: string[];
  original: string;
  summary: string;
  status: string;
  loading: boolean;
  fallback: ReaderFallback | null;
  hasContent: boolean;
  /** Language of the article body when it differs from the page (#47). */
  bodyLang?: Locale;
}

interface ReaderNodes {
  reader: HTMLDialogElement;
  account: string;
  title: HTMLElement;
  meta: HTMLElement;
  body: HTMLElement;
  status: HTMLElement;
  original: HTMLAnchorElement;
  close: HTMLButtonElement;
}

const initialState = (): ReaderState => ({
  title: '',
  meta: [],
  original: '#',
  summary: '',
  status: '',
  loading: false,
  fallback: null,
  hasContent: false,
});

// Element count, not byte size, is what freezes the tab on pathological
// articles (#33): the largest real article has ~1,400 elements, so a
// 3,000-element cap covers real content with headroom while keeping the
// dialog responsive. Content is appended in per-frame chunks so the
// reader stays dismissible while a large article renders.
const MAX_READER_ELEMENTS = 3000;
const RENDER_CHUNK_ELEMENTS = 500;

let renderingContent = false;

// An article counts as readable only when something would actually show:
// non-whitespace text or surviving media. Empty elements (`<p><br></p>`,
// `<p>&nbsp;</p>`) sanitize to nodes but render as a blank sheet (#30).
const MEDIA_SELECTOR = 'img, video, audio, iframe';

function hasVisibleContent(root: ParentNode): boolean {
  const text = (root.textContent ?? '').replace(/[\u200b\ufeff]/g, '').trim();
  if (text) return true;
  return root.querySelector(MEDIA_SELECTOR) !== null;
}

// Per-article files are cached by path across navigations (#69).
const articleCache = new Map<string, Promise<string | null>>();
const initializedReaders = new WeakSet<HTMLDialogElement>();

let nodes: ReaderNodes | null = null;
let state: ReaderState = initialState();
let requestToken = 0;
let triggerEl: HTMLElement | null = null;
let listening = false;

const currentLocale = () => localeOf(document.documentElement.lang);

const headingKey = (value: unknown): string =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

function resolveNodes(): ReaderNodes | null {
  const reader = document.querySelector<HTMLDialogElement>('#reader');
  const title = document.querySelector<HTMLElement>('#reader-title');
  const meta = document.querySelector<HTMLElement>('#reader-meta');
  const body = document.querySelector<HTMLElement>('#reader-body');
  const status = document.querySelector<HTMLElement>('#reader-status');
  const original = document.querySelector<HTMLAnchorElement>('#reader-original');
  const close = document.querySelector<HTMLButtonElement>('#reader-close');
  if (!reader || !title || !meta || !body || !status || !original || !close) return null;
  if (typeof reader.showModal !== 'function') return null;

  return {
    reader,
    account: reader.dataset.account ?? '',
    title,
    meta,
    body,
    status,
    original,
    close,
  };
}

function paragraph(text: string): HTMLParagraphElement {
  const element = document.createElement('p');
  element.textContent = text;
  return element;
}

function setLang(element: HTMLElement, lang: Locale | undefined): void {
  if (lang) element.lang = lang;
  else element.removeAttribute('lang');
}

function render(target: ReaderNodes): void {
  const locale = currentLocale();

  target.title.textContent = state.title;
  setLang(target.title, langForContent(state.title, locale));
  target.original.setAttribute('href', state.original);
  target.status.textContent = state.status;

  const metaItems = state.meta.map((item) => {
    const span = document.createElement('span');
    span.dir = 'auto';
    setLang(span, langForContent(item, locale));
    span.textContent = item;
    return span;
  });
  target.meta.replaceChildren(...metaItems);

  // The article container carries the body's language; the loading and
  // fallback chrome is page-language copy, so it stays untagged (the
  // fallback summary tags itself below).
  setLang(target.body, state.loading || state.fallback ? undefined : state.bodyLang);

  if (state.loading) target.body.setAttribute('aria-busy', 'true');
  else target.body.removeAttribute('aria-busy');

  if (state.loading) {
    const message = paragraph(t(locale, 'reader.loading'));
    message.className = 'reader-state';
    target.body.replaceChildren(message);
    return;
  }

  if (state.fallback) {
    const wrapper = document.createElement('div');
    wrapper.className = 'reader-state';

    const heading = document.createElement('strong');
    heading.textContent = t(locale, 'reader.unavailableHead');

    wrapper.append(heading, paragraph(state.fallback.reason));

    if (state.fallback.summary) {
      const summary = paragraph(state.fallback.summary);
      summary.dir = 'auto';
      setLang(summary, langForContent(state.fallback.summary, locale));
      wrapper.append(summary);
    }

    const originalLink = document.createElement('a');
    originalLink.setAttribute('href', state.original);
    originalLink.setAttribute('target', '_blank');
    originalLink.setAttribute('rel', 'noopener noreferrer');
    originalLink.textContent = t(locale, 'reader.openOriginal');
    const originalParagraph = document.createElement('p');
    originalParagraph.append(originalLink);
    wrapper.append(originalParagraph);

    target.body.replaceChildren(wrapper);
    return;
  }

  // Article content is appended by showContent in chunks; render only
  // clears the body for the empty (closed) state.
  if (!state.hasContent) target.body.replaceChildren();
}

function showFallback(summary: string, reason: string): void {
  state = {
    ...state,
    loading: false,
    status: t(currentLocale(), 'reader.unavailableStatus'),
    hasContent: false,
    fallback: { reason, summary },
  };
  if (nodes) render(nodes);
}

function truncationNotice(): HTMLParagraphElement {
  const locale = currentLocale();
  const notice = document.createElement('p');
  notice.className = 'reader-truncated';
  notice.append(document.createTextNode(`${t(locale, 'reader.truncatedNotice')} `));
  const link = document.createElement('a');
  link.setAttribute('href', state.original);
  link.setAttribute('target', '_blank');
  link.setAttribute('rel', 'noopener noreferrer');
  link.textContent = t(locale, 'reader.openOriginal');
  notice.append(link);
  return notice;
}

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });

// Append the sanitized fragment in per-frame chunks (never serializing
// and re-parsing it), so even a capped article cannot block dismissal
// behind one long layout task (#33).
async function appendFragment(
  target: ReaderNodes,
  fragment: DocumentFragment,
  token: number,
): Promise<void> {
  renderingContent = true;
  target.body.replaceChildren();
  try {
    while (fragment.firstChild) {
      let budget = RENDER_CHUNK_ELEMENTS;
      while (fragment.firstChild && budget > 0) {
        const node = fragment.firstChild;
        const size = node instanceof Element ? 1 + node.querySelectorAll('*').length : 1;
        target.body.append(node);
        budget -= size;
      }
      if (!fragment.firstChild) break;
      await nextFrame();
      if (token !== requestToken || !target.reader.open) return;
    }
  } finally {
    renderingContent = false;
  }

  if (token !== requestToken || !target.reader.open) return;
  if (!hasVisibleContent(target.body)) {
    showFallback(state.summary, t(currentLocale(), 'reader.blankReason'));
  }
}

function showContent(
  html: string,
  base: string,
  articleTitle: string,
  summary: string,
  token: number,
): void {
  const fragment = sanitizeReaderHtml(html, base);
  // Headings were demoted during sanitization (#34), so a title-duplicating
  // h1/h2 now arrives as h2/h3.
  const firstHeading = fragment.querySelector('h2, h3');
  if (firstHeading && headingKey(firstHeading.textContent) === headingKey(articleTitle)) {
    firstHeading.remove();
  }

  if (!fragment.childNodes.length) {
    showFallback(summary, t(currentLocale(), 'reader.emptyReason'));
    return;
  }

  if (!hasVisibleContent(fragment)) {
    showFallback(summary, t(currentLocale(), 'reader.blankReason'));
    return;
  }

  // Keep the first MAX_READER_ELEMENTS elements in document order
  // (ancestors precede descendants, so the kept prefix stays a valid
  // tree) and mark the cut with a visible notice (#33).
  const elements = fragment.querySelectorAll('*');
  const truncated = elements.length > MAX_READER_ELEMENTS;
  if (truncated) {
    for (let index = MAX_READER_ELEMENTS; index < elements.length; index += 1) {
      elements[index]?.remove();
    }
    fragment.append(truncationNotice());
  }

  state = {
    ...state,
    hasContent: true,
    bodyLang: langForContent(fragment.textContent ?? '', currentLocale()),
    fallback: null,
    loading: false,
    status: t(currentLocale(), truncated ? 'reader.truncatedStatus' : 'reader.loadedStatus'),
  };
  if (!nodes) return;
  render(nodes);
  void appendFragment(nodes, fragment, token);
}

function fetchArticleFile(path: string): Promise<string | null> {
  const cached = articleCache.get(path);
  if (cached) return cached;

  const promise = fetch(new URL(path, document.baseURI), {
    headers: { accept: 'application/json' },
  })
    .then((response) => {
      // A 404 is a definitive "not stored"; other failures may be
      // transient, so they clear the cache for a later retry.
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((data: unknown) => readArticleBody(data))
    .catch(() => {
      articleCache.delete(path);
      return null;
    });

  articleCache.set(path, promise);
  return promise;
}

// Fetch only the opened article's file (#69). Stored keys keep their URL
// fragment (fragment-distinct posts stay distinct); when the exact key
// misses, retry with the hashless key so links carrying an extra
// fragment still find their article.
async function loadArticle(
  account: string,
  blogId: string,
  original: string,
): Promise<string | null> {
  const key = urlKey(original, document.baseURI);
  const html = await fetchArticleFile(articlePath(account, blogId, await articleKeyHash(key)));
  if (html !== null) return html;

  const hashlessKey = key.split('#')[0] || key;
  if (hashlessKey === key) return null;
  return fetchArticleFile(articlePath(account, blogId, await articleKeyHash(hashlessKey)));
}

function openReader(
  target: ReaderNodes,
  row: HTMLElement,
  link: HTMLAnchorElement,
  original: string,
): void {
  const locale = currentLocale();
  const blogId = row.dataset.blogId || '';
  const articleTitle = link.textContent?.trim() || t(locale, 'reader.article');
  const site =
    row.querySelector<HTMLElement>('.row-source-name')?.textContent?.trim() ||
    row.querySelector<HTMLElement>('.meta a')?.textContent?.trim() ||
    document.querySelector<HTMLElement>('#blog-title')?.textContent?.trim() ||
    '';
  const date = row.querySelector<HTMLElement>('.meta time')?.textContent?.trim() || '';
  const summary = row.querySelector<HTMLElement>('.desc')?.textContent?.trim() || '';

  requestToken += 1;
  const token = requestToken;

  triggerEl = link;
  state = {
    title: articleTitle,
    meta: [site, date].filter(Boolean),
    original,
    summary,
    status: t(locale, 'reader.loadingStatus'),
    loading: true,
    fallback: null,
    hasContent: false,
  };
  render(target);

  if (!target.reader.open) target.reader.showModal();
  target.body.scrollTop = 0;

  if (!blogId || !target.account) {
    showFallback(summary, t(locale, 'reader.noBlogReason'));
    return;
  }

  loadArticle(target.account, blogId, original).then((html) => {
    if (token !== requestToken || !target.reader.open) return;
    if (!html) {
      showFallback(summary, t(locale, 'reader.missingReason'));
      return;
    }
    showContent(html, original, articleTitle, summary, token);
  });
}

function closeReader(): void {
  const target = nodes;
  if (target?.reader.open) target.reader.close();
}

function bindDocumentClick(): void {
  if (listening) return;
  listening = true;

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

    const eventTarget = event.target instanceof Element ? event.target : null;
    const link = eventTarget?.closest('a.title');
    if (!(link instanceof HTMLAnchorElement)) return;

    const row = link.closest<HTMLElement>('.row');
    if (!row?.dataset.blogId) return;

    const href = link.getAttribute('href');
    if (!href || href === '#') return;

    const original = safeHttpUrl(href);
    if (!original) return;

    // ClientRouter replaces <body>, so resolve the current dialog per event.
    const target = resolveNodes();
    if (!target) return;
    nodes = target;

    event.preventDefault();
    openReader(target, row, link, original);
  });
}

export function initReader(): void {
  const target = resolveNodes();
  if (!target) return;

  nodes = target;
  bindDocumentClick();

  if (initializedReaders.has(target.reader)) return;
  initializedReaders.add(target.reader);

  const onClose = (): void => {
    requestToken += 1;
    state = {
      ...state,
      loading: false,
      status: '',
      fallback: null,
      hasContent: false,
      bodyLang: undefined,
    };
    render(target);

    const returnTo = triggerEl;
    triggerEl = null;
    if (returnTo?.isConnected) returnTo.focus();
  };

  target.reader.addEventListener('close', onClose);
  target.close.addEventListener('click', closeReader);

  // Broken images are removed by images.ts after render; if that empties
  // the article (an image-only post whose image 404s), swap the blank
  // sheet for the fallback instead of claiming success (#30).
  const bodyObserver = new MutationObserver(() => {
    if (
      renderingContent ||
      state.loading ||
      state.fallback ||
      !state.hasContent ||
      !target.reader.open
    )
      return;
    if (!hasVisibleContent(target.body)) {
      showFallback(state.summary, t(currentLocale(), 'reader.blankReason'));
    }
  });
  bodyObserver.observe(target.body, { childList: true, subtree: true });
  target.body.addEventListener('click', (event) => {
    const eventTarget = event.target instanceof Element ? event.target : null;
    const link = eventTarget?.closest('a[href^="#reader-article-"]');
    if (!(link instanceof HTMLAnchorElement)) return;

    const id = link.getAttribute('href')?.slice(1) || '';
    if (!id) return;
    const destination =
      target.body.querySelector(`[id="${CSS.escape(id)}"]`) ||
      (document.getElementById(id)?.closest('#reader-body') ? document.getElementById(id) : null);
    if (!destination) return;

    event.preventDefault();
    destination.scrollIntoView({ block: 'start' });
    if (destination instanceof HTMLElement) {
      destination.setAttribute('tabindex', '-1');
      destination.focus({ preventScroll: true });
    }
  });

  // `closedby="any"` is not supported everywhere yet. Require the press and
  // the release to happen outside the panel, so selecting text inside the
  // article and dragging onto the backdrop does not dismiss it. Browsers
  // with native support keep their own light dismiss.
  if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
    let pressedOutside = false;

    const pointInReader = (event: PointerEvent): boolean => {
      const rect = target.reader.getBoundingClientRect();
      return (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
    };

    target.reader.addEventListener('pointerdown', (event) => {
      if (target.reader.open) pressedOutside = !pointInReader(event);
    });

    target.reader.addEventListener('pointerup', (event) => {
      if (target.reader.open && pressedOutside && !pointInReader(event)) closeReader();
      pressedOutside = false;
    });
  }
}
