import { foldSearchChar, isSearchSpace, searchTokens, toSearchKey } from './search.ts';
import type { HighlightPart } from './types.ts';

interface FoldedText {
  folded: string;
  /** Original UTF-16 offset where each folded code unit's source starts. */
  starts: number[];
  /** Original UTF-16 offset just past each folded code unit's source. */
  ends: number[];
}

/**
 * Fold `text` like `toSearchKey` (diacritic/Arabic folds, lowercase,
 * collapsed whitespace, trimmed) while remembering which original span
 * produced each folded character, so a normalized match can be highlighted
 * in the original string (issue #23).
 */
function foldWithMap(text: string): FoldedText {
  const chars: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];

  let offset = 0;
  let pendingSpace: { start: number; end: number } | null = null;

  const push = (folded: string, start: number, end: number): void => {
    for (let index = 0; index < folded.length; index++) {
      chars.push(folded[index] ?? '');
      starts.push(start);
      ends.push(end);
    }
  };

  for (const char of text) {
    const start = offset;
    offset += char.length;

    if (isSearchSpace(char)) {
      // Collapse a whitespace run into one folded space spanning the run;
      // leading whitespace is trimmed by only flushing once content exists.
      if (chars.length) {
        pendingSpace = pendingSpace
          ? { start: pendingSpace.start, end: offset }
          : { start, end: offset };
      }
      continue;
    }

    if (pendingSpace) {
      push(' ', pendingSpace.start, pendingSpace.end);
      pendingSpace = null;
    }

    const folded = foldSearchChar(char);
    // A character that folds away entirely (a combining mark) still belongs
    // to the previous character's span, so highlights keep it attached.
    if (!folded) {
      if (ends.length) ends[ends.length - 1] = offset;
      continue;
    }
    push(folded, start, offset);
  }

  return { folded: chars.join(''), starts, ends };
}

function findSpans(folded: FoldedText, needle: string): Array<[number, number]> {
  if (!needle) return [];
  const spans: Array<[number, number]> = [];
  let from = 0;
  for (;;) {
    const at = folded.folded.indexOf(needle, from);
    if (at === -1) break;
    spans.push([folded.starts[at] ?? 0, folded.ends[at + needle.length - 1] ?? 0]);
    from = at + needle.length;
  }
  return spans;
}

// Split text into alternating plain and matched parts so a renderer can wrap
// the matches in <mark>. Matching uses the same normalization as search
// (issue #23): a query that matches only after folding still highlights the
// corresponding original substring. A literal phrase match highlights as
// one span; otherwise each query token highlights on its own (issue #26).
export function highlightParts(text: unknown, needle: unknown): HighlightPart[] {
  const value = String(text ?? '');
  const query = toSearchKey(String(needle ?? ''));
  if (!query) return [{ text: value, match: false }];

  const folded = foldWithMap(value);
  let spans = findSpans(folded, query);
  if (!spans.length) {
    spans = searchTokens(query).flatMap((token) => findSpans(folded, token));
  }
  if (!spans.length) return [{ text: value, match: false }];

  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push([...span]);
  }

  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) parts.push({ text: value.slice(cursor, start), match: false });
    parts.push({ text: value.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < value.length) parts.push({ text: value.slice(cursor), match: false });
  return parts;
}
