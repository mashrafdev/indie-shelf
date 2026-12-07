import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// WCAG 2.x contrast guard for the design tokens (#43, #44). The ratios are
// computed from the light-dark() values in tokens.css so a token edit that
// drops text below AA (4.5:1) or the search-input border below the non-text
// minimum (3:1) fails here instead of shipping.

const tokensCss = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
const baseCss = readFileSync(new URL('../../src/styles/base.css', import.meta.url), 'utf8');

interface TokenPair {
  light: string;
  dark: string;
}

const tokens = new Map<string, TokenPair>();
for (const match of tokensCss.matchAll(
  /--([\w-]+):\s*light-dark\((#[0-9a-fA-F]{6}),\s*(#[0-9a-fA-F]{6})\)/g,
)) {
  const [, name, light, dark] = match;
  // The base :root block comes first; the prefers-contrast overrides later
  // in the file must not replace the values under test.
  if (name && light && dark && !tokens.has(name)) {
    tokens.set(name, { light, dark });
  }
}

function token(name: string): TokenPair {
  const pair = tokens.get(name);
  assert.ok(pair, `--${name} token is missing from tokens.css`);
  return pair;
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const srgb = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  const [red = 0, green = 0, blue = 0] = channels;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort(
    (a, b) => b - a,
  );
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

const THEMES = ['light', 'dark'] as const;
const BACKGROUNDS = ['bg', 'bg-soft', 'surface', 'surface-raised'] as const;
const TEXT_TOKENS = ['text', 'muted', 'faint', 'link', 'link-strong'] as const;

test('text tokens meet WCAG AA 4.5:1 on every background in both themes (#43)', () => {
  const failures: string[] = [];
  for (const theme of THEMES) {
    for (const name of TEXT_TOKENS) {
      for (const background of BACKGROUNDS) {
        const ratio = contrastRatio(token(name)[theme], token(background)[theme]);
        if (ratio < 4.5) {
          failures.push(`--${name} on --${background} (${theme}): ${ratio.toFixed(2)}:1 < 4.5:1`);
        }
      }
    }
    const accentRatio = contrastRatio(token('accent-text')[theme], token('accent-bg')[theme]);
    if (accentRatio < 4.5) {
      failures.push(`--accent-text on --accent-bg (${theme}): ${accentRatio.toFixed(2)}:1 < 4.5:1`);
    }
  }
  assert.deepEqual(failures, []);
});

test('the text-input border token meets WCAG non-text 3:1 in both themes (#44)', () => {
  const failures: string[] = [];
  for (const theme of THEMES) {
    // The search inputs sit on --bg (page and desktop sidebar) or --surface
    // (mobile drawer), and their own fill is --surface, so the border must
    // clear 3:1 against both.
    for (const background of ['bg', 'surface'] as const) {
      const ratio = contrastRatio(token('border-strong')[theme], token(background)[theme]);
      if (ratio < 3) {
        failures.push(`--border-strong on --${background} (${theme}): ${ratio.toFixed(2)}:1 < 3:1`);
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('the search input border uses the strong border token (#44)', () => {
  const rule = baseCss.match(/\.search-field input\[type='search'\]\s*\{([^}]*)\}/);
  assert.ok(rule, ".search-field input[type='search'] rule is missing from base.css");
  assert.match(
    rule[1] ?? '',
    /border:\s*1px solid var\(--border-strong\)/,
    'search input border must use --border-strong',
  );
});
