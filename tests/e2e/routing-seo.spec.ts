import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures.ts';
import {
  accountBlogPath,
  accountHomePath,
  defaultAccount,
  sampleAccountBlog,
} from './account-support.ts';
import { blogUrl, gotoBlog, gotoLatest } from './support.ts';

const PRODUCTION_ORIGIN = 'https://indieshelf.mashrafdev.workers.dev';

test.describe('localized 404 (#17)', () => {
  test('serves an English 404 with recovery links', async ({ page }) => {
    const response = await page.goto('/a/not-a-real-account/', {
      waitUntil: 'domcontentloaded',
    });

    expect(response?.status()).toBe(404);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#not-found-heading-en')).toBeVisible();
    await expect(
      page.locator(`.not-found-en a[href="${accountHomePath(defaultAccount.id)}"]`),
    ).toBeVisible();
  });

  test('serves an Arabic 404 on Arabic routes', async ({ page }) => {
    const response = await page.goto('/ar/a/not-a-real-account/', {
      waitUntil: 'domcontentloaded',
    });

    expect(response?.status()).toBe(404);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#not-found-heading-ar')).toBeVisible();
    await expect(
      page.locator(`.not-found-ar a[href="${accountHomePath(defaultAccount.id, 'ar')}"]`),
    ).toBeVisible();
    await expect(page.locator('#not-found-heading-en')).toBeHidden();
  });
});

test.describe('sitemap and robots (#19)', () => {
  test('serves a sitemap of canonical URLs in both locales', async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    const xml = await response.text();

    expect(xml).toContain(`<loc>${PRODUCTION_ORIGIN}${accountHomePath(defaultAccount.id)}</loc>`);
    expect(xml).toContain(
      `<loc>${PRODUCTION_ORIGIN}${accountHomePath(defaultAccount.id, 'ar')}</loc>`,
    );
    const blog = sampleAccountBlog(defaultAccount);
    expect(xml).toContain(`<loc>${PRODUCTION_ORIGIN}${blogUrl(blog.id)}</loc>`);
    expect(xml).not.toContain(`<loc>${PRODUCTION_ORIGIN}/blog/${blog.id}/</loc>`);
  });

  test('robots.txt references the sitemap', async ({ request }) => {
    const response = await request.get('/robots.txt');
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain(`Sitemap: ${PRODUCTION_ORIGIN}/sitemap.xml`);
  });
});

test.describe('canonical redirects (#16)', () => {
  test('the build emits _redirects canonicalization rules', async () => {
    const rules = readFileSync(new URL('../../dist/_redirects', import.meta.url), 'utf8');

    expect(rules).toContain('/a/:account /a/:account/ 301');
    expect(rules).toContain('/a/:account/blog/:blog/index.html /a/:account/blog/:blog/ 301');
    expect(rules).toContain('/ar/a/:account /ar/a/:account/ 301');
    expect(rules).toContain(`/blog/:blog /a/${defaultAccount.id}/blog/:blog/ 301`);
  });
});

test.describe('share metadata (#42)', () => {
  test('blog pages carry og:image, twitter card, and Blog JSON-LD', async ({ page }) => {
    const blog = sampleAccountBlog(defaultAccount);
    await gotoBlog(page, blog.id);

    const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(ogImage).toMatch(/^https:\/\//);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );

    const jsonLdText = await page.locator('script[type="application/ld+json"]').textContent();
    const jsonLd = JSON.parse(jsonLdText ?? '{}') as Record<string, unknown>;
    expect(jsonLd['@type']).toBe('Blog');
    expect(jsonLd.name).toBe(blog.title);
    expect(jsonLd.url).toBe(`${PRODUCTION_ORIGIN}${accountBlogPath(defaultAccount.id, blog.id)}`);
    expect(jsonLd.image).toBe(ogImage);
    const posts = jsonLd.blogPost as Array<Record<string, unknown>>;
    expect(posts.length).toBeGreaterThan(0);
    expect(posts[0]?.['@type']).toBe('BlogPosting');
  });

  test('home pages carry the fallback og:image', async ({ page }) => {
    await gotoLatest(page);

    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      `${PRODUCTION_ORIGIN}/og-default.svg`,
    );
  });
});
