import { test as base, expect } from '@playwright/test';

/**
 * Umami's tracker is a third-party script. Serve a local stub so the suite
 * stays offline; tests that care can assert `window.umami` because the stub
 * records that the browser actually loaded the tag.
 */
const ANALYTICS_STUB = 'window.umami = window.umami || { track() {}, identify() {} };';

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.route('https://cloud.umami.is/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/javascript', body: ANALYTICS_STUB }),
    );

    await use(page);

    expect(pageErrors, `Uncaught page errors while running "${testInfo.title}"`).toEqual([]);
  },
});

export { expect };
