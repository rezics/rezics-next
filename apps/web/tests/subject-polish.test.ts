import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { chromium, type Browser } from 'playwright';

const desktop = { width: 1280, height: 860 };
const phone = { width: 390, height: 844 };
const timeout = 300_000;

let browser: Browser | undefined;
let subjectServer: Awaited<ReturnType<typeof startDevServer>> | undefined;

afterAll(async () => {
  try {
    await browser?.close();
  } finally {
    await subjectServer?.stop();
  }
});

const bambooCutter = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e03';

test(
  'a subject page lists each property once, as one term followed by its values',
  async () => {
    // This reading uses the app's fake Kernel, with its committed Subject data.
    subjectServer = await startDevServer({ env: { KERNEL_ORIGIN: '' }, warmUpPaths: [] });
    browser = await chromium.launch();
    for (const viewport of [desktop, phone]) {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await page.goto(`${subjectServer.origin}/en/subjects/${bambooCutter}`, {
        waitUntil: 'domcontentloaded',
        timeout: 90_000,
      });
      await page.getByRole('heading', { name: 'The Tale of the Bamboo Cutter', level: 1, exact: true }).waitFor();
      const terms = await page.evaluate(() =>
        [...document.querySelectorAll('main dt')].map((term) => ({
          text: term.textContent?.trim() ?? '',
          hidden: term.closest('[aria-hidden="true"]') !== null,
          nested: term.parentElement?.closest('dd') !== null,
        })),
      );
      // Every term names something; an empty term is announced as a blank entry.
      expect(terms.filter((term) => term.text === '' || term.hidden)).toEqual([]);
      const properties = terms.filter((term) => !term.nested).map((term) => term.text);
      for (const label of ['Author', 'Genre']) expect(properties.filter((item) => item === label)).toHaveLength(1);
      const genre = page.getByRole('term').filter({ hasText: /^Genre$/ });
      const values = await genre.evaluate((term) => {
        const values: string[] = [];
        for (let next = term.nextElementSibling; next?.tagName === 'DD'; next = next.nextElementSibling)
          values.push(next.textContent?.trim() ?? '');
        return values;
      });
      expect(values).toHaveLength(2);
      await page.context().close();
    }
  },
  timeout,
);
