export function toSearchKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function initialOf(value: unknown): string {
  return (Array.from(String(value || '').trim())[0] || '?').toUpperCase();
}
