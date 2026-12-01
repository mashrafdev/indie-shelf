import { defineConfig, fontProviders } from 'astro/config';

export default defineConfig({
  output: 'static',
  site: 'https://mashrafdev.github.io',
  base: '/webring-daily',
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
