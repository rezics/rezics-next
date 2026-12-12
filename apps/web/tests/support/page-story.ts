import type { Page } from 'playwright';
import { observeStorybook, settle } from '../../scripts/screenshots.ts';

const renderTimeout = 120_000;

/** Install once per page, before the first iframe document can emit render or play events. */
export async function installPageStory(page: Page) {
  await page.addInitScript(observeStorybook);
  return async (url: string, reload = false) => {
    const address = new URL(url);
    const id = address.searchParams.get('id');
    if (!id) throw new Error(`Missing story ID in ${url}`);
    const errors: string[] = [];
    const onError = (error: Error) => errors.push(error.message);
    page.on('pageerror', onError);
    try {
      // Vite can keep loading unrelated modules after the requested story has finished.
      const response = reload
        ? await page.reload({ waitUntil: 'commit' })
        : await page.goto(url, { waitUntil: 'commit' });
      if (!response?.ok()) throw new Error(`Story iframe returned ${response?.status() ?? 'no response'}`);
      await settle(page, id, errors, { timeout: renderTimeout });
      await page.locator('html[data-hydrated]').waitFor();
      const installed = await page.evaluate(() => ({
        locale: document.documentElement.lang,
        recordedFetch: Reflect.get(globalThis, '__rezicsStoryFetchInstalled') === true,
      }));
      const globals = address.searchParams.get('globals');
      if (!installed.recordedFetch || !globals?.split(';').includes(`locale:${installed.locale}`))
        throw new Error(`Unexpected Storybook preview installation: ${JSON.stringify(installed)}`);
      // An open modal makes the underlying page inert, but the route must still have rendered.
      await page.locator('main:not([aria-busy="true"])').waitFor({ state: 'visible' });
      await page.locator('main [data-route-pending]').waitFor({ state: 'hidden' });
      if (errors.length) throw new Error(errors.join('\n'));
    } catch (cause) {
      throw new Error(`Page story failed at ${url}: ${String(cause)}`, { cause });
    } finally {
      page.off('pageerror', onError);
    }
  };
}
