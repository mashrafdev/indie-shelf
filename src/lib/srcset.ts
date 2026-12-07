/**
 * Responsive-image helpers shared by the build-time sanitizer
 * (`scripts/fetch-feeds.ts`) and the browser sanitizer
 * (`src/scripts/reader-sanitize.ts`). Both layers validate every srcset
 * candidate through their own URL resolver and promote lazy-load
 * `data-*` sources the same way, so stored articles and crafted article
 * JSON render identically (#31, #32).
 */

export interface SrcsetCandidate {
  url: string;
  descriptor: string;
}

/** Resolves a raw candidate URL; returns '' when the URL is not usable. */
export type SrcsetUrlResolver = (url: string) => string;

const DESCRIPTOR_PATTERN = /^(?:\d+w|\d+h|\d+(?:\.\d+)?x)$/;

/**
 * Parse a srcset value following the WHATWG splitting rules closely enough
 * for feed markup: a URL runs to the next whitespace (so commas inside a
 * URL survive), a trailing comma ends the candidate, and descriptors run
 * to the next comma.
 */
export function parseSrcset(value: unknown): SrcsetCandidate[] {
  if (typeof value !== 'string') return [];
  const candidates: SrcsetCandidate[] = [];
  let pos = 0;

  while (pos < value.length) {
    while (pos < value.length && /[\s,]/.test(value[pos] ?? '')) pos += 1;
    if (pos >= value.length) break;

    const urlStart = pos;
    while (pos < value.length && !/\s/.test(value[pos] ?? '')) pos += 1;
    let url = value.slice(urlStart, pos);
    let descriptor = '';

    if (url.endsWith(',')) {
      url = url.replace(/,+$/, '');
    } else {
      const descriptorStart = pos;
      while (pos < value.length && value[pos] !== ',') pos += 1;
      descriptor = value.slice(descriptorStart, pos).trim().replace(/\s+/g, ' ');
      if (value[pos] === ',') pos += 1;
    }

    if (url) candidates.push({ url, descriptor });
  }

  return candidates;
}

function validDescriptor(descriptor: string): string | null {
  if (!descriptor) return '';
  const tokens = descriptor.split(' ');
  if (tokens.length > 2) return null;
  return tokens.every((token) => DESCRIPTOR_PATTERN.test(token)) ? descriptor : null;
}

/**
 * Validate every srcset candidate through `resolveUrl` and rebuild the
 * attribute from the survivors. Candidates whose URL does not resolve to
 * a usable http(s) URL (fragment-only results included) or whose
 * descriptor is malformed are dropped; '' means no candidate survived.
 */
export function sanitizeSrcset(value: unknown, resolveUrl: SrcsetUrlResolver): string {
  const kept: string[] = [];
  for (const candidate of parseSrcset(value)) {
    const descriptor = validDescriptor(candidate.descriptor);
    if (descriptor === null) continue;
    const url = resolveUrl(candidate.url);
    if (!url || url.startsWith('#')) continue;
    kept.push(descriptor ? `${url} ${descriptor}` : url);
  }
  return kept.join(', ');
}

/** The first candidate URL of a srcset value, or '' when there is none. */
export function firstSrcsetUrl(value: unknown): string {
  return parseSrcset(value)[0]?.url ?? '';
}

const SIZES_PATTERN = /^[a-zA-Z0-9\s,().:%-]+$/;

/**
 * `sizes` and `media` values are inert length/media-condition lists; keep
 * only values made of the characters those grammars use so nothing else
 * (url(), expressions, separators) can ride along.
 */
export function isValidSizes(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 512 &&
    SIZES_PATTERN.test(value)
  );
}

export function isValidMedia(value: unknown): boolean {
  return isValidSizes(value);
}

const MIME_PATTERN =
  /^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+(?:\s*;\s*[a-zA-Z0-9!#$&^_.+-]+=(?:"[^"]*"|[a-zA-Z0-9!#$&^_.+-]+))*$/;

export function isValidMimeType(value: unknown): boolean {
  return typeof value === 'string' && value.length <= 128 && MIME_PATTERN.test(value.trim());
}

const PLACEHOLDER_NAME_PATTERN =
  /(?:^|[/_.-])(?:placeholder|blank|spacer|transparent|lazy-load|loading|1x1)(?:[/_.-]|$)/i;

/** True when an image URL looks like a lazy-load placeholder rather than content. */
export function isPlaceholderImageUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !value.trim()) return true;
  const raw = value.trim();
  if (/^data:/i.test(raw)) return true;
  return PLACEHOLDER_NAME_PATTERN.test(raw);
}

export interface LazyImageAttrs {
  src?: string | null;
  srcset?: string | null;
  dataSrc?: string | null;
  dataOriginal?: string | null;
  dataLazySrc?: string | null;
  dataSrcset?: string | null;
}

export interface ResolvedImageSource {
  src: string;
  srcset: string;
}

/**
 * Compute the effective `src`/`srcset` for an article image: validate the
 * srcset (promoting `data-srcset` when `srcset` is absent), prefer a
 * lazy-load `data-*` URL when `src` is missing, unusable, or a
 * placeholder, and fall back to the first srcset candidate when no `src`
 * survives (#32).
 */
export function resolveImageSource(
  attrs: LazyImageAttrs,
  resolveUrl: SrcsetUrlResolver,
): ResolvedImageSource {
  const srcset = sanitizeSrcset(
    attrs.srcset?.trim() ? attrs.srcset : (attrs.dataSrcset ?? ''),
    resolveUrl,
  );

  const resolvedSrc = attrs.src ? resolveUrl(attrs.src) : '';
  const usableSrc = resolvedSrc && !resolvedSrc.startsWith('#') ? resolvedSrc : '';

  let lazySrc = '';
  for (const candidate of [attrs.dataSrc, attrs.dataOriginal, attrs.dataLazySrc]) {
    if (!candidate) continue;
    const resolved = resolveUrl(candidate);
    if (resolved && !resolved.startsWith('#')) {
      lazySrc = resolved;
      break;
    }
  }

  let src = usableSrc;
  if (lazySrc && (!usableSrc || isPlaceholderImageUrl(attrs.src))) src = lazySrc;
  if (!src && srcset) src = firstSrcsetUrl(srcset);

  return { src, srcset };
}
