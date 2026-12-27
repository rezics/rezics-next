import { afterEach, expect, spyOn, test } from 'bun:test';
import { ACCOUNT_OPERATION_APPROVAL_MAX_RESPONSE_BYTES, managementOperationProfile } from '@rezics/auth-contract';
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router';
import { creationFixture, approval, button, dom, fill, flush, open, send } from './creation-page-fixture';
import {
  markManagementOperationReturned,
  readPendingManagementOperationStepUp,
} from '../src/management-operation-step-up';

creationFixture();
const { OperatorSessionOpeningPage } = await import('../src/routes/automated.open');
const opening = await import('../src/operator-session-opening');
const { m } = await import('../src/paraglide/messages.js');
const human = '11111111-1111-4111-8111-111111111111';
const operator = '22222222-2222-4222-8222-222222222222';
const subject = '33333333-3333-4333-8333-333333333333';
const operation = { kind: 'opening' as const, operatorAccountId: operator, subjectAccountId: subject };
const openingRequests = ['/account-operations/approve', 'https://auth.test/operator-sessions/open'];
const unknownHistory =
  'The request outcome is still unknown. Checking your session cannot show which request created it.';
const metadata = {
  kind: 'ready' as const,
  metadata: {
    viewer: { accountId: human, publicLabel: null },
    subject: { id: subject, kind: 'actor' as const, publicLabel: null },
    operator: { id: operator, kind: 'organization' as const, publicLabel: null },
    relation: { reservationId: '44444444-4444-4444-8444-444444444444', version: '7' },
  },
};
const proof = (accountId: string) => ({
  account_id: accountId,
  client_id: managementOperationProfile('opening').client_id,
  scope: ['account:manage'],
  auth_time: Math.floor(Date.now() / 1000),
  authn_epoch: 0,
  amr: ['operator'],
});
let read: ReturnType<typeof spyOn<typeof opening, 'loadOpeningMetadata'>> | undefined;
let browser: ReturnType<typeof createBrowserHistory> | undefined;
afterEach(() => {
  read?.mockRestore();
  read = undefined;
  browser?.destroy();
  browser = undefined;
});

async function setup() {
  window.sessionStorage.clear();
  const session = {
    account_id: human,
    client_id: managementOperationProfile('opening').client_id,
    scope: ['account:manage'],
    auth_time: Math.floor(Date.now() / 1000),
    authn_epoch: 0,
    amr: ['pwd'],
  };
  read = spyOn(opening, 'loadOpeningMetadata').mockResolvedValue(metadata);
  const root = createRootRoute();
  const routeTree = root.addChildren(
    ['/automated/open', '/security'].map((path) => createRoute({ getParentRoute: () => root, path })),
  );
  window.history.replaceState(null, '', '/automated/open');
  browser = createBrowserHistory({ window: dom });
  const router = createRouter({ routeTree, history: browser });
  const page = await open(
    <RouterContextProvider router={router}>
      <OperatorSessionOpeningPage />
    </RouterContextProvider>,
    session,
  );
  const click = (label: string) => flush(() => button(page.host, label)!.click());
  const review = async () => {
    await flush(() => {
      fill(page.host.querySelector<HTMLInputElement>('#opening-subject')!, subject);
      fill(page.host.querySelector<HTMLInputElement>('#opening-operator')!, operator);
    });
    await flush(() => send(page.host));
  };
  return { ...page, router, session, click, review };
}

async function submitUnconfirmed(page: Awaited<ReturnType<typeof setup>>) {
  await page.review();
  await flush(() => page.host.querySelector<HTMLInputElement>('#opening-confirm')!.click());
  await flush(() => send(page.host));
  await flush(() => page.calls[0]!.resolve(approval()));
  await flush(() => page.calls[1]!.resolve(new Response(null, { status: 503 })));
  return readPendingManagementOperationStepUp();
}

test('oversized native approval is unavailable and never crosses the submission fence', async () => {
  const page = await setup();
  await page.review();
  await flush(() => page.host.querySelector<HTMLInputElement>('#opening-confirm')!.click());
  await flush(() => send(page.host));
  expect(page.calls.map((call) => call.path)).toEqual(['/account-operations/approve']);
  await flush(() =>
    page.calls[0]!.resolve(
      new Response(' '.repeat(ACCOUNT_OPERATION_APPROVAL_MAX_RESPONSE_BYTES + 1), { status: 200 }),
    ),
  );
  expect(page.calls.map((call) => call.path)).toEqual(['/account-operations/approve']);
  expect(readPendingManagementOperationStepUp()?.phase).not.toBe('submitted');
  expect(page.host.querySelector('[role="alert"]')?.textContent).toContain(
    'The account details are unavailable. Opening is disabled.',
  );
});

test('native acknowledgement stays as generic history after cached retirement', async () => {
  const page = await setup();
  await page.review();
  await flush(() => page.host.querySelector<HTMLInputElement>('#opening-confirm')!.click());
  await flush(() => send(page.host));
  await flush(() => page.calls[0]!.resolve(approval()));
  await flush(() => page.calls[1]!.resolve(Response.json(proof(subject))));
  expect(page.host.querySelector('#opening-current-state-heading')).not.toBeNull();
  await flush(() => transition('pagehide'));
  const summary = page.host.querySelector('#opening-return-heading')?.parentElement;
  expect(summary?.textContent).toContain('The opening request was acknowledged.');
  expect(summary?.textContent).not.toContain(subject);
  expect(summary?.textContent).not.toContain('account:manage');
  expect(page.host.querySelector('#opening-current-state-heading')).toBeNull();
});

