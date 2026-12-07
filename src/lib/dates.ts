import type { Locale } from './i18n.ts';

const postDateFormats = new Map<Locale, Intl.DateTimeFormat>();
const generatedFormats = new Map<Locale, Intl.DateTimeFormat>();

const localeTag = (locale: Locale): string => (locale === 'ar' ? 'ar' : 'en-US');

const postDateFormatter = (locale: Locale): Intl.DateTimeFormat => {
  let formatter = postDateFormats.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(localeTag(locale), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    postDateFormats.set(locale, formatter);
  }
  return formatter;
};

const generatedFormatter = (locale: Locale): Intl.DateTimeFormat => {
  let formatter = generatedFormats.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(localeTag(locale), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    generatedFormats.set(locale, formatter);
  }
  return formatter;
};

export function formatPostDate(iso: unknown, locale: Locale = 'en'): string {
  if (typeof iso !== 'string') return '';
  const [year, month, day] = iso.trim().slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return '';
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return '';
  }
  return postDateFormatter(locale).format(date);
}

export function isFuturePostDate(date: string | null | undefined, now: Date = new Date()): boolean {
  if (typeof date !== 'string' || !date.trim()) return false;
  const time = Date.parse(date);
  return Number.isFinite(time) && time > now.getTime();
}

/**
 * Order posts newest-first without letting future-dated entries outrank
 * posts that have actually been published. Future-dated posts keep their
 * true date labels; they are only demoted below past-dated posts in
 * ordering keys (home latest selection and the blog directory).
 */
export function comparePostDates(
  a: { date?: string | null },
  b: { date?: string | null },
  now: Date = new Date(),
): number {
  const aFuture = isFuturePostDate(a.date, now);
  const bFuture = isFuturePostDate(b.date, now);
  if (aFuture !== bFuture) return aFuture ? 1 : -1;

  const aDate = typeof a.date === 'string' ? a.date : '';
  const bDate = typeof b.date === 'string' ? b.date : '';
  if (aDate === bDate) return 0;
  return aDate < bDate ? 1 : -1;
}

export function formatGeneratedDate(iso: string | null | undefined, locale: Locale = 'en'): string {
  if (typeof iso !== 'string') return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : generatedFormatter(locale).format(date);
}

/** Sort keys for canonical post ordering (issue #24). */
export interface PostOrderKey {
  date?: string | null;
  blogId?: string;
  url?: string;
}

const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Canonical post order: newest first with future-dated posts demoted
 * (#20), then blog id ascending, then URL ascending. Equal timestamps
 * therefore order identically regardless of upstream feed/entry order,
 * in fetch latest selection, home order, and blog item order alike.
 */
export function comparePosts(a: PostOrderKey, b: PostOrderKey, now: Date = new Date()): number {
  const byDate = comparePostDates(a, b, now);
  if (byDate !== 0) return byDate;
  const byBlog = compareStrings(a.blogId ?? '', b.blogId ?? '');
  if (byBlog !== 0) return byBlog;
  return compareStrings(a.url ?? '', b.url ?? '');
}
