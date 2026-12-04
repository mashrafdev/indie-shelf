export function toSearchKey(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function initialOf(value) {
  return (Array.from(String(value || '').trim())[0] || '?').toUpperCase();
}
