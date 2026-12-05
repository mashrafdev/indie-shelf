import { ar } from './locales/ar.ts';
import { en, type MessageKey } from './locales/en.ts';

export type { MessageKey };

export type Locale = 'en' | 'ar';
export type Direction = 'ltr' | 'rtl';

export interface LocaleInfo {
  nativeName: string;
  dir: Direction;
  ogLocale: string;
}

export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALES: Locale[] = ['en', 'ar'];
export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
  en: { nativeName: 'English', dir: 'ltr', ogLocale: 'en_US' },
  ar: { nativeName: 'العربية', dir: 'rtl', ogLocale: 'ar_AR' }
};

const catalogs: Record<Locale, Record<MessageKey, string>> = { en, ar };

type Values = Record<string, string | number>;

const numberFormats = new Map<Locale, Intl.NumberFormat>();
const pluralRules = new Map<Locale, Intl.PluralRules>();

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'ar';
}

/** Read a document `lang` value such as `ar` or `ar-EG` as a supported locale. */
export function localeOf(value: unknown): Locale {
  if (typeof value !== 'string') return DEFAULT_LOCALE;
  const base = value.trim().toLowerCase().split('-')[0] ?? '';
  return isLocale(base) ? base : DEFAULT_LOCALE;
}

export function dirOf(locale: Locale): Direction {
  return LOCALE_INFO[locale].dir;
}

export function formatNumber(locale: Locale, value: number): string {
  let formatter = numberFormats.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale === 'ar' ? 'ar' : 'en-US');
    numberFormats.set(locale, formatter);
  }
  return formatter.format(value);
}

/** Replace `{name}` placeholders in a message. Unknown placeholders stay intact. */
export function t(locale: Locale, key: MessageKey, values: Values = {}): string {
  const template = catalogs[locale][key] ?? catalogs[DEFAULT_LOCALE][key];
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match
  );
}

function pluralRuleOf(locale: Locale, count: number): Intl.LDMLPluralRule {
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    pluralRules.set(locale, rules);
  }
  return rules.select(count);
}

/**
 * Look up a CLDR plural variant (`key.zero`, `key.one`, `key.few`, and so on)
 * and format `count` for the locale. Missing variants fall back to `.other`.
 */
export function tn(
  locale: Locale,
  key: string,
  count: number,
  values: Values = {}
): string {
  const catalog = catalogs[locale] as Record<string, string>;
  const candidate = `${key}.${pluralRuleOf(locale, count)}`;
  const chosen = candidate in catalog ? candidate : `${key}.other`;
  return t(locale, chosen as MessageKey, {
    count: formatNumber(locale, count),
    ...values
  });
}

/** Prefix a root-relative, locale-neutral path for the requested locale. */
export function localizePath(locale: Locale, path: string): string {
  const value = path.startsWith('/') ? path : `/${path}`;
  if (locale === DEFAULT_LOCALE) return value;
  return value === '/' ? `/${locale}/` : `/${locale}${value}`;
}

/** Remove any non-default locale prefix so a path can be localized again. */
export function stripLocale(path: string): string {
  for (const locale of LOCALES) {
    if (locale === DEFAULT_LOCALE) continue;
    if (path === `/${locale}` || path === `/${locale}/`) return '/';
    if (path.startsWith(`/${locale}/`)) return path.slice(locale.length + 1);
  }
  return path;
}

/** Ensure a path is safe to use as a page path and carries a trailing slash. */
export function normalizePath(path: string): string {
  const value = path.startsWith('/') ? path : `/${path}`;
  if (value === '/') return '/';
  return value.endsWith('/') ? value : `${value}/`;
}
