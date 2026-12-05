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
  'pre',
  'q',
  's',
  'samp',
  'section',
  'small',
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
  'source',
  'style',
  'svg',
  'template',
  'textarea',
  'track',
  'video',
]);

const READER_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'title']),
  img: new Set(['src', 'alt', 'title', 'width', 'height']),
  time: new Set(['datetime']),
  ol: new Set(['start']),
  th: new Set(['colspan', 'rowspan', 'scope']),
  td: new Set(['colspan', 'rowspan']),
  blockquote: new Set(['cite']),
  q: new Set(['cite']),
};

const readerUrl = (value: unknown, base: string, allowMailto = false): string => {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), base || undefined);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    if (allowMailto && url.protocol === 'mailto:') return url.href;
  } catch {
    // Ignore malformed URLs.
  }
  return '';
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
      if (!READER_TAGS.has(tag)) {
        if (READER_BLOCKED_TAGS.has(tag)) {
          node.remove();
          continue;
        }
        clean(node);
        node.replaceWith(...node.childNodes);
        continue;
      }

      const allowed = READER_ATTRS[tag] || new Set<string>();
      for (const attribute of [...node.attributes]) {
        const name = attribute.name.toLowerCase();
        if (!allowed.has(name)) {
          node.removeAttribute(attribute.name);
          continue;
        }
        if (
          (name === 'width' ||
            name === 'height' ||
            name === 'colspan' ||
            name === 'rowspan') &&
          !/^\d{1,5}$/.test(attribute.value)
        ) {
          node.removeAttribute(attribute.name);
        }
      }

      if (tag === 'a') {
        const href = readerUrl(node.getAttribute('href'), base, true);
        if (href) {
          node.setAttribute('href', href);
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        } else {
          node.removeAttribute('href');
        }
      } else if (tag === 'img') {
        const src = readerUrl(node.getAttribute('src'), base);
        if (!src) {
          node.remove();
          continue;
        }
        node.setAttribute('src', src);
        node.setAttribute('loading', 'lazy');
        node.setAttribute('decoding', 'async');
        node.setAttribute('referrerpolicy', 'no-referrer');
      }

      clean(node);
    }
  };

  clean(fragment);
  return fragment;
}
