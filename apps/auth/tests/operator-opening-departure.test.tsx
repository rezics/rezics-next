import { afterEach, expect, spyOn, test } from 'bun:test';
import { managementOperationProfile } from '@rezics/auth-contract';
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router';
import {
  creationFixture,
  approval,
  button,
  dom,
  fill,
  flush,
  nativeApprovalReference,
  open,
  send,
} from './creation-page-fixture';
import { readPendingManagementOperationStepUp } from '../src/management-operation-step-up';
import * as operationStepUp from '../src/management-operation-step-up';

creationFixture();
// Load the route after the fixture installs the Start server-function bridge.
const { OperatorSessionOpeningPage } = await import('../src/routes/automated.open');
const opening = await import('../src/operator-session-opening');
const human = '11111111-1111-4111-8111-111111111111';
const operator = '22222222-2222-4222-8222-222222222222';
const subject = '33333333-3333-4333-8333-333333333333';
const metadata = {
  kind: 'ready' as const,
  metadata: {
    viewer: { accountId: human, publicLabel: null },
    subject: { id: subject, kind: 'actor' as const, publicLabel: null },
    operator: { id: operator, kind: 'actor' as const, publicLabel: null },
    relation: { reservationId: '44444444-4444-4444-8444-444444444444', version: '7' },
  },
};
let read: ReturnType<typeof spyOn<typeof opening, 'loadOpeningMetadata'>> | undefined;
let history: ReturnType<typeof createBrowserHistory>;
afterEach(() => {
  read?.mockRestore();
  history?.destroy();
});
async function setup(scopes = ['account:manage']) {
  const session = {
    account_id: human,
    client_id: managementOperationProfile('opening').client_id,
    scope: scopes,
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
  history = createBrowserHistory({ window: dom });
  const router = createRouter({ routeTree, history });
  const page = await open(
    <RouterContextProvider router={router}>
      <OperatorSessionOpeningPage />
    </RouterContextProvider>,
    session,
  );
  const click = (name: string) => flush(() => button(document.body, name)!.click());
  const input = (id: string) => page.host.querySelector<HTMLInputElement>(`#opening-${id}`)!;
  const navigate = (to = '/security') =>
    flush(() => {
      router.history.push(to);
    });
  const unload = () => {
    const event = new dom.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event as unknown as Event);
    return event.defaultPrevented;
  };
  const review = async () => {
    await flush(() => {
      fill(input('subject'), subject);
      fill(input('operator'), operator);
    });
    await flush(() => send(page.host));
  };
  return { ...page, session, router, click, input, navigate, unload, review };
}
test('clean input leaves freely; invalid input, feedback and keyboard focus survive Stay', async () => {
  const p = await setup();
  expect(p.unload()).toBe(false);
  await p.navigate();
  expect(p.router.history.location.pathname).toBe('/security');
  await p.navigate('/automated/open');
  await flush(() => {
    fill(p.input('subject'), 'invalid');
    fill(p.input('operator'), operator);
  });
  await flush(() => send(p.host));
  const feedback = p.host.querySelector('[role=alert]')!.textContent;
  p.input('subject').focus();
  expect(p.unload()).toBe(true);
  await p.navigate();
  expect(document.querySelector('[role=alertdialog]')).not.toBeNull();
  await p.click('Stay');
  expect(p.input('subject').value).toBe('invalid');
  expect(p.host.querySelector('[role=alert]')!.textContent).toBe(feedback);
  expect(document.activeElement).toBe(p.input('subject'));
  await p.navigate();
  await p.click('Leave');
  expect(p.router.history.location.pathname).toBe('/security');
  expect(p.unload()).toBe(false);
});
test('Stay keeps the confirmed tuple and key; submitted departure returns through readback alone', async () => {
  const p = await setup();
  await p.review();
  const selected = read!.mock.calls[0]![0];
  await flush(() => p.input('confirm').click());
  p.input('confirm').focus();
  await p.navigate();
  await p.click('Stay');
  expect(p.input('confirm').checked).toBe(true);
  expect(document.activeElement).toBe(p.input('confirm'));
  expect(read).toHaveBeenCalledTimes(1);
  await flush(() => send(p.host));
  expect(p.calls[0]!.body).toEqual(selected);
  await flush(() => p.calls[0]!.resolve(approval()));
  expect(p.calls[1]!.body).toEqual({ ...selected, reference: nativeApprovalReference });
  const saved = readPendingManagementOperationStepUp();
  expect(saved).toMatchObject({ ...selected, phase: 'submitted' });
  await p.navigate();
  await p.click('Stay');
  expect(p.unload()).toBe(true);
  await p.navigate();
  expect(document.querySelector('[role=alertdialog]')?.textContent).toContain(
    'The server may continue processing this opening after you leave',
  );
  await p.click('Leave');
  await flush(() => p.calls[1]!.resolve(new Response(null, { status: 503 })));
  expect(readPendingManagementOperationStepUp()).toEqual(saved);
  Object.assign(p.session, { account_id: subject, amr: ['operator'] });
  const readsBeforeReturn = p.sessionReads.length;
  await p.navigate('/automated/open');
  expect(p.host.querySelector('#opening-current-state-heading')?.parentElement?.textContent).toContain(subject);
  expect(p.host.querySelector('#opening-return-history')?.textContent).toContain(
    'A session opening request may have reached the server.',
  );
  expect(p.sessionReads.slice(readsBeforeReturn)).toEqual([{ method: 'GET', cookie: 'auth_session=original' }]);
  expect(p.calls.map((call) => call.path)).toEqual([
    '/account-operations/approve',
    'https://auth.test/operator-sessions/open',
  ]);
  expect(readPendingManagementOperationStepUp()).toEqual(saved);
  expect(p.unload()).toBe(true);
});
test('Leave retires pending approval without starting issuance', async () => {
  const p = await setup();
  await p.review();
  await flush(() => p.input('confirm').click());
  await flush(() => send(p.host));
  await p.navigate();
  await p.click('Leave');
  expect(p.host.querySelector('#opening-return-history')?.textContent).toContain('No session opening was sent.');
  await flush(() => p.calls[0]!.resolve(approval()));
  expect(p.calls).toHaveLength(1);
});
for (const change of ['caller', 'scope'] as const)
  test(`${change} replacement invalidates an open review prompt without offering old authority`, async () => {
    const p = await setup();
    await p.review();
    expect(p.input('confirm')).not.toBeNull();
    await p.navigate();
    expect(document.querySelector('[role=alertdialog]')).not.toBeNull();
    Object.assign(p.session, change === 'caller' ? { account_id: operator } : { scope: [] });
    await flush(() => window.dispatchEvent(new dom.Event('focus') as unknown as Event));
    expect(p.router.history.location.pathname).toBe('/security');
    expect(p.unload()).toBe(false);
    expect(p.host.querySelector('#opening-confirm')).toBeNull();
    expect(p.calls).toHaveLength(0);
  });
