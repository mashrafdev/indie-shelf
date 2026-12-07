import { highlightParts } from '../lib/highlight.ts';
import { localeOf, tn } from '../lib/i18n.ts';
import { toSearchKey } from '../lib/search.ts';

// `hidden="until-found"` is only meaningful in browsers that fire beforematch.
const supportsUntilFound = 'onbeforematch' in HTMLElement.prototype;

// The router replaces <body> on each navigation, so every listener a page
// instance registers is scoped to one AbortController that is aborted on
// astro:before-swap. Without this, the window-level pageshow listener below
// would accumulate once per home visit, and its closure over the page's
// rows would retain every visited home page's DOM for the session.
let activeController: AbortController | null = null;

document.addEventListener('astro:before-swap', () => {
  activeController?.abort();
  activeController = null;
});

interface RowEntry {
  row: HTMLElement;
  title: HTMLElement | null;
  source: HTMLElement | null;
  titleText: string;
  sourceText: string;
  key: string;
}

// Rebuild the row text so matches are wrapped in <mark>. The index keeps the
// pristine strings, because reading textContent after a match would nest marks.
function renderMarks(element: HTMLElement, text: string, needle: string): void {
  const fragment = document.createDocumentFragment();

  for (const part of highlightParts(text, needle)) {
    if (!part.match) {
      fragment.append(document.createTextNode(part.text));
      continue;
    }

    const mark = document.createElement('mark');
    mark.textContent = part.text;
    fragment.append(mark);
  }

  element.replaceChildren(fragment);
}

export function initLatest(): void {
  const input = document.querySelector<HTMLInputElement>('#q');
  const list = document.querySelector<HTMLElement>('#post-list');
  const count = document.querySelector<HTMLElement>('#count');
  const emptyState = document.querySelector<HTMLElement>('#empty-state');
  const clearButton = document.querySelector<HTMLButtonElement>('#clear-search');
  if (!input || !list || !count || !emptyState || !clearButton) return;

  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  const { signal } = controller;

  const locale = localeOf(document.documentElement.lang);
  const rows: RowEntry[] = [...list.querySelectorAll<HTMLElement>('.row')].map((row) => {
    const title = row.querySelector<HTMLElement>('a.title');
    const source = row.querySelector<HTMLElement>('.row-source-name');
    const titleText = title?.textContent ?? '';
    const sourceText = source?.textContent ?? '';
    return {
      row,
      title,
      source,
      titleText,
      sourceText,
      key: toSearchKey(`${titleText} ${sourceText}`),
    };
  });

  let highlighted: string | null = null;

  const apply = (): void => {
    const raw = input.value.trim();
    const query = toSearchKey(raw);
    let shown = 0;

    for (const entry of rows) {
      if (!query || entry.key.includes(query)) {
        if (entry.row.hasAttribute('hidden')) entry.row.removeAttribute('hidden');
        shown += 1;
        continue;
      }

      const value = supportsUntilFound ? 'until-found' : '';
      if (entry.row.getAttribute('hidden') !== value) entry.row.setAttribute('hidden', value);
    }

    if (highlighted !== raw) {
      highlighted = raw;
      for (const entry of rows) {
        if (entry.title) renderMarks(entry.title, entry.titleText, raw);
        if (entry.source) renderMarks(entry.source, entry.sourceText, raw);
      }
    }

    const label = tn(locale, 'home.count', shown);
    if (count.textContent !== label) count.textContent = label;
    emptyState.hidden = shown !== 0;
    clearButton.hidden = !raw;
  };

  input.addEventListener(
    'input',
    (event) => {
      if (event instanceof InputEvent && !event.isComposing) apply();
    },
    { signal },
  );
  input.addEventListener('compositionend', apply, { signal });

  input.addEventListener(
    'keydown',
    (event) => {
      if (!(event instanceof KeyboardEvent) || event.isComposing) return;
      if (event.key === 'Escape' && input.value) {
        event.preventDefault();
        input.value = '';
        apply();
      }
    },
    { signal },
  );

  clearButton.addEventListener(
    'click',
    () => {
      input.value = '';
      apply();
      input.focus();
    },
    { signal },
  );

  list.addEventListener(
    'beforematch',
    (event) => {
      if (!(event.target instanceof HTMLElement) || !event.target.matches('.row')) return;
      if (!input.value) return;
      input.value = '';
      apply();
    },
    { signal },
  );

  list.addEventListener(
    'error',
    (event) => {
      if (event.target instanceof HTMLImageElement) event.target.remove();
    },
    { capture: true, signal },
  );

  // A bfcache restore keeps the rows but can drop the marks, so re-apply.
  window.addEventListener(
    'pageshow',
    () => {
      highlighted = null;
      apply();
    },
    { signal },
  );

  apply();
}
