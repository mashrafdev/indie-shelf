import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { collectInlineHashes } from '../../src/lib/headers.ts';
import {
  data,
  defaultAccountId,
  firstReaderRow,
  gotoLatest,
  mockArticles,
  onePixelPng,
  urlKey,
} from './support.ts';

const distHeaders = () => readFileSync(new URL('../../dist/_headers', import.meta.url), 'utf8');

function generatedCsp(): string {
  const match = distHeaders().match(/^\s+Content-Security-Policy:\s*(.+)$/m);
  if (!match?.[1]) throw new Error('dist/_headers has no Content-Security-Policy');
  return match[1].trim();
}

/** Serve document responses with the generated CSP, as Cloudflare would. */
async function applyCsp(page: Page, csp: string): Promise<void> {
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') {
      // Fall back to remaining routes (e.g. the analytics stub in fixtures),
      // then the network, instead of swallowing them.
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': csp },
    });
  });
}

function watchCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/content security policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}

async function mockSeedImages(page: Page, brokenUrl?: string): Promise<void> {
  await page.route('https://images.example/**', (route) =>
    route.request().url() === brokenUrl
      ? route.fulfill({ status: 404, contentType: 'text/plain', body: 'missing' })
      : route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng }),
  );
}

test.describe('content security policy', () => {
  test('generated headers carry the CSP, static headers, and the icons sandbox', () => {
    const headers = distHeaders();
    const csp = generatedCsp();

    expect(headers.match(/^\/\*$/gm)).toHaveLength(1);
    expect(headers).toMatch(/X-Frame-Options:\s*DENY/);
    expect(headers).toMatch(/Referrer-Policy:\s*strict-origin-when-cross-origin/);
    expect(headers).toMatch(/Permissions-Policy:[^\n]*camera=\(\)/);
    expect(headers).toMatch(/Permissions-Policy:[^\n]*geolocation=\(\)/);
    expect(headers).toMatch(
      /\/icons\/\*\.svg\n {2}! Content-Security-Policy\n {2}Content-Security-Policy: sandbox/,
    );
    expect(headers.indexOf('/icons/*.svg')).toBeGreaterThan(headers.indexOf('/*'));

    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(/script-src 'self' https:\/\/cloud\.umami\.is 'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).toMatch(/style-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).toContain("script-src-attr 'none'");
    expect(csp).toContain("style-src-attr 'none'");
    expect(csp).toContain("img-src 'self' data: https: http:");
    expect(csp).toContain("font-src 'self'");
    expect(csp).toContain("connect-src 'self' https://gateway.umami.is");
    expect(csp).toContain(
      'frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://bandcamp.com https://open.spotify.com https://w.soundcloud.com',
    );
    expect(csp).toContain("media-src 'self' https:");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("worker-src 'none'");
    expect(csp).toContain("manifest-src 'self'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-hashes'");
    expect(csp).not.toContain("'unsafe-eval'");

    // Every inline script/style in the built home page is hashed into the CSP.
    const home = readFileSync(
      new URL(`../../dist/a/${defaultAccountId}/index.html`, import.meta.url),
      'utf8',
    );
    const { scriptHashes, styleHashes } = collectInlineHashes([home]);
    expect(scriptHashes.length).toBeGreaterThan(0);
    expect(styleHashes.length).toBeGreaterThan(0);
    for (const hash of [...scriptHashes, ...styleHashes]) {
      expect(csp).toContain(`'${hash}'`);
    }

    // Inline image handlers are gone, so script-src-attr 'none' cannot break rows.
    expect(home).not.toContain('onerror=');

    // The analytics tracker is emitted once per page with the configured site id.
    expect(home).toContain('src="https://cloud.umami.is/script.js"');
    expect(home).toContain('data-website-id="b56895c2-49b2-4abe-b9de-2fa506915e51"');
  });

  test('the site works under the generated CSP with zero violations', async ({ page }) => {
    const violations = watchCspViolations(page);
    await applyCsp(page, generatedCsp());
    await mockSeedImages(page);
    await page.addInitScript(() => {
      localStorage.setItem('indie-shelf-theme', 'dark');
    });

    await gotoLatest(page);

    // The inline boot script ran under its hash: js class + stored theme.
    await expect(page.locator('html')).toHaveClass(/js/);
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');

    // The analytics script is allowed by script-src and its beacon to
    // gateway.umami.is by connect-src (the fixtures stub records the outcome).
    const analytics = page.locator('script[src="https://cloud.umami.is/script.js"]');
    await expect(analytics).toHaveAttribute(
      'data-website-id',
      'b56895c2-49b2-4abe-b9de-2fa506915e51',
    );
    await expect(page.locator('html')).toHaveAttribute('data-umami-beacon', 'sent');

    await page.locator('#theme-toggle').click();
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
      'content',
      'light dark',
    );

    // Search filtering still works.
    await page.locator('#q').fill('zzzz-no-match-zzzz');
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#count')).toContainText('0');
    await page.locator('#clear-search').click();
    await expect(page.locator('#empty-state')).toBeHidden();
    await expect(page.locator('#post-list .row').first()).toBeVisible();

    // Reader with an allowlisted embed loads inside the frame-src allowlist.
    const row = firstReaderRow(page);
    const info = await row.evaluate((element) => {
      const link = element.querySelector('a.title');
      if (!link) throw new Error('missing title link');
      return {
        blogId: element.dataset.blogId || '',
        href: link.getAttribute('href') ?? '',
      };
    });
    await mockArticles(page, info.blogId, {
      [urlKey(info.href)]:
        '<p>Video:</p><iframe src="https://www.youtube.com/embed/abc123" title="Video"></iframe>',
    });
    await page.route('https://www.youtube-nocookie.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<p>player</p>' }),
    );
    await row.locator('a.title').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', true);
    const frame = page.locator('#reader-body iframe');
    await expect(frame).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/abc123');
    await expect(frame).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-presentation allow-popups',
    );
    await page.locator('#reader-close').click();
    await expect(page.locator('#reader')).toHaveJSProperty('open', false);

    // ClientRouter navigation re-executes the boot script under the same hash.
    await page.locator('#blog-list .blog-link').first().click();
    await expect(page.locator('#blog-title')).toBeVisible();
    expect(new URL(page.url()).pathname).toContain('/blog/');

    // A swap keeps the tracker alive without re-running it: the tracker hooks
    // history itself, so data-astro-rerun would double-count pageviews.
    await expect(analytics).not.toHaveAttribute('data-astro-rerun', 'true');
    await expect.poll(() => page.evaluate(() => 'umami' in window)).toBe(true);

    // The compact drawer opens as a popover.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#sidebar-toggle').click();
    await expect
      .poll(() =>
        page.locator('#blog-sidebar').evaluate((element) => element.matches(':popover-open')),
      )
      .toBe(true);
    await page.locator('#sidebar-close').click();

    expect(violations).toEqual([]);
  });

  test('broken images are removed by the delegated handler and the init sweep', async ({
    page,
  }) => {
    const violations = watchCspViolations(page);
    await applyCsp(page, generatedCsp());

    const broken = data.posts.find((post) => post.image)?.image;
    if (!broken) throw new Error('seed fixture has no post image');
    await mockSeedImages(page, broken);
    // Hold the main bundle back so the SSR thumbnail fails before any
    // listener exists; only the init sweep can remove it.
    await page.route('**/_astro/main.*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.continue();
    });

    await gotoLatest(page);

    await expect(page.locator(`#post-list img[src="${broken}"]`)).toHaveCount(0);
    await expect(page.locator('#post-list img.thumb').first()).toBeAttached();

    // A dynamically added broken image is removed by the capture listener.
    await page.route('**/missing-csp-image.png', (route) =>
      route.fulfill({ status: 404, contentType: 'text/plain', body: 'missing' }),
    );
    await page.evaluate(() => {
      const img = document.createElement('img');
      img.id = 'csp-broken-image';
      img.src = '/missing-csp-image.png';
      document.querySelector('#post-list .row .body')?.append(img);
    });
    await expect(page.locator('#csp-broken-image')).toHaveCount(0);

    expect(violations).toEqual([]);
  });
});
