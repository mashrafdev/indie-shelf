export function safeHttpUrl(value, base = '') {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), base || undefined);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export function siteKeyOf(value) {
  return String(value || '').trim().replace(/\/+$/, '').toLowerCase();
}

export function hostOf(value) {
  try {
    return new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

export function urlKey(value, base = '') {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, base || undefined);
    url.hash = '';
    return url.href;
  } catch {
    return value;
  }
}
