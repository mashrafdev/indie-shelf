import {
  iframeAttributes,
  mediaAttributes,
  resolveEmbedSrc,
  resolveMediaSrc,
} from '../lib/embeds.ts';
import {
  isValidMedia,
  isValidMimeType,
  isValidSizes,
  resolveImageSource,
  sanitizeSrcset,
} from '../lib/srcset.ts';
import { isPrivateHost } from '../lib/urls.ts';

const READER_TAGS = new Set([
  'a',
  'abbr',
  'article',
  'aside',
  'b',
  'blockquote',
  'br',
  'caption',
  'cite',
  'code',
  'dd',
  'del',
  'details',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'main',
  'mark',
  'ol',
  'p',
  'picture',
  'pre',
  'q',
  's',
  'samp',
  'section',
  'small',
  'source',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'time',
  'tr',
  'u',
  'ul',
  'var',
]);

const READER_BLOCKED_TAGS = new Set([
  'applet',
  'area',
  'audio',
  'base',
  'button',
  'canvas',
  'dialog',
  'embed',
  'form',
  'frame',
  'frameset',
  'iframe',
  'input',
  'link',
  'map',
  'math',
  'meta',
  'noscript',
  'object',
  'option',
  'script',
  'select',
  'style',
  'svg',
  'template',
  'textarea',
  'track',
  'video',
]);

const READER_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'title']),
  img: new Set(['src', 'srcset', 'sizes', 'alt', 'title', 'width', 'height']),
  source: new Set(['srcset', 'sizes', 'media', 'type']),
  time: new Set(['datetime']),
  ol: new Set(['start']),
  th: new Set(['colspan', 'rowspan', 'scope']),
  td: new Set(['colspan', 'rowspan']),
  blockquote: new Set(['cite']),
  q: new Set(['cite']),
};

const decodeFragment = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const readerAnchorId = (rawId: string): string => `reader-article-${encodeURIComponent(rawId)}`;

const readerUrl = (value: unknown, base: string, allowMailto = false): string => {
  if (typeof value !== 'string' || !value.trim()) return '';
  const raw = value.trim();
  if (raw.startsWith('#')) {
    const fragment = decodeFragment(
      [...raw.slice(1)]
        .filter((char) => {
          const code = char.codePointAt(0) || 0;
          return code > 32 && code !== 127;
        })
        .join(''),
    );
    return fragment ? `#${readerAnchorId(fragment)}` : '';
  }
  try {
    const url = new URL(raw, base || undefined);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      if (url.hash && base) {
        try {
          const baseUrl = new URL(base);
          if (
            url.origin === baseUrl.origin &&
            url.pathname === baseUrl.pathname &&
            url.search === baseUrl.search
          ) {
            return `#${readerAnchorId(decodeFragment(url.hash.slice(1)))}`;
          }
        } catch {
          // Fall through to the absolute URL.
        }
      }
      return url.href;
    }
    if (allowMailto && url.protocol === 'mailto:') return url.href;
  } catch {
    // Ignore malformed URLs.
  }
  return '';
};

const embedPlaceholder = (node: Element, base: string): Element | null => {
  const source = node.querySelector('source');
  const src =
    node.getAttribute('src') || node.getAttribute('data') || source?.getAttribute('src') || '';
  const url = readerUrl(src, base);
  if (!url || url.startsWith('#')) return null;
  // A placeholder must not republish a private-host media URL either (#74).
  try {
    if (isPrivateHost(new URL(url).hostname)) return null;
  } catch {
    return null;
  }

  const paragraph = document.createElement('p');
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('target', '_blank');
  link.setAttribute('rel', 'noopener noreferrer');
  try {
    link.textContent = new URL(url).hostname;
  } catch {
    link.textContent = url;
  }
  paragraph.append(link);
  return paragraph;
};

// Allowlisted embeds are rebuilt from the shared enforced attribute sets,
// so no feed-supplied attribute (handlers, style, srcdoc) can survive.
const enforcedIframe = (node: Element, base: string): Element | null => {
  if (node.hasAttribute('srcdoc')) return null;
  const embed = resolveEmbedSrc(node.getAttribute('src'), base);
  if (!embed) return null;
  const frame = document.createElement('iframe');
  const attrs = iframeAttributes(embed, {
    title: node.getAttribute('title') ?? undefined,
    width: node.getAttribute('width') ?? undefined,
    height: node.getAttribute('height') ?? undefined,
  });
  for (const [name, value] of Object.entries(attrs)) frame.setAttribute(name, value);
  return frame;
};

const enforcedMedia = (node: Element, base: string): Element | null => {
  const tag = node.localName === 'audio' ? 'audio' : 'video';
  const srcAttr = node.getAttribute('src') ?? '';
  let candidate = srcAttr.trim() ? srcAttr : '';
  if (!candidate) {
    // Mirror the build layer: without a `src` attribute, preserve the
    // first `<source>` child that resolves to https.
    let firstSource = '';
    for (const source of node.querySelectorAll('source')) {
      const sourceSrc = source.getAttribute('src') ?? '';
      if (!firstSource && sourceSrc) firstSource = sourceSrc;
      if (sourceSrc && resolveMediaSrc(sourceSrc, base)) {
        candidate = sourceSrc;
        break;
      }
    }
    if (!candidate) candidate = firstSource;
  }
  const src = resolveMediaSrc(candidate, base);
  if (!src) return null;
  const media = document.createElement(tag);
  const attrs = mediaAttributes(
    tag,
    src,
    {
      width: node.getAttribute('width') ?? undefined,
      height: node.getAttribute('height') ?? undefined,
      poster: node.getAttribute('poster') ?? undefined,
    },
    base,
  );
  for (const [name, value] of Object.entries(attrs)) media.setAttribute(name, value);
  return media;
};

