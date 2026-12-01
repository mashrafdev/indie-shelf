import { defineConfig, fontProviders } from 'astro/config';

// Set SITE_URL to the Worker's custom domain or workers.dev URL in CI; the
// fallback is only used for local builds until the production URL is known.
const site = process.env.SITE_URL || 'https://webring-daily.mahmoudashraf.dev';

export default defineConfig({
  output: 'static',
  site,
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
