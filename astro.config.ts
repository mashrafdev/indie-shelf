import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { defineConfig, fontProviders } from 'astro/config';
import { requireValidAccounts } from './src/lib/boundaries.ts';
import { cloudflareRedirects } from './src/lib/redirects.ts';

const accounts = requireValidAccounts(
  JSON.parse(readFileSync(new URL('./src/data/accounts.json', import.meta.url), 'utf8')),
);
const defaultAccount = encodeURIComponent(accounts.defaultId);

export default defineConfig({
  output: 'static',
  site: 'https://indieshelf.mashrafdev.workers.dev/',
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
