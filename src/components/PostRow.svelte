<script lang="ts">
  import { highlightParts } from '../lib/highlight.ts';
  import type { PostRowProps } from '../lib/types.ts';

  let { post, variant = 'latest', hidden = undefined, highlight = '' }: PostRowProps = $props();

  const showSource = variant !== 'blog';
  const titleParts = $derived(highlightParts(post.title, highlight));
  const sourceParts = $derived(highlightParts(post.sourceName, highlight));

  // Rows are server-rendered without hydration, so broken images need an inline
  // handler. Svelte strips event attributes from SSR output, so build the tag.
  const escapeAttribute = (value: string): string =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const avatarTag = (icon: string): string =>
    `<img class="row-avatar-img" src="${escapeAttribute(icon)}" alt="" width="16" height="16" loading="lazy" decoding="async" onerror="this.remove()">`;

  const thumbTag = (image: string, isLcp: boolean): string =>
    `<img class="thumb" src="${escapeAttribute(image)}" alt="" width="80" height="80"${
      isLcp ? ' fetchpriority="high"' : ' loading="lazy"'
    } decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`;
</script>

<li class="row" data-blog-id={post.blogId} {hidden}>
  <div class="row-inner">
    <div class="body">
      <h2>
        <a class="title" href={post.postUrl} dir="auto">{#each titleParts as part}{#if part.match}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</a>
      </h2>
      {#if showSource}
        <p class="meta">
          <a class="row-source" href={post.siteHref}>
            <span class="row-avatar" aria-hidden="true">
              {#if post.sourceIcon}
                {@html avatarTag(post.sourceIcon)}
              {/if}
              <span class="row-avatar-initial">{post.sourceInitial}</span>
            </span>
            <span class="row-source-name" dir="auto">{#each sourceParts as part}{#if part.match}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</span>
          </a>
          {#if post.dateLabel}
            <span aria-hidden="true">·</span>
            <time datetime={post.date}>{post.dateLabel}</time>
          {/if}
        </p>
      {:else if post.dateLabel}
        <p class="meta">
          <time datetime={post.date}>{post.dateLabel}</time>
        </p>
      {/if}
      {#if post.desc}
        <p class="desc" dir="auto">{post.desc}</p>
      {/if}
    </div>
    {#if post.imageUrl}
      {@html thumbTag(post.imageUrl, post.isLcp)}
    {/if}
    <span class="row-arrow" aria-hidden="true">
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
    </span>
  </div>
</li>