test('fresh review refusal leaves the earlier unknown opening in mounted history', async () => {
  const page = await setup();
  const original = await submitUnconfirmed(page);
  const assign = spyOn(window.location, 'assign').mockImplementation(() => {});
  try {
    await page.click('Sign in again to start over');
    const fresh = readPendingManagementOperationStepUp();
    expect(assign).toHaveBeenCalledTimes(1);
    expect(fresh).toMatchObject({ phase: 'awaiting', operation });
    expect(fresh?.operationKey).not.toBe(original?.operationKey);
    expect(markManagementOperationReturned(fresh!)).toBe(true);
    read!.mockResolvedValueOnce({ kind: 'refused' });
    await flush(() => transition('pagehide'));
    await flush(() => transition('pageshow'));
    const summary = page.host.querySelector('#opening-return-heading')?.parentElement?.textContent;
    expect(summary).toContain(unknownHistory);
    expect(summary).toContain('The opening was refused.');
    expect(summary).not.toContain(subject);
    expect(page.host.querySelector('#opening-confirm')).toBeNull();
    expect(page.calls.map((call) => call.path)).toEqual(openingRequests);
  } finally {
    assign.mockRestore();
  }
});

function transition(name: 'pagehide' | 'pageshow') {
  const event = new dom.Event(name);
  if (name === 'pageshow') Object.assign(event, { persisted: true });
  window.dispatchEvent(event as unknown as Event);
}

test('cached return keeps generic unknown history, ignores a late read and separates current readback', async () => {
  const page = await setup();
  const saved = await submitUnconfirmed(page);
  expect(saved).toMatchObject({ phase: 'submitted', operation });
  await flush(() => transition('pagehide'));
  const summary = page.host.querySelector('#opening-return-heading')?.parentElement;
  expect(summary?.textContent).toContain(unknownHistory);
  expect(document.activeElement).toBe(summary);
  expect(summary?.textContent).not.toContain(human);
  expect(summary?.textContent).not.toContain(operator);
  expect(summary?.textContent).not.toContain(subject);
  expect(page.host.querySelector('#opening-confirm')).toBeNull();

  const current = { ...proof(subject), scope: [] };
  const replacement = proof(operator);
  const late = Promise.withResolvers<Response>();
  const baseFetch = globalThis.fetch;
  const readSignals: AbortSignal[] = [];
  let readbacks = 0;
  globalThis.fetch = ((path, init) => {
    if (String(path) === 'https://auth.test/session' && init?.method === 'GET') {
      readSignals.push(init?.signal as AbortSignal);
      readbacks++;
      if (readbacks === 1) return late.promise;
      return Promise.resolve(Response.json(readbacks === 2 ? replacement : current));
    }
    return baseFetch(path, init);
  }) as typeof fetch;

  await flush(() => transition('pageshow'));
  expect(readbacks).toBe(1);
  await flush(() => transition('pagehide'));
  expect(readSignals[0]!.aborted).toBe(true);
  await flush(() => late.resolve(Response.json(current)));
  expect(page.host.querySelector('#opening-current-state-heading')).toBeNull();
  expect(page.host.querySelector('#opening-return-heading')).not.toBeNull();

  await flush(() => transition('pageshow'));
  expect(readbacks).toBe(2);
  expect(readSignals[1]!.aborted).toBe(false);
  expect(readPendingManagementOperationStepUp()).toEqual(saved);
  expect(page.host.querySelector('#opening-return-history')?.textContent).toContain(unknownHistory);
  expect(page.host.querySelector('#opening-current-state-heading')).toBeNull();
  expect(page.host.textContent).toContain('Check current session');
  await page.click('Check current session');
  expect(readbacks).toBe(3);
  expect(document.activeElement?.id).toBe('opening-current-state-heading');
  expect(readSignals[2]!.aborted).toBe(false);
  expect(page.host.querySelector('#opening-current-state-heading')?.textContent).toBe(m.auth_opening_current());
  expect(page.host.textContent).toContain(m.auth_opening_no_scopes());
  expect(page.host.textContent).not.toContain('account:manage');
  expect(page.host.textContent).not.toContain(m.auth_opening_manage_request());
  expect(page.host.textContent).toContain('does not prove that the earlier request created it');
  const currentHistory = page.host.querySelector('#opening-return-history')?.textContent;
  expect(currentHistory).toContain(unknownHistory);
  expect(currentHistory).not.toContain(subject);
  expect(read).toHaveBeenCalledTimes(2);
  expect(page.calls.map((call) => call.path)).toEqual(openingRequests);
  expect(readPendingManagementOperationStepUp()).toEqual(saved);
  await page.click('Dismiss history');
  expect(page.host.querySelector('#opening-return-heading')).toBeNull();
  const currentState = page.host.querySelector('#opening-current-state-heading');
  expect(currentState).not.toBeNull();
  expect(document.activeElement).toBe(currentState);
});

for (const marker of ['absent', 'malformed'] as const)
  test(`${marker} continuation closes exact recovery without clearing cached unknown history`, async () => {
    const page = await setup();
    await submitUnconfirmed(page);
    await flush(() => transition('pagehide'));
    if (marker === 'absent') window.sessionStorage.clear();
    else window.sessionStorage.setItem('rezics.management-operation.step-up', '{');
    await flush(() => transition('pageshow'));
    expect(page.host.querySelector('#opening-return-heading')).not.toBeNull();
    expect(page.host.querySelector('#opening-confirm')).toBeNull();
    expect(page.host.querySelector<HTMLInputElement>('#opening-subject')?.value ?? '').toBe('');
    expect(page.host.querySelector<HTMLInputElement>('#opening-operator')?.value ?? '').toBe('');
    expect(page.host.querySelector('#opening-return-heading')?.textContent).not.toContain(subject);
    expect(read).toHaveBeenCalledTimes(2);
    expect(page.calls.map((call) => call.path)).toEqual(openingRequests);
  });
