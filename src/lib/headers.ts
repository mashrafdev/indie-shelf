import { createHash } from 'node:crypto';
import { EMBED_FRAME_HOSTS } from './embeds.ts';

/**
 * Build-time security headers. The static headers live in
 * `public/_headers`; the Content-Security-Policy is generated after the
 * Astro build so it can pin the exact inline scripts and styles the build
 * emitted. This module is build-time only (astro.config.ts and unit
 * tests); nothing here ships to the browser.
 */

export interface InlineHashes {
  scriptHashes: string[];
  styleHashes: string[];
}

export function sha256Hash(content: string): string {
  return `sha256-${createHash('sha256').update(content, 'utf8').digest('base64')}`;
}

const TAG_BODY = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;
const SCRIPT_PATTERN = new RegExp(`<script\\b(${TAG_BODY})>([\\s\\S]*?)</script\\s*>`, 'gi');
const STYLE_PATTERN = new RegExp(`<style\\b${TAG_BODY}>([\\s\\S]*?)</style\\s*>`, 'gi');

/**
 * Hash every inline `<script>` and `<style>` body across the built HTML.
 * External scripts/styles are covered by `'self'` and skipped. Hashes are
 * deduplicated and sorted so the generated header is deterministic.
 */
export function collectInlineHashes(htmlDocuments: string[]): InlineHashes {
  const scripts = new Set<string>();
  const styles = new Set<string>();

  for (const html of htmlDocuments) {
    for (const match of html.matchAll(SCRIPT_PATTERN)) {
      if (/\bsrc\s*=/i.test(match[1] ?? '')) continue;
      // JSON-LD is a data block, not executable script: browsers never run
      // it, and hashing per-page blocks would bloat the shared CSP header
      // with one hash per blog page (issue #42).
      if (/\btype\s*=\s*["']application\/ld\+json["']/i.test(match[1] ?? '')) continue;
      scripts.add(sha256Hash(match[2] ?? ''));
    }
    for (const match of html.matchAll(STYLE_PATTERN)) {
      styles.add(sha256Hash(match[1] ?? ''));
    }
  }

  return { scriptHashes: [...scripts].sort(), styleHashes: [...styles].sort() };
}

/** `frame-src` derived from the embed allowlist, the single source of truth. */
export function frameSrcDirective(): string {
  return `frame-src ${EMBED_FRAME_HOSTS.join(' ')}`;
}

/**
 * Third-party origins the pages load code/beacons from. Umami serves the
 * tracker from one host (`script-src`) but sends pageviews to a separate
 * gateway host by default (`connect-src`): the beacon URL is
 * `data-host-url || "https://gateway.umami.is"` + `/api/send`. Keep these in
 * sync with BaseLayout's analytics tag; if you ever set `data-host-url`, add
 * that origin to the beacon list too.
 */
export const ANALYTICS_SCRIPT_ORIGINS: readonly string[] = ['https://cloud.umami.is'];
export const ANALYTICS_BEACON_ORIGINS: readonly string[] = ['https://gateway.umami.is'];

const hashSources = (hashes: string[]): string => hashes.map((hash) => `'${hash}'`).join(' ');

/**
 * The site CSP. Inline scripts and styles are pinned by hash; inline
 * event handlers and style attributes are denied outright (the markup
 * carries none). Remote blog images and https media stay loadable because
 * they are the site's core content. The analytics origin is allowed for the
 * tracker script and its beacon endpoint only.
 */
export function buildCsp({ scriptHashes, styleHashes }: InlineHashes): string {
  const scriptOrigins = ANALYTICS_SCRIPT_ORIGINS.join(' ');
  const beaconOrigins = ANALYTICS_BEACON_ORIGINS.join(' ');
  return [
    `default-src 'self'`,
    `script-src 'self' ${scriptOrigins}${scriptHashes.length ? ` ${hashSources(scriptHashes)}` : ''}`,
    `script-src-attr 'none'`,
    `style-src 'self'${styleHashes.length ? ` ${hashSources(styleHashes)}` : ''}`,
    `style-src-attr 'none'`,
    `img-src 'self' data: https: http:`,
    `font-src 'self'`,
    `connect-src 'self' ${beaconOrigins}`,
    frameSrcDirective(),
    `media-src 'self' https:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `worker-src 'none'`,
    `manifest-src 'self'`,
  ].join('; ');
}

/**
 * Merge the generated CSP into the static `_headers` content. Cloudflare
 * applies every matching rule in file order and joins repeated headers
 * with a comma, so the CSP goes inside the existing `/*` block (never a
 * second `/*` rule), and the narrower `/icons/*.svg` rule follows it so
 * its detach can replace the site policy with `sandbox` for SVG icons.
 */
export function assembleHeaders(base: string, csp: string): string {
  const lines = base.replace(/\s+$/, '').split('\n');
  const cspLine = `  Content-Security-Policy: ${csp}`;

  const catchAll = lines.findIndex((line) => line.trim() === '/*');
  if (catchAll === -1) {
    lines.push('', '/*', cspLine);
  } else {
    let insertAt = catchAll + 1;
    while (insertAt < lines.length && /^\s+\S/.test(lines[insertAt] ?? '')) insertAt += 1;
    lines.splice(insertAt, 0, cspLine);
  }

  lines.push(
    '',
    '# SVG icons are same-origin files. Sandbox them so a scripted icon cannot',
    '# run when navigated to directly; the detach replaces the site-wide CSP',
    '# above instead of letting Cloudflare join the two policies.',
    '/icons/*.svg',
    '  ! Content-Security-Policy',
    '  Content-Security-Policy: sandbox',
  );

  return `${lines.join('\n')}\n`;
}
