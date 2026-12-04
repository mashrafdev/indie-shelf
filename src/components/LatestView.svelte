<script>
  import { onMount } from 'svelte';
  import PostRow from './PostRow.svelte';
  import { toSearchKey } from '../lib/search.js';

  let { posts } = $props();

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
    typeof document === 'undefined' ? '' : document.querySelector('#q')?.value ?? '';

  let query = $state(initialQuery);
  let inputEl;
  let listEl;

  const queryKey = $derived(toSearchKey(query));
  const visible = $derived(
    entries.map((entry) => !queryKey || entry.key.includes(queryKey))
  );
  const shown = $derived(visible.filter(Boolean).length);

  function hiddenFor(index) {
    if (visible[index]) return undefined;
    return supportsUntilFound ? 'until-found' : '';
  }

  function applyInput(event) {
    if (!event.isComposing) query = event.currentTarget.value;
  }

  function applyCompositionEnd(event) {
    query = event.currentTarget.value;
  }

  function onKeydown(event) {
    if (event.isComposing) return;
    if (event.key === 'Escape' && event.currentTarget.value) {
      event.preventDefault();
      query = '';
    }
  }

  function onClear() {
    query = '';
    inputEl?.focus();
  }

  function onBeforeMatch(event) {
    if (!(event.target instanceof HTMLElement) || !event.target.matches('.row')) return;
    if (query) query = '';
  }

  onMount(() => {
    // A fill can land between the router swapping in the rows and this island
    // hydrating; adopt the field's current value so that input is not lost.
    if (inputEl?.value) query = inputEl.value;

    if (!listEl) return;

    const onImageError = (event) => {
      if (event.target instanceof HTMLImageElement) event.target.remove();
    };

    listEl.addEventListener('error', onImageError, true);
    listEl.addEventListener('beforematch', onBeforeMatch, true);

    return () => {
      listEl.removeEventListener('error', onImageError, true);
      listEl.removeEventListener('beforematch', onBeforeMatch, true);
    };
  });
</script>

<section class="latest-view" id="latest-view" aria-labelledby="latest-heading">
  <header class="stream-head">
    <div>
      <p class="eyebrow"><span aria-hidden="true">//</span> The daily edition</p>
      <h1 id="latest-heading" tabindex="-1">Latest posts</h1>
      <p class="stream-sub">
        One story from each corner of the personal web, refreshed twice a day.
      </p>
    </div>
  </header>

  <search class="filter-panel" aria-label="Search posts">
    <div class="controls">
      <label class="visually-hidden" for="q">Search posts by title or blog name</label>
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
          placeholder="Search titles and blogs…"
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
        {shown} {shown === 1 ? 'post' : 'posts'}
      </span>
      <button
        class="button clear-search"
        id="clear-search"
        type="button"
        aria-label="Clear search"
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
        <span>Clear</span>
      </button>
    </div>
  </search>

  <ul class="list" id="post-list" role="list" aria-label="Latest posts" bind:this={listEl}>
    {#each entries as entry, index (index)}
      <PostRow post={entry.post} hidden={hiddenFor(index)} highlight={query.trim()} />
    {/each}
  </ul>
  <p class="empty-state" id="empty-state" hidden={shown !== 0}>
    No posts match those filters.
  </p>
</section>
