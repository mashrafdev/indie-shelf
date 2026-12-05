import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await use(page);

    expect(
      pageErrors,
      `Uncaught page errors while running "${testInfo.title}"`
    ).toEqual([]);
  },
});

export { expect };
