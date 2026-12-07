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

// Article headings demote one level and main maps to section so the
// dialog keeps a single h1/main structure (#34).
const DEMOTED_TAGS: Record<string, string> = {
  h1: 'h2',
  h2: 'h3',
  h3: 'h4',
  h4: 'h5',
  h5: 'h6',
  main: 'section',
};

function renameElement(node: Element, tagName: string): Element {
  const renamed = document.createElement(tagName);
  for (const attribute of [...node.attributes]) {
    renamed.setAttribute(attribute.name, attribute.value);
  }
  renamed.append(...node.childNodes);
  node.replaceWith(renamed);
  return renamed;
}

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

      let element: Element = node;
      let tag = element.localName;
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
      const demoted = DEMOTED_TAGS[tag];
      if (demoted) {
        element = renameElement(element, demoted);
        tag = demoted;
      }
      if (!READER_TAGS.has(tag)) {
        if (READER_BLOCKED_TAGS.has(tag)) {
          element.remove();
          continue;
        }
        clean(element);
        element.replaceWith(...element.childNodes);
        continue;
      }

      // Lazy-load data-* attributes are read before the allowlist pass
      // below removes them (#32).
      const rawImage =
        tag === 'img' || tag === 'source'
          ? {
              src: element.getAttribute('src'),
              srcset: element.getAttribute('srcset'),
              sizes: element.getAttribute('sizes'),
              media: element.getAttribute('media'),
              type: element.getAttribute('type'),
              dataSrc: element.getAttribute('data-src'),
              dataOriginal: element.getAttribute('data-original'),
              dataLazySrc: element.getAttribute('data-lazy-src'),
              dataSrcset: element.getAttribute('data-srcset'),
            }
          : null;

      const allowed = READER_ATTRS[tag] || new Set<string>();
      for (const attribute of [...element.attributes]) {
        const name = attribute.name.toLowerCase();
        if (name === 'id') {
          element.setAttribute('id', readerAnchorId(attribute.value));
          continue;
        }
        if (name === 'name' && tag === 'a') {
          element.setAttribute('id', readerAnchorId(attribute.value));
          element.removeAttribute(attribute.name);
          continue;
        }
        if (!allowed.has(name)) {
          element.removeAttribute(attribute.name);
          continue;
        }
        if (
          (name === 'width' || name === 'height' || name === 'colspan' || name === 'rowspan') &&
          !/^\d{1,5}$/.test(attribute.value)
        ) {
          element.removeAttribute(attribute.name);
        }
      }

      if (tag === 'a') {
        const href = readerUrl(element.getAttribute('href'), base, true);
        if (href) {
          element.setAttribute('href', href);
          if (href.startsWith('#reader-article-')) {
            element.removeAttribute('target');
            element.removeAttribute('rel');
          } else {
            element.setAttribute('target', '_blank');
            element.setAttribute('rel', 'noopener noreferrer');
          }
        } else {
          element.removeAttribute('href');
          element.removeAttribute('target');
          element.removeAttribute('rel');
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
          element.remove();
          continue;
        }
        element.setAttribute('src', src);
        if (srcset) element.setAttribute('srcset', srcset);
        else element.removeAttribute('srcset');
        if (srcset && isValidSizes(rawImage.sizes))
          element.setAttribute('sizes', rawImage.sizes ?? '');
        else element.removeAttribute('sizes');
        element.setAttribute('loading', 'lazy');
        element.setAttribute('decoding', 'async');
        element.setAttribute('referrerpolicy', 'no-referrer');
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
          element.remove();
          continue;
        }
        element.setAttribute('srcset', srcset);
        if (isValidSizes(rawImage.sizes)) element.setAttribute('sizes', rawImage.sizes ?? '');
        else element.removeAttribute('sizes');
        if (isValidMedia(rawImage.media)) element.setAttribute('media', rawImage.media ?? '');
        else element.removeAttribute('media');
        if (isValidMimeType(rawImage.type)) element.setAttribute('type', rawImage.type ?? '');
        else element.removeAttribute('type');
      } else if (tag === 'blockquote' || tag === 'q') {
        // cite is URL-bearing: keep only http(s) values like href/src (#35).
        const cite = readerUrl(element.getAttribute('cite'), base);
        if (cite && !cite.startsWith('#')) element.setAttribute('cite', cite);
        else element.removeAttribute('cite');
      }

      clean(element);
    }
  };

  clean(fragment);
  return fragment;
}