// The build already sanitizes every stored article. Re-check before
// insertion as a second line of defence, because the HTML comes from
// third-party feeds.
export function sanitizeReaderHtml(html: unknown, base: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = typeof html === 'string' ? html : '';
  const fragment = template.content;

  const clean = (parent: ParentNode): void => {
    for (const node of [...parent.childNodes]) {
      if (node.nodeType === Node.COMMENT_NODE) {
        node.remove();
        continue;
      }
      if (!(node instanceof Element)) continue;

      const tag = node.localName;
      if (tag === 'iframe' || tag === 'video' || tag === 'audio') {
        const enforced = tag === 'iframe' ? enforcedIframe(node, base) : enforcedMedia(node, base);
        const replacement = enforced ?? embedPlaceholder(node, base);
        if (replacement) node.replaceWith(replacement);
        else node.remove();
        continue;
      }
      if (tag === 'embed' || tag === 'object') {
        const placeholder = embedPlaceholder(node, base);
        if (placeholder) node.replaceWith(placeholder);
        else node.remove();
        continue;
      }
      if (!READER_TAGS.has(tag)) {
        if (READER_BLOCKED_TAGS.has(tag)) {
          node.remove();
          continue;
        }
        clean(node);
        node.replaceWith(...node.childNodes);
        continue;
      }

      // Lazy-load data-* attributes are read before the allowlist pass
      // below removes them (#32).
      const rawImage =
        tag === 'img' || tag === 'source'
          ? {
              src: node.getAttribute('src'),
              srcset: node.getAttribute('srcset'),
              sizes: node.getAttribute('sizes'),
              media: node.getAttribute('media'),
              type: node.getAttribute('type'),
              dataSrc: node.getAttribute('data-src'),
              dataOriginal: node.getAttribute('data-original'),
              dataLazySrc: node.getAttribute('data-lazy-src'),
              dataSrcset: node.getAttribute('data-srcset'),
            }
          : null;

      const allowed = READER_ATTRS[tag] || new Set<string>();
      for (const attribute of [...node.attributes]) {
        const name = attribute.name.toLowerCase();
        if (name === 'id') {
          node.setAttribute('id', readerAnchorId(attribute.value));
          continue;
        }
        if (name === 'name' && tag === 'a') {
          node.setAttribute('id', readerAnchorId(attribute.value));
          node.removeAttribute(attribute.name);
          continue;
        }
        if (!allowed.has(name)) {
          node.removeAttribute(attribute.name);
          continue;
        }
        if (
          (name === 'width' || name === 'height' || name === 'colspan' || name === 'rowspan') &&
          !/^\d{1,5}$/.test(attribute.value)
        ) {
          node.removeAttribute(attribute.name);
        }
      }

      if (tag === 'a') {
        const href = readerUrl(node.getAttribute('href'), base, true);
        if (href) {
          node.setAttribute('href', href);
          if (href.startsWith('#reader-article-')) {
            node.removeAttribute('target');
            node.removeAttribute('rel');
          } else {
            node.setAttribute('target', '_blank');
            node.setAttribute('rel', 'noopener noreferrer');
          }
        } else {
          node.removeAttribute('href');
          node.removeAttribute('target');
          node.removeAttribute('rel');
        }
      } else if (tag === 'img' && rawImage) {
        // Validate responsive candidates and promote lazy-load sources,
        // mirroring the build layer (#31, #32). Private-host candidates
        // are rejected inside the validator (#74), so a private src
        // resolves to nothing and the image is dropped.
        const { src, srcset } = resolveImageSource(rawImage, (url) => {
          const resolved = readerUrl(url, base);
          if (!resolved) return '';
          try {
            return isPrivateHost(new URL(resolved).hostname) ? '' : resolved;
          } catch {
            return '';
          }
        });
        if (!src) {
          node.remove();
          continue;
        }
        node.setAttribute('src', src);
        if (srcset) node.setAttribute('srcset', srcset);
        else node.removeAttribute('srcset');
        if (srcset && isValidSizes(rawImage.sizes))
          node.setAttribute('sizes', rawImage.sizes ?? '');
        else node.removeAttribute('sizes');
        node.setAttribute('loading', 'lazy');
        node.setAttribute('decoding', 'async');
        node.setAttribute('referrerpolicy', 'no-referrer');
      } else if (tag === 'source' && rawImage) {
        // <source> reaches here only inside <picture>: media elements
        // were rebuilt above. Keep validated candidates only (#31).
        const srcset = sanitizeSrcset(rawImage.srcset || rawImage.dataSrcset, (url) => {
          const resolved = readerUrl(url, base);
          if (!resolved) return '';
          try {
            return isPrivateHost(new URL(resolved).hostname) ? '' : resolved;
          } catch {
            return '';
          }
        });
        if (!srcset) {
          node.remove();
          continue;
        }
        node.setAttribute('srcset', srcset);
        if (isValidSizes(rawImage.sizes)) node.setAttribute('sizes', rawImage.sizes ?? '');
        else node.removeAttribute('sizes');
        if (isValidMedia(rawImage.media)) node.setAttribute('media', rawImage.media ?? '');
        else node.removeAttribute('media');
        if (isValidMimeType(rawImage.type)) node.setAttribute('type', rawImage.type ?? '');
        else node.removeAttribute('type');
      }

      clean(node);
    }
  };

  clean(fragment);
  return fragment;
}
