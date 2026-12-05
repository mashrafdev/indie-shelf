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

export function formatGeneratedDate(
  iso: string | null | undefined,
  locale: Locale = 'en'
): string {
  if (typeof iso !== 'string') return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : generatedFormatter(locale).format(date);
}
