import { expect } from 'bun:test';
import type { Locator, Page, Route } from 'playwright';
import type { NativeKernelRequest } from './stack.ts';

const serverFunctions = '**/_serverFn/**';

/** Only intercept the submitted draft. Eligibility and other server functions also use POST. */
export async function withCommandRoute(
  page: Page,
  marker: string,
  intercept: (route: Route) => Promise<void>,
  exercise: () => Promise<void>,
) {
  if (!marker) throw new Error('Expected a unique command value');
  let claimed = false;
  const failed = Promise.withResolvers<never>();
  const handle = async (route: Route) => {
    const request = route.request();
    if (claimed || request.method() !== 'POST' || !request.postData()?.includes(marker)) return route.fallback();
    claimed = true;
    try {
      await intercept(route);
    } catch (error) {
      failed.reject(error);
      await route.abort('failed').catch(() => {});
    }
  };
  await page.route(serverFunctions, handle);
  try {
    await Promise.race([exercise(), failed.promise]);
    if (!claimed) throw new Error('The submitted command did not reach the browser route');
  } finally {
    await page.unroute(serverFunctions, handle);
  }
}

/** Complete the real server function and lose its reply before the browser receives it. */
export async function loseCommandResponse(
  page: Page,
  marker: string,
  submit: () => Promise<void>,
  recovery: Locator,
) {
  let body = '';
  await withCommandRoute(
    page,
    marker,
    async (route) => {
      const response = await route.fetch({ maxRedirects: 0 });
      try {
        // The server function returns 200. The independent kernel trace owns the native write status.
        expect(response.status()).toBe(200);
        body = await response.text();
        if (!body) throw new Error('Missing upstream command response');
      } finally {
        await response.dispose();
      }
      await route.abort('failed');
    },
    async () => {
      await submit();
      await recovery.waitFor({ state: 'visible' });
    },
  );
  return body;
}

export async function loseCreationResponse(page: Page, label: string, submit: () => Promise<void>) {
  const { m } = await import('../../src/paraglide/messages.js');
  return loseCommandResponse(page, label, submit, page.getByText(m.catalogue_create_uncertain(), { exact: true }));
}

export function expectExactCreationRetry(attempts: NativeKernelRequest[]) {
  expect(attempts.map((attempt) => attempt.responseStatus)).toEqual([201, 201]);
  const [first, retry] = attempts;
  expect(first!.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  expect(retry!.idempotencyKey).toBe(first!.idempotencyKey);
  expect(first!.body).toBeTruthy();
  expect(retry!.body).toBe(first!.body);
}
