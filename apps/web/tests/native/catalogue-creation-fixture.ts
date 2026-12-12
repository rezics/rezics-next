import { expect } from 'bun:test';
import type { Locator, Page, Route } from 'playwright';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
import { CATALOGUE_CREATE_PARENT_TYPE } from '../../src/features/catalogue/identity-intake.ts';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import type { NativeKernelRequest, NativeWebStack } from './stack.ts';

const serverFunctions = '**/_serverFn/**';

/** Only intercept the submitted draft. Leave preflight and unrelated server functions alone. */
export async function withCommandRoute(
  page: Page,
  marker: string,
  intercept: (route: Route) => Promise<void>,
  exercise: () => Promise<void>,
) {
  if (!marker) throw new Error('Expected a unique command value');
  let delivery: Promise<void> | undefined;
  const failed = Promise.withResolvers<never>();
  const handle = async (route: Route) => {
    const request = route.request();
    if (delivery || request.method() !== 'POST' || !request.postData()?.includes(marker)) return route.fallback();
    try {
      delivery = intercept(route);
      await delivery;
    } catch (error) {
      failed.reject(error);
      await route.abort('failed').catch(() => {});
    }
  };
  await page.route(serverFunctions, handle);
  try {
    await Promise.race([exercise(), failed.promise]);
    if (!delivery) throw new Error('The submitted command did not reach the browser route');
  } finally {
    await page.unroute(serverFunctions, handle);
    await delivery;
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

export async function creationPosts(stack: NativeWebStack, label: string) {
  await stack.syncKernelRequests();
  return stack.kernelRequests().filter((request) => {
    if (request.fixtureRequest || request.method !== 'POST' || request.url !== '/v1/subjects' || !request.body)
      return false;
    return (JSON.parse(request.body) as { labels?: { en?: string } }).labels?.en === label;
  });
}

export async function creationReadStatuses(stack: NativeWebStack, id: string) {
  await stack.syncKernelRequests();
  return stack
    .kernelRequests()
    .filter((request) => !request.fixtureRequest && request.method === 'GET' && request.url === `/v1/subjects/${id}`)
    .map((request) => request.responseStatus);
}

export async function reviewAndCreate(page: Page, reviewTitle: string) {
  const { m } = await import('../../src/paraglide/messages.js');
  const submit = page.getByRole('button', { name: m.catalogue_create_submit(), exact: true });
  await submit.click();
  await page.getByRole('region', { name: reviewTitle, exact: true }).waitFor();
  await submit.click();
}

export async function addCitationPart(group: Locator, label: string, value: string) {
  await chooseBrowserSelect(group.getByRole('combobox', { name: 'Add citation part', exact: true }), label);
  await group.getByRole('button', { name: 'Add', exact: true }).click();
  const part = group.locator('div[data-statement-addition]').filter({
    has: group.page().getByText(label, { exact: true }),
  });
  await part.getByRole('textbox').fill(value);
}

export async function chooseFood(page: Page) {
  const { m } = await import('../../src/paraglide/messages.js');
  await chooseBrowserSelect(page.locator('#create-type-search-mode'), m.catalogue_create_type_exact_id());
  const query = page.locator('#create-type-query');
  await query.fill('wd:Q2095');
  await query.press('Enter');
  await page.getByRole('button', { name: m.catalogue_create_type_select() }).click();
}

export async function failNextCreationCheck(stack: NativeWebStack) {
  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/viewerActions',
    bodyIncludes: CATALOGUE_CREATE_PARENT_TYPE,
    status: 503,
    body: '{"title":"Temporarily unavailable","status":503,"code":"dependency_unavailable"}',
  });
}

export async function failNextIdentitySearch(stack: NativeWebStack) {
  await stack.injectKernelFailureOnce({
    method: 'GET',
    path: '/v1/subjects:suggest',
    status: 503,
    body: '{"title":"Search unavailable","status":503,"code":"dependency_unavailable"}',
  });
}

export async function changeCreationGrant(stack: NativeWebStack, accountId: string, change: 'revoke' | 'restore') {
  const response = await stack.kernel(
    change === 'revoke' ? '/v1/grants:revoke' : '/v1/grants',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        resource: { route: 0, id: GLOBAL_CONTEXT },
        subject: { kind: 'account', id: accountId },
        actions: ['subject:create'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  expect(response.status).toBe(change === 'revoke' ? 200 : 201);
}

export async function withCreationRevoked(stack: NativeWebStack, accountId: string, exercise: () => Promise<void>) {
  await changeCreationGrant(stack, accountId, 'revoke');
  try {
    await exercise();
  } finally {
    await changeCreationGrant(stack, accountId, 'restore');
  }
}
