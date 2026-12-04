import { toSearchKey } from '../lib/search.js';

const supportsUntilFound = 'onbeforematch' in HTMLElement.prototype;
const supportsHighlights =
  typeof CSS !== 'undefined' &&
  'highlights' in CSS &&
  typeof Highlight !== 'undefined';

export function initLatestSearch() {
  const input = document.querySelector('#q');
  const postList = document.querySelector('#post-list');
  const count = document.querySelector('#count');
  const emptyState = document.querySelector('#empty-state');
  const clearButton = document.querySelector('#clear-search');
  if (!input || !postList || !count || !emptyState || !clearButton) return;

  // Only the server-rendered latest rows are part of this index; blog feed
  // rows are inserted later into a separate list.
  const rows = [...postList.querySelectorAll('.row')];
  const searchIndex = rows.map((row) => {
    const title = row.querySelector('a.title');
    const site = row.querySelector('.row-source-name') || row.querySelector('.meta a');
    return {
      row,
      title,
      site,
      key: toSearchKey(`${title?.textContent ?? ''} ${site?.textContent ?? ''}`),
    };
  });

  let scheduled = 0;

  function updateHighlights(needle) {
    if (!supportsHighlights) return;
    if (!needle) {
      CSS.highlights.delete('search-match');
      return;
    }

    const ranges = [];
    for (const entry of searchIndex) {
      if (entry.row.hidden) continue;
      for (const element of [entry.title, entry.site]) {
        const node = element?.firstChild;
        if (!node || node.nodeType !== Node.TEXT_NODE) continue;
        const text = node.textContent;
        const lower = text.toLowerCase();
        let index = lower.indexOf(needle);
        while (index !== -1) {
          const range = new Range();
          range.setStart(node, index);
          range.setEnd(node, index + needle.length);
          ranges.push(range);
          index = lower.indexOf(needle, index + needle.length);
        }
      }
    }

    if (ranges.length) {
      CSS.highlights.set('search-match', new Highlight(...ranges));
    } else {
      CSS.highlights.delete('search-match');
    }
  }

  function apply() {
    if (scheduled) {
      cancelAnimationFrame(scheduled);
      scheduled = 0;
    }

    const raw = input.value.trim();
    const query = toSearchKey(raw);
    const needle = raw.toLowerCase();
    let shown = 0;

    for (const entry of searchIndex) {
      const match = !query || entry.key.includes(query);
      if (match) {
        if (entry.row.hasAttribute('hidden')) entry.row.removeAttribute('hidden');
        shown++;
      } else {
        const value = supportsUntilFound ? 'until-found' : '';
        if (entry.row.getAttribute('hidden') !== value) {
          entry.row.setAttribute('hidden', value);
        }
      }
    }

    const label = `${shown} post${shown === 1 ? '' : 's'}`;
    if (count.textContent !== label) count.textContent = label;
    emptyState.hidden = shown !== 0;
    clearButton.hidden = !raw;
    updateHighlights(needle);
  }

  function scheduleApply() {
    if (scheduled) return;
    scheduled = requestAnimationFrame(apply);
  }

  input.addEventListener('input', (event) => {
    if (!event.isComposing) scheduleApply();
  });
  input.addEventListener('compositionend', scheduleApply);
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      input.value = '';
      apply();
    }
  });

  clearButton.addEventListener('click', () => {
    input.value = '';
    apply();
    input.focus();
  });

  postList.addEventListener('beforematch', (event) => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches('.row')) return;
    if (input.value) {
      input.value = '';
      apply();
    }
  });

  postList.addEventListener(
    'error',
    (event) => {
      if (event.target instanceof HTMLImageElement) event.target.remove();
    },
    true
  );

  window.addEventListener('pageshow', apply);
  apply();
}
