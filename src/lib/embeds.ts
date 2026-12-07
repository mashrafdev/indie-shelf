/**
 * Allowlisted media embeds shared by the build-time article sanitizer
 * (`scripts/fetch-feeds.ts`) and the browser reader sanitizer
 * (`src/scripts/reader-sanitize.ts`). Both layers must reach the same
 * outcome for the same input, so provider validation and the enforced
 * attribute sets live here as pure helpers.
 *
 * Validation is https-only: plain-http embeds become placeholder links
 * instead of being upgraded, which keeps one rule for every provider.
 */

import { isPrivateHost } from './urls.ts';

export interface EmbedProvider {
  id: string;
  /** Input hosts accepted for this provider (lowercase, exact match). */
  hosts: string[];
  /** Host written into the enforced `src` (YouTube is rewritten to nocookie). */
  frameHost: string;
  pathPattern: RegExp;
  sandbox: string;
  allow?: string;
  allowfullscreen: boolean;
}

export interface ResolvedEmbed {
  provider: string;
  src: string;
  sandbox: string;
  allow?: string;
  allowfullscreen: boolean;
}

export interface EmbedAttrs {
  title?: string;
  width?: string;
  height?: string;
}

export interface MediaAttrs {
  width?: string;
  height?: string;
  poster?: string;
}

const VIDEO_SANDBOX = 'allow-scripts allow-same-origin allow-presentation allow-popups';
const AUDIO_SANDBOX = 'allow-scripts allow-same-origin allow-popups';

export const EMBED_PROVIDERS: EmbedProvider[] = [
  {
    id: 'youtube',
    hosts: ['www.youtube-nocookie.com', 'youtube.com', 'www.youtube.com'],
    frameHost: 'www.youtube-nocookie.com',
    pathPattern: /^\/embed\/[\w-]+\/?$/,
    sandbox: VIDEO_SANDBOX,
    allowfullscreen: true,
  },
  {
    id: 'vimeo',
    hosts: ['player.vimeo.com'],
    frameHost: 'player.vimeo.com',
    pathPattern: /^\/video\/\d+\/?$/,
    sandbox: VIDEO_SANDBOX,
    allowfullscreen: true,
  },
  {
    id: 'bandcamp',
    hosts: ['bandcamp.com'],
    frameHost: 'bandcamp.com',
    pathPattern: /^\/EmbeddedPlayer\//,
    sandbox: AUDIO_SANDBOX,
    allowfullscreen: false,
  },
  {
    id: 'spotify',
    hosts: ['open.spotify.com'],
    frameHost: 'open.spotify.com',
    pathPattern: /^\/embed(?:-podcast)?\//,
    sandbox: AUDIO_SANDBOX,
    allow: 'encrypted-media',
    allowfullscreen: false,
  },
  {
    id: 'soundcloud',
    hosts: ['w.soundcloud.com'],
    frameHost: 'w.soundcloud.com',
    pathPattern: /^\/player\//,
    sandbox: AUDIO_SANDBOX,
    allowfullscreen: false,
  },
];

/** Frame origins for the CSP `frame-src` directive, in provider order. */
export const EMBED_FRAME_HOSTS: string[] = EMBED_PROVIDERS.map(
  (provider) => `https://${provider.frameHost}`,
);

const AUTOPLAY_PARAMS = new Set(['autoplay', 'auto_play']);

const unescapeAttrEntities = (value: string): string =>
  value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*34;/g, '"')
    .replace(/&#x0*22;/gi, '"')
    .replace(/&#0*38;/g, '&')
    .replace(/&#x0*26;/gi, '&');

function parseHttpsUrl(raw: unknown, base: string): URL | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let url: URL;
  try {
    url = new URL(unescapeAttrEntities(raw.trim()), base || undefined);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (isPrivateHost(url.hostname)) return null; // never auto-load private hosts (#74)
  return url;
}

/**
 * Validate an iframe `src` against the provider allowlist. Returns the
 * rewritten embed (canonical host, autoplay stripped) or null when the
 * embed must become a placeholder link.
 */
export function resolveEmbedSrc(raw: unknown, base = ''): ResolvedEmbed | null {
  const url = parseHttpsUrl(raw, base);
  if (!url || url.port) return null;

  const provider = EMBED_PROVIDERS.find(
    (candidate) =>
      candidate.hosts.includes(url.hostname.toLowerCase()) &&
      candidate.pathPattern.test(url.pathname),
  );
  if (!provider) return null;

  url.hostname = provider.frameHost;
  for (const key of [...url.searchParams.keys()]) {
    if (AUTOPLAY_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key);
  }

  return {
    provider: provider.id,
    src: url.href,
    sandbox: provider.sandbox,
    ...(provider.allow ? { allow: provider.allow } : {}),
    allowfullscreen: provider.allowfullscreen,
  };
}

/** Validate a native `<video>`/`<audio>` source. Https only, any host. */
export function resolveMediaSrc(raw: unknown, base = ''): string | null {
  const url = parseHttpsUrl(raw, base);
  return url ? url.href : null;
}

export const isNumericDimension = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{1,5}$/.test(value.trim());

const escapeAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The enforced attribute set for an allowlisted iframe, in serialization
 * order. The browser layer sets these with DOM APIs; the build layer
 * serializes the same map, so both layers emit identical markup.
 */
export function iframeAttributes(
  embed: ResolvedEmbed,
  attrs: EmbedAttrs = {},
): Record<string, string> {
  const out: Record<string, string> = {
    src: embed.src,
    sandbox: embed.sandbox,
    loading: 'lazy',
    referrerpolicy: 'strict-origin-when-cross-origin',
  };
  if (embed.allow) out.allow = embed.allow;
  if (embed.allowfullscreen) out.allowfullscreen = '';
  if (attrs.title?.trim()) out.title = attrs.title.trim();
  if (isNumericDimension(attrs.width)) out.width = attrs.width.trim();
  if (isNumericDimension(attrs.height)) out.height = attrs.height.trim();
  return out;
}

/** The enforced attribute set for a preserved `<video>`/`<audio>`. */
export function mediaAttributes(
  tag: 'video' | 'audio',
  src: string,
  attrs: MediaAttrs = {},
  base = '',
): Record<string, string> {
  const out: Record<string, string> = { src, controls: '', preload: 'none' };
  if (tag === 'video') {
    if (isNumericDimension(attrs.width)) out.width = attrs.width.trim();
    if (isNumericDimension(attrs.height)) out.height = attrs.height.trim();
    const poster = resolveMediaSrc(attrs.poster, base);
    if (poster) out.poster = poster;
  }
  return out;
}

const serializeAttrs = (attrs: Record<string, string>): string =>
  Object.entries(attrs)
    .map(([name, value]) => (value === '' ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`))
    .join('');

export function iframeHtml(embed: ResolvedEmbed, attrs: EmbedAttrs = {}): string {
  return `<iframe${serializeAttrs(iframeAttributes(embed, attrs))}></iframe>`;
}

export function mediaHtml(
  tag: 'video' | 'audio',
  src: string,
  attrs: MediaAttrs = {},
  base = '',
): string {
  return `<${tag}${serializeAttrs(mediaAttributes(tag, src, attrs, base))}></${tag}>`;
}