test('deliberate fresh-human authentication bypasses unload warnings and retains the original tuple', async () => {
  const p = await setup([]);
  const assign = spyOn(window.location, 'assign').mockImplementation(() => {});
  try {
    await p.review();
    await p.click('Sign in again');
    expect(assign).toHaveBeenCalledTimes(1);
    expect(p.unload()).toBe(false);
    expect(readPendingManagementOperationStepUp()).toMatchObject({
      accountId: human,
      phase: 'awaiting',
      operation: { kind: 'opening', operatorAccountId: operator, subjectAccountId: subject },
    });
  } finally {
    assign.mockRestore();
  }
});

test('a fresh restart uses a new key and never retries the unknown opening', async () => {
  const p = await setup();
  const assign = spyOn(window.location, 'assign').mockImplementation(() => {});
  try {
    await p.review();
    await flush(() => p.input('confirm').click());
    await flush(() => send(p.host));
    await flush(() => p.calls[0]!.resolve(approval()));
    const previous = readPendingManagementOperationStepUp();
    expect(previous).not.toBeNull();
    await flush(() => p.calls[1]!.resolve(new Response(null, { status: 503 })));
    await p.click('Sign in again to start over');
    const restarted = readPendingManagementOperationStepUp();
    expect(assign).toHaveBeenCalledTimes(1);
    expect(restarted).toMatchObject({ kind: 'opening', phase: 'awaiting', operation: previous!.operation });
    expect(restarted?.operationKey).not.toBe(previous?.operationKey);
    expect(p.calls).toHaveLength(2);
  } finally {
    assign.mockRestore();
  }
});

test('blocked continuation storage keeps current-session Retry read-only', async () => {
  const p = await setup();
  await p.review();
  await flush(() => p.input('confirm').click());
  await flush(() => send(p.host));
  await flush(() => p.calls[0]!.resolve(approval()));
  const saved = readPendingManagementOperationStepUp();
  await flush(() => p.calls[1]!.resolve(new Response(null, { status: 503 })));
  const blocked = spyOn(operationStepUp, 'storePendingManagementOperationStepUp').mockReturnValue(false);
  try {
    await p.click('Sign in again to start over');
    expect(p.host.querySelector('[role="alert"]')?.textContent).toContain('The account details are unavailable.');
    expect(blocked).toHaveBeenCalledTimes(1);
    expect(p.calls).toHaveLength(2);
    expect(readPendingManagementOperationStepUp()).toEqual(saved);
    const readsBeforeRetry = p.sessionReads.length;
    await p.click('Check current session');
    expect(p.sessionReads).toHaveLength(readsBeforeRetry + 1);
    expect(p.calls).toHaveLength(2);
    expect(readPendingManagementOperationStepUp()).toEqual(saved);
  } finally {
    blocked.mockRestore();
  }
});
