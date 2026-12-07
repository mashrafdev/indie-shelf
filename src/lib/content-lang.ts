import type { Locale } from './i18n.ts';

/**
 * Language tagging for user content (blog names, post titles,
 * descriptions, article bodies). The snapshot carries no per-item
 * language field, so the dominant script decides: more Arabic-script
 * letters than Latin letters reads as Arabic, and vice versa. Ties and
 * script-free text (digits, punctuation) stay untagged.
 */

const ARABIC_SCRIPT = /\p{Script=Arabic}/gu;
const LATIN_SCRIPT = /\p{Script=Latin}/gu;

const countMatches = (text: string, pattern: RegExp): number =>
  text.match(pattern)?.length ?? 0;

/** The supported locale a text's dominant script implies, if any. */
export function contentLang(value: unknown): Locale | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const arabic = countMatches(value, ARABIC_SCRIPT);
  const latin = countMatches(value, LATIN_SCRIPT);
  if (arabic > latin) return 'ar';
  if (latin > arabic) return 'en';
  return undefined;
}

/**
 * The `lang` value to emit for content on a page in `pageLocale`:
 * the content language when it differs from the page (WCAG 3.1.2),
 * otherwise undefined so the attribute is omitted.
 */
export function langForContent(value: unknown, pageLocale: Locale): Locale | undefined {
  const detected = contentLang(value);
  return detected && detected !== pageLocale ? detected : undefined;
}
