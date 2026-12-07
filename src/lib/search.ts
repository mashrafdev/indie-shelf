const ARABIC_FOLDS: Record<string, string> = {
  '\u0622': '\u0627', // آ -> ا
  '\u0623': '\u0627', // أ -> ا
  '\u0625': '\u0627', // إ -> ا
  '\u0671': '\u0627', // ٱ -> ا
  '\u0629': '\u0647', // ة -> ه
  '\u0649': '\u064a', // ى -> ي
  '\u0624': '\u0648', // ؤ -> و
  '\u0626': '\u064a', // ئ -> ي
};

export function toSearchKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .replace(
      /[\u0622\u0623\u0625\u0671\u0629\u0649\u0624\u0626]/g,
      (char) => ARABIC_FOLDS[char] || char,
    )
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function initialOf(value: unknown): string {
  return (Array.from(String(value || '').trim())[0] || '?').toUpperCase();
}
