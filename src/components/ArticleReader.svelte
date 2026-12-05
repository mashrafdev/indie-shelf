<script lang="ts">
  import { onMount } from 'svelte';
  import { articlePath } from '../lib/accounts.ts';
  import { readArticleItems } from '../lib/boundaries.ts';
  import { t } from '../lib/i18n.ts';
  import type { ArticleReaderProps } from '../lib/types.ts';
  import { safeHttpUrl, urlKey } from '../lib/urls.ts';
  import { sanitizeReaderHtml } from '../scripts/reader-sanitize.ts';

  interface ReaderFallback {
    reason: string;
    summary: string;
  }

  let { locale, account }: ArticleReaderProps = $props();

  const articleCache = new Map<string, Promise<Map<string, string> | null>>();

  const headingKey = (value: unknown): string =>
    String(value || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  let dialogEl: HTMLDialogElement | undefined = $state();
  let bodyEl: HTMLDivElement | undefined = $state();
  let closeButtonEl: HTMLButtonElement | undefined = $state();

  let title = $state('');
  let metaItems = $state<string[]>([]);
  let originalHref = $state('#');
  let status = $state('');
  let loading = $state(false);
  let fallback = $state<ReaderFallback | null>(null);
  let bodyHtml = $state('');

  let requestToken = 0;
  let triggerEl: HTMLElement | null = null;

  function loadArticles(blogId: string): Promise<Map<string, string> | null> {
    const cacheKey = `${account.id}/${blogId}`;
    const cached = articleCache.get(cacheKey);
    if (cached) return cached;

    const path = articlePath(account.id, blogId);

    const promise = fetch(new URL(path, document.baseURI), {
      headers: { accept: 'application/json' },
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data: unknown) => readArticleItems(data))
      .catch(() => {
        articleCache.delete(cacheKey);
        return null;
      });

    articleCache.set(cacheKey, promise);
    return promise;
  }

  function showReaderFallback(summary: string, reason: string): void {
    loading = false;
    status = t(locale, 'reader.unavailableStatus');
    bodyHtml = '';
    fallback = { reason, summary };
  }

  function showReaderContent(html: string, base: string, articleTitle: string): void {
    const fragment = sanitizeReaderHtml(html, base);
    const firstHeading = fragment.querySelector('h1, h2');
    if (firstHeading && headingKey(firstHeading.textContent) === headingKey(articleTitle)) {
      firstHeading.remove();
    }

    if (!fragment.childNodes.length) {
      showReaderFallback('', t(locale, 'reader.emptyReason'));
      return;
    }

    const holder = document.createElement('div');
    holder.append(fragment);
    bodyHtml = holder.innerHTML;
    fallback = null;
    loading = false;
    status = t(locale, 'reader.loadedStatus');
  }

  function openReader(row: HTMLElement, link: HTMLAnchorElement, original: string): void {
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
    title = articleTitle;
    metaItems = [site, date].filter(Boolean);
    originalHref = original;
    status = t(locale, 'reader.loadingStatus');
    loading = true;
    fallback = null;
    bodyHtml = '';

    if (dialogEl && !dialogEl.open) dialogEl.showModal();
    if (bodyEl) bodyEl.scrollTop = 0;

    if (!blogId) {
      showReaderFallback(summary, t(locale, 'reader.noBlogReason'));
      return;
    }

    loadArticles(blogId).then((articles) => {
      if (token !== requestToken || !dialogEl?.open) return;
      const html = articles?.get(urlKey(original, document.baseURI));
      if (!html) {
        showReaderFallback(summary, t(locale, 'reader.missingReason'));
        return;
      }
      showReaderContent(html, original, articleTitle);
    });
  }

  function closeReader(): void {
    if (dialogEl?.open) dialogEl.close();
  }

  onMount(() => {
    const dialog = dialogEl;
    const body = bodyEl;
    if (!dialog || !body) return;

    const controller = new AbortController();

    const onClose = (): void => {
      requestToken += 1;
      loading = false;
      status = '';
      bodyHtml = '';
      fallback = null;

      const returnTo = triggerEl;
      triggerEl = null;
      if (returnTo && returnTo.isConnected) returnTo.focus();
    };

    const onCloseClick = (): void => closeReader();

    const onImageError = (event: Event): void => {
      if (event.target instanceof HTMLImageElement) event.target.remove();
    };

    dialog.addEventListener('close', onClose);
    closeButtonEl?.addEventListener('click', onCloseClick);
    body.addEventListener('error', onImageError, true);

    // `closedby="any"` is not supported everywhere yet. Require the press and
    // the release to happen outside the panel, so selecting text inside the
    // article and dragging onto the backdrop does not dismiss it. Browsers
    // with native support keep their own light dismiss.
    if (
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
      let pressedOutside = false;

      const pointInReader = (event: PointerEvent): boolean => {
        const rect = dialog.getBoundingClientRect();
        return (
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        );
      };

      dialog.addEventListener(
        'pointerdown',
        (event) => {
          if (dialog.open) pressedOutside = !pointInReader(event);
        },
        { signal: controller.signal }
      );

      dialog.addEventListener(
        'pointerup',
        (event) => {
          if (dialog.open && pressedOutside && !pointInReader(event)) closeReader();
          pressedOutside = false;
        },
        { signal: controller.signal }
      );
    }

    document.addEventListener(
      'click',
      (event) => {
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
        if (!(link instanceof HTMLAnchorElement)) return;

        const row = link.closest<HTMLElement>('.row');
        if (!row?.dataset.blogId) return;

        const href = link.getAttribute('href');
        if (!href || href === '#') return;

        const original = safeHttpUrl(href);
        if (!original) return;

        event.preventDefault();
        openReader(row, link, original);
      },
      { signal: controller.signal }
    );

    return () => {
      controller.abort();
      dialog.removeEventListener('close', onClose);
      closeButtonEl?.removeEventListener('click', onCloseClick);
      body.removeEventListener('error', onImageError, true);
    };
  });
</script>

<dialog class="reader" id="reader" aria-labelledby="reader-title" closedby="any" bind:this={dialogEl}>
  <div class="reader-panel">
    <header class="reader-head">
      <div class="reader-heading">
        <p class="eyebrow"><span aria-hidden="true">//</span> {t(locale, 'reader.eyebrow')}</p>
        <h2 class="reader-title" id="reader-title" dir="auto">{title}</h2>
        <p class="reader-meta" id="reader-meta">{#each metaItems as item}<span dir="auto">{item}</span>{/each}</p>
      </div>
      <button
        class="button button-icon reader-close"
        id="reader-close"
        type="button"
        aria-label={t(locale, 'reader.close')}
        autofocus
        bind:this={closeButtonEl}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="m6 6 12 12M18 6 6 18"></path>
        </svg>
      </button>
    </header>
    <div
      class="reader-body"
      id="reader-body"
      tabindex="-1"
      dir="auto"
      aria-busy={loading ? 'true' : undefined}
      bind:this={bodyEl}
    >
      {#if loading}
        <p class="reader-state">{t(locale, 'reader.loading')}</p>
      {:else if fallback}
        <div class="reader-state">
          <strong>{t(locale, 'reader.unavailableHead')}</strong>
          <p>{fallback.reason}</p>
          {#if fallback.summary}<p dir="auto">{fallback.summary}</p>{/if}
        </div>
      {:else}
        {@html bodyHtml}
      {/if}
    </div>
    <footer class="reader-foot">
      <p class="reader-foot-note">{t(locale, 'reader.footNote')}</p>
      <a
        class="button button-primary reader-original"
        id="reader-original"
        href={originalHref}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t(locale, 'reader.openOriginal')}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M7 17 17 7"></path>
          <path d="M8 7h9v9"></path>
        </svg>
      </a>
    </footer>
    <p class="visually-hidden" id="reader-status" role="status" aria-atomic="true">{status}</p>
  </div>
</dialog>
