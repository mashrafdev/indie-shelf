import { readFileSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { defineConfig, fontProviders } from 'astro/config';
import { accountsSnapshotMissingError, loadAccountsSnapshotText } from './src/lib/boundaries.ts';
import { assembleHeaders, buildCsp, collectInlineHashes } from './src/lib/headers.ts';
import { cloudflareRedirects } from './src/lib/redirects.ts';
import { buildRobotsTxt, buildSitemapXml } from './src/lib/sitemap.ts';

// The snapshot is generated (gitignored), so a direct `astro build`/`astro
// check` can hit a missing or corrupt file. Name the file and the remedy
// instead of surfacing a raw ENOENT or JSON parse stack (#14).
const accounts = ((): ReturnType<typeof loadAccountsSnapshotText> => {
  let text: string;
  try {
    text = readFileSync(new URL('./src/data/accounts.json', import.meta.url), 'utf8');
  } catch {
    throw accountsSnapshotMissingError();
  }
  return loadAccountsSnapshotText(text);
})();
const defaultAccount = encodeURIComponent(accounts.defaultId);
const SITE = 'https://indieshelf.mashrafdev.workers.dev/';

export default defineConfig({
  output: 'static',
  site: SITE,
  redirects: {
    '/': `/a/${defaultAccount}/`,
    '/ar/': `/ar/a/${defaultAccount}/`,
  },
  i18n: {
    locales: ['en', 'ar'],
    defaultLocale: 'en',
    routing: {
      prefixDefaultLocale: false,
    },
  },
  integrations: [
    {
      name: 'indie-shelf-redirects',
      hooks: {
        'astro:build:done': async ({ dir }) => {
          await writeFile(new URL('_redirects', dir), cloudflareRedirects(accounts.defaultId));
        },
      },
    },
    {
      name: 'indie-shelf-sitemap',
      hooks: {
        // Sitemap and robots come from the route model and the configured
        // site origin, so both stay correct when routes or the domain change.
        'astro:build:done': async ({ dir }) => {
          await writeFile(new URL('sitemap.xml', dir), buildSitemapXml(accounts, SITE));
          await writeFile(new URL('robots.txt', dir), buildRobotsTxt(SITE));
        },
      },
    },
    {
      name: 'indie-shelf-headers',
      hooks: {
        // Pin the CSP to the inline scripts/styles this build emitted, so
        // script-src and style-src need no 'unsafe-inline'.
        'astro:build:done': async ({ dir }) => {
          const entries = await readdir(dir, { recursive: true });
          const htmlFiles = entries.filter((entry) => entry.endsWith('.html')).sort();
          const documents = await Promise.all(
            htmlFiles.map((file) => readFile(new URL(file, dir), 'utf8')),
          );
          const base = await readFile(new URL('_headers', dir), 'utf8');
          const csp = buildCsp(collectInlineHashes(documents));
          await writeFile(new URL('_headers', dir), assembleHeaders(base, csp));
        },
      },
    },
  ],
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'IBM Plex Mono',
      cssVariable: '--font-ibm-plex-mono',
      fallbacks: ['monospace'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/ibm-plex-mono-regular.woff2'],
            weight: 400,
            style: 'normal',
          },
          {
            src: ['./src/assets/fonts/ibm-plex-mono-medium.woff2'],
            weight: 500,
            style: 'normal',
          },
        ],
      },
    },
  ],
});
