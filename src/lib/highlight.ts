import type { HighlightPart } from './types.ts';

// Split text into alternating plain and matched parts so a renderer can wrap
// the matches in <mark>. Matching is literal and case-insensitive; a missing
// needle returns the whole text as one plain part.
export function highlightParts(text: unknown, needle: unknown): HighlightPart[] {
  const value = String(text ?? '');
  const query = String(needle ?? '');
  if (!query) return [{ text: value, match: false }];

  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(escaped, 'gi');
  const parts: HighlightPart[] = [];
  let cursor = 0;

  for (const match of value.matchAll(pattern)) {
    if (match.index > cursor) {
      parts.push({ text: value.slice(cursor, match.index), match: false });
    }
    parts.push({ text: match[0], match: true });
    cursor = match.index + match[0].length;
  }

  if (!parts.length) return [{ text: value, match: false }];
  if (cursor < value.length) {
    parts.push({ text: value.slice(cursor), match: false });
  }

  return parts;
}
