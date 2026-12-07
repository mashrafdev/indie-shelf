import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { firstReaderRow, gotoLatest, mockArticles, urlKey } from './support.ts';

const END_MARKER = 'PRINT-END-MARKER-60';

function longArticle(): string {
  const parts = ['<h2>Opening section</h2>'];
  for (let index = 1; index <= 60; index += 1) {
    parts.push(
      `<p>Paragraph ${index}. ${'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor. '.repeat(4)}</p>`,
    );
    if (index === 30) parts.push('<h2>Middle section</h2>');
  }
  parts.push(`<p>${END_MARKER}</p>`);
  return parts.join('');
}

async function openLongReader(page: Page): Promise<void> {
  const row = firstReaderRow(page);
  const info = await row.evaluate((element) => {
    const link = element.querySelector('a.title');
    if (!link) throw new Error('missing title link');
    return {
      blogId: element.dataset.blogId || '',
      href: link.getAttribute('href') ?? '',
    };
  });

  await mockArticles(page, info.blogId, { [urlKey(info.href)]: longArticle() });
  await row.locator('a.title').click();
  await expect(page.locator('#reader')).toHaveJSProperty('open', true);
  await expect(page.locator('#reader-body')).toContainText(END_MARKER);
}

function toolAvailable(command: string): boolean {
  try {
    execFileSync(command, ['-v'], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

function pdfPageCount(pdf: Buffer, path: string): number {
  writeFileSync(path, pdf);
  if (toolAvailable('pdfinfo')) {
    const info = execFileSync('pdfinfo', [path], { encoding: 'utf8' });
    const match = info.match(/^Pages:\s+(\d+)/m);
    if (match) return Number(match[1]);
  }
  const raw = pdf.toString('latin1');
  const pages = raw.match(/\/Type\s*\/Page[^s]/g);
  if (pages) return pages.length;
  const count = raw.match(/\/Count\s+(\d+)/);
  return count ? Number(count[1]) : 0;
}

function pdfText(path: string): string | null {
  if (!toolAvailable('pdftotext')) return null;
  return execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' });
}

test.describe('print stylesheet', () => {
  test('prints the full reader article across pages without app chrome', async ({
    page,
  }, testInfo) => {
    await gotoLatest(page);
    await openLongReader(page);

    await page.emulateMedia({ media: 'print' });

    const printState = await page.evaluate(() => {
      const displayOf = (selector: string) => {
        const element = document.querySelector(selector);
        return element ? getComputedStyle(element).display : 'missing';
      };
      const reader = document.querySelector('#reader');
      const body = document.querySelector('#reader-body');
      if (!reader || !body) throw new Error('reader markup missing');
      return {
        appBar: displayOf('.app-bar'),
        sidebar: displayOf('.sidebar'),
        footer: displayOf('.site-footer'),
        skipLink: displayOf('.skip-link'),
        closeButton: displayOf('.reader-close'),
        originalButton: displayOf('.reader-original'),
        title: displayOf('.reader-title'),
        readerPosition: getComputedStyle(reader).position,
        bodyOverflowY: getComputedStyle(body).overflowY,
        bodyClientHeight: body.clientHeight,
        bodyScrollHeight: body.scrollHeight,
      };
    });

    expect(printState.appBar).toBe('none');
    expect(printState.sidebar).toBe('none');
    expect(printState.footer).toBe('none');
    expect(printState.skipLink).toBe('none');
    expect(printState.closeButton).toBe('none');
    expect(printState.originalButton).toBe('none');
    expect(printState.title).not.toBe('none');
    // print.css declares `position: static`, but Chromium forces modal
    // dialogs to `absolute` in print layout regardless of author styles
    // (even !important). What matters is that it is no longer `fixed`,
    // which repeated the first screen on every page; the PDF assertions
    // below prove the article actually paginates.
    expect(['static', 'absolute']).toContain(printState.readerPosition);
    expect(printState.bodyOverflowY).toBe('visible');
    expect(printState.bodyClientHeight).toBeGreaterThanOrEqual(printState.bodyScrollHeight - 1);

    const pdf = await page.pdf({ format: 'A4' });
    const pdfPath = testInfo.outputPath('reader-print.pdf');
    expect(pdfPageCount(pdf, pdfPath)).toBeGreaterThanOrEqual(2);

    const text = pdfText(pdfPath);
    if (text !== null) {
      expect(text).toContain('Opening section');
      expect(text).toContain('Middle section');
      expect(text).toContain(END_MARKER);
    }
  });

  test('prints the home list without app chrome on a light background', async ({ page }) => {
    await gotoLatest(page);
    await page.emulateMedia({ media: 'print', colorScheme: 'dark' });

    const printState = await page.evaluate(() => {
      const displayOf = (selector: string) => {
        const element = document.querySelector(selector);
        return element ? getComputedStyle(element).display : 'missing';
      };
      const firstRow = document.querySelector('#post-list .row');
      return {
        appBar: displayOf('.app-bar'),
        sidebar: displayOf('.sidebar'),
        footer: displayOf('.site-footer'),
        skipLink: displayOf('.skip-link'),
        filterPanel: displayOf('.filter-panel'),
        postList: displayOf('#post-list'),
        firstRow: firstRow ? getComputedStyle(firstRow).display : 'missing',
        bodyBackground: getComputedStyle(document.body).backgroundColor,
      };
    });

    expect(printState.appBar).toBe('none');
    expect(printState.sidebar).toBe('none');
    expect(printState.footer).toBe('none');
    expect(printState.skipLink).toBe('none');
    expect(printState.filterPanel).toBe('none');
    expect(printState.postList).not.toBe('none');
    expect(printState.firstRow).not.toBe('none');
    expect(printState.bodyBackground).toBe('rgb(255, 255, 255)');
  });
});
