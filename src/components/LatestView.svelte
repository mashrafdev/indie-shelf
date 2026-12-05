<script lang="ts">
  import { onMount } from 'svelte';
  import PostRow from './PostRow.svelte';
  import { t, tn } from '../lib/i18n.ts';
  import { toSearchKey } from '../lib/search.ts';
  import type { LatestViewProps } from '../lib/types.ts';

  let { posts, locale }: LatestViewProps = $props();

  // `hidden="until-found"` is only meaningful in browsers that fire beforematch.
  const supportsUntilFound =
    typeof HTMLElement !== 'undefined' && 'onbeforematch' in HTMLElement.prototype;

  const entries = $derived(
    (Array.isArray(posts) ? posts : []).map((post) => ({
      post,
      key: toSearchKey(`${post.title ?? ''} ${post.sourceName ?? ''}`),
    }))
  );

  // A fill can land between the router swapping in the rows and this island
  // hydrating. Read the field before Svelte renders so that input is adopted
  // instead of reset to the empty state.
  const initialQuery =
    typeof document === 'undefined'
      ? ''
      : document.querySelector<HTMLInputElement>('#q')?.value ?? '';

  let query = $state(initialQuery);
  let inputEl: HTMLInputElement | undefined = $state();
  let listEl: HTMLUListElement | undefined = $state();

  const queryKey = $derived(toSearchKey(query));
  const visible = $derived(
    entries.map((entry) => !queryKey || entry.key.includes(queryKey))
  );
  const shown = $derived(visible.filter(Boolean).length);
  const countLabel = $derived(tn(locale, 'home.count', shown));

  function hiddenFor(index: number): 'until-found' | '' | undefined {
    if (visible[index]) return undefined;
    return supportsUntilFound ? 'until-found' : '';
  }

  function inputValue(event: Event): string {
    return event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '';
  }

  function applyInput(event: Event): void {
    if (event instanceof InputEvent && !event.isComposing) query = inputValue(event);
  }

  function applyCompositionEnd(event: Event): void {
    query = inputValue(event);
  }

  function onKeydown(event: Event): void {
    if (!(event instanceof KeyboardEvent)) return;
    if (event.isComposing) return;
    if (event.key === 'Escape' && inputValue(event)) {
      event.preventDefault();
      query = '';
    }
  }

  function onClear(): void {
    query = '';
    inputEl?.focus();
  }

  function onBeforeMatch(event: Event): void {
    if (!(event.target instanceof HTMLElement) || !event.target.matches('.row')) return;
    if (query) query = '';
  }

  onMount(() => {
    // A fill can land between the router swapping in the rows and this island
    // hydrating; adopt the field's current value so that input is not lost.
    if (inputEl?.value) query = inputEl.value;

    const list = listEl;
    if (!list) return;

    const onImageError = (event: Event): void => {
      if (event.target instanceof HTMLImageElement) event.target.remove();
    };

    list.addEventListener('error', onImageError, true);
    list.addEventListener('beforematch', onBeforeMatch, true);

    return () => {
      list.removeEventListener('error', onImageError, true);
      list.removeEventListener('beforematch', onBeforeMatch, true);
    };
  });
</script>

<section class="latest-view" id="latest-view" aria-labelledby="latest-heading">
  <header class="stream-head">
    <div>
      <p class="eyebrow"><span aria-hidden="true">//</span> {t(locale, 'home.eyebrow')}</p>
      <h1 id="latest-heading" tabindex="-1">{t(locale, 'home.heading')}</h1>
      <p class="stream-sub">{t(locale, 'home.sub')}</p>
    </div>
  </header>

  <search class="filter-panel" aria-label={t(locale, 'home.searchRegion')}>
    <div class="controls">
      <label class="visually-hidden" for="q">{t(locale, 'home.searchLabel')}</label>
      <div class="search-field">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="6"></circle>
          <path d="m16 16 4 4"></path>
        </svg>
        <input
          id="q"
          name="q"
          type="search"
          placeholder={t(locale, 'home.searchPlaceholder')}
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="search"
          aria-controls="post-list"
          bind:this={inputEl}
          value={query}
          oninput={applyInput}
          oncompositionend={applyCompositionEnd}
          onkeydown={onKeydown}
        />
      </div>
      <span class="count" id="count" role="status" aria-atomic="true">
        {countLabel}
      </span>
      <button
        class="button clear-search"
        id="clear-search"
        type="button"
        aria-label={t(locale, 'home.clearLabel')}
        hidden={!query.trim()}
        onclick={onClear}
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
        <span>{t(locale, 'home.clear')}</span>
      </button>
    </div>
  </search>

  <ul class="list" id="post-list" role="list" aria-label={t(locale, 'home.listLabel')} bind:this={listEl}>
    {#each entries as entry, index (index)}
      <PostRow post={entry.post} hidden={hiddenFor(index)} highlight={query.trim()} />
    {/each}
  </ul>
  <p class="empty-state" id="empty-state" hidden={shown !== 0}>
    {t(locale, 'home.empty')}
  </p>
</section>
