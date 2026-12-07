import { test as base, expect } from '@playwright/test';

/**
 * Umami's tracker is a third-party script. Serve a local stub so the suite
 * stays offline. The stub beacons to Umami's real default endpoint
 * (`https://gateway.umami.is/api/send`, distinct from the script host) so the
 * generated CSP's connect-src is actually exercised, and records the outcome
 * on <html> for assertions.
 */
const ANALYTICS_STUB = `
window.umami = window.umami || { track() {}, identify() {} };
fetch('https://gateway.umami.is/api/send', { method: 'POST', body: '{}' })
  .then(() => { document.documentElement.dataset.umamiBeacon = 'sent'; })
  .catch(() => { document.documentElement.dataset.umamiBeacon = 'blocked'; });
`;

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.route('https://cloud.umami.is/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/javascript', body: ANALYTICS_STUB }),
    );
    await page.route('https://gateway.umami.is/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/plain',
        headers: { 'access-control-allow-origin': '*' },
        body: 'ok',
      }),
    );

    await use(page);

    expect(pageErrors, `Uncaught page errors while running "${testInfo.title}"`).toEqual([]);
  },
});

export { expect };
