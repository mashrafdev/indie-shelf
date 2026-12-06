export function safeHttpUrl(value: unknown, base = ''): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), base || undefined);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export function siteKeyOf(value: unknown): string {
  return String(value || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();
}

export function hostOf(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    return new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

export function urlKey(value: unknown, base = ''): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, base || undefined);
    url.hash = '';
    return url.href;
  } catch {
    return value;
  }
}
