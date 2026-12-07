const ARABIC_FOLDS: Record<string, string> = {
  آ: 'ا', // آ -> ا
  أ: 'ا', // أ -> ا
  إ: 'ا', // إ -> ا
  ٱ: 'ا', // ٱ -> ا
  ة: 'ه', // ة -> ه
  ى: 'ي', // ى -> ي
  ؤ: 'و', // ؤ -> و
  ئ: 'ي', // ئ -> ي
};

const STRIPPED_MARKS = /[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g;
const FOLDED_LETTERS = /[\u0622\u0623\u0625\u0671\u0629\u0649\u0624\u0626]/g;

export function toSearchKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(STRIPPED_MARKS, '')
    .replace(FOLDED_LETTERS, (char) => ARABIC_FOLDS[char] || char)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fold one original code point the way `toSearchKey` folds a whole string,
 * minus whitespace collapsing and trimming (the caller owns those so it can
 * map folded offsets back to the original text, issue #23).
 */
export function foldSearchChar(char: string): string {
  return char
    .normalize('NFD')
    .replace(STRIPPED_MARKS, '')
    .replace(FOLDED_LETTERS, (folded) => ARABIC_FOLDS[folded] || folded)
    .toLowerCase();
}

/** Whitespace test matching the `\s` class `toSearchKey` collapses. */
export function isSearchSpace(char: string): boolean {
  return /\s/.test(char);
}

/**
 * Split a normalized query key into tokens (issue #26). Multi-word search
 * is tokenized AND matching: every token must appear in the key, in any
 * order. A single token keeps the old substring behavior.
 */
export function searchTokens(queryKey: string): string[] {
  return queryKey.split(' ').filter(Boolean);
}

export function matchesSearchKey(key: string, queryKey: string): boolean {
  return searchTokens(queryKey).every((token) => key.includes(token));
}

/**
 * Directory filter key for one blog: its title plus its host, folded the
 * same way as the query. Computed in the browser from the visible name
 * and the entry's `data-host`, so the markup ships no precomputed key.
 */
export function blogSearchKey(title: string, host: string): string {
  return toSearchKey(`${title} ${host}`);
}

export function initialOf(value: unknown): string {
  return (Array.from(String(value || '').trim())[0] || '?').toUpperCase();
}
