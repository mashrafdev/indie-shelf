import { readFileSync } from 'node:fs';
import { defineConfig, fontProviders } from 'astro/config';
import svelte from '@astrojs/svelte';

const accounts = JSON.parse(
  readFileSync(new URL('./src/data/accounts.json', import.meta.url), 'utf8')
) as { defaultId: string };
const defaultAccount = encodeURIComponent(accounts.defaultId);

export default defineConfig({
  output: 'static',
  site: 'https://webring-daily.mashrafdev.workers.dev/',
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
  integrations: [svelte()],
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
