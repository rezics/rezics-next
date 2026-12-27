import { expect, test } from 'bun:test';
import {
  creationFixture,
  createFixtureHistory,
  departureDialog,
  dom,
  flush,
  flushFrame,
  mountPage,
} from './creation-page-fixture';
creationFixture();
const { createRootRoute, createRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { Route } = await import('../src/routes/consent');
const { m } = await import('../src/paraglide/messages.js');

const unknown = 'An earlier approval result is unknown';
test('mounted history survives loss of current review, replacement, new acknowledgement and local refusal', async () => {
  const calls: { url: string; init?: RequestInit; resolve: (response: Response) => void }[] = [];
  globalThis.fetch = ((input, init) =>
    new Promise<Response>((resolve) => calls.push({ url: String(input), init, resolve }))) as typeof fetch;
  const body = {
    client_id: 'reader',
    display_name: 'Private former target',
    requested: ['openid'],
    scopes: ['openid', 'offline_access'],
    granted: ['offline_access'],
    pending_reduction: false,
    acting_account: { account_id: 'former-actor', email: 'former@example.test' },
    decisions: { allow: true, decline: true, switch_account: true },
  };
  const parent = createRootRoute();
  const route = createRoute({ path: '/consent', getParentRoute: () => parent, component: Route.options.component });
  const outside = createRoute({
    getParentRoute: () => parent,
    path: '/security',
    component: () => <p>Security destination</p>,
  });
  window.history.replaceState(null, '', '/consent?client_id=reader&scope=openid');
  const history = createFixtureHistory();
  const router = createRouter({ routeTree: parent.addChildren([route, outside]), history });
  await router.load();
  const { host } = await mountPage(<RouterProvider router={router} />);
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!;
  const click = (label: string) => flush(() => button(label).click());
  const answer = (status: number, value: unknown = body) =>
    flush(() => calls.at(-1)!.resolve(Response.json(value, { status })));
  let historyVisible = true;
  const privateGone = () => {
    for (const text of ['former@example.test', 'former-actor', 'Private former target', 'offline_access'])
      expect(host.innerHTML).not.toContain(text);
    expect(button('Approve')).toBeUndefined();
    if (historyVisible) expect(host.textContent).toContain(unknown);
    else expect(host.textContent).not.toContain(unknown);
  };
  const retry = async (label: string) => {
    const count = calls.length;
    await flush(() => {
      button(label).click();
      button(label)?.click();
    });
    expect(calls).toHaveLength(count + 1);
    expect(calls.at(-1)!.init?.method).not.toBe('POST');
    expect(calls.at(-1)!.url).toBe('/consent/reader?scope=openid');
    privateGone();
  };
  await answer(200);
  await flush(() => {
    button('Approve').click();
    button('Approve').click();
  });
  expect(calls).toHaveLength(2);
  expect(host.textContent).toContain('Sending approval');
  const switchAccount = host.querySelector<HTMLAnchorElement>('a[href^="/login?"]')!;
  await flush(() => {
    switchAccount.focus();
    switchAccount.click();
  });
  await departureDialog();
  await flushFrame();
  expect(document.activeElement?.textContent).toBe('Stay');
  await flush(() =>
    document.activeElement!.dispatchEvent(new dom.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  );
  await flushFrame();
  expect(Boolean(document.querySelector('[role=alertdialog]'))).toBe(false);
  expect(document.activeElement === switchAccount, 'Escape restores focus to Switch account').toBe(true);
  expect(calls).toHaveLength(2);
  expect(button('Approve').disabled).toBe(true);
  // Retire private DOM synchronously even while the POST is still in flight.
  await flush(() => window.dispatchEvent(new dom.Event('pagehide')));
  privateGone();
  await flush(() => window.dispatchEvent(new dom.Event('pageshow')));
  expect(calls).toHaveLength(3);
  await flush(() =>
    calls[1]!.resolve(
      Response.json({
        client_id: 'reader',
        account_id: 'former-actor',
        requested: ['openid'],
        scope: ['offline_access', 'openid'],
      }),
    ),
  );
  expect(host.textContent).not.toContain('Access approved.');
  await answer(401, { code: 'authentication_denied' });
  privateGone();
  const signIn = host.querySelector<HTMLAnchorElement>('a[href^="/login?"]')!;
  expect(new URL(signIn.href).searchParams.get('return_to')).toBe('/consent?client_id=reader&scope=openid');
  await retry(m.auth_consent_review_current());
  await answer(404, {});
  privateGone();
  const connections = host.querySelector<HTMLAnchorElement>('a[href="/security#connections"]')!;
  expect(connections.textContent).toContain(m.auth_security_connections());
  expect(host.textContent).toContain(m.auth_consent_lookup_limit());
  expect(button(m.auth_consent_review_current())).toBeUndefined();
  await flush(() => {
    connections.focus();
    connections.click();
  });
  await departureDialog();
  await flushFrame();
  await click('Stay');
  await flushFrame();
  expect(document.activeElement === connections, 'Stay restores focus to Connected apps').toBe(true);
  privateGone();
  await retry(m.auth_consent_check_request());
  await answer(200, { malformed: true });
  privateGone();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(document.activeElement === button(m.auth_consent_check_request()), 'Retry receives focus').toBe(true);
  await retry(m.auth_consent_check_request());
  await answer(409, { error: 'authentication_denied', code: 'stale_review' });
  privateGone();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  await retry(m.auth_consent_check_request());
  const replacement = {
    ...body,
    display_name: 'Current target',
    granted: [],
    acting_account: { account_id: 'replacement', email: 'current@example.test' },
  };
  await answer(200, replacement);
  expect(host.textContent).not.toContain('former@example.test');
  expect(host.textContent).not.toContain('offline_access');
  expect(host.textContent).toContain(unknown);
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Review permissions');
  await click('Approve');
  await click('Hide earlier notice');
  historyVisible = false;
  expect(button('Approve').disabled).toBe(true);
  expect(host.textContent).not.toContain(unknown);
  expect(dom.sessionStorage.length).toBe(2);
  await answer(200, { client_id: 'reader', account_id: 'replacement', requested: ['openid'], scope: ['openid'] });
  expect(host.textContent).toContain('Access approved.');
  expect(host.textContent).not.toContain(unknown);
  await retry(m.auth_consent_review_current());
  await answer(200, replacement);
  await click('Decline');
  expect(host.textContent).toContain('An earlier approval may still have taken effect.');
  expect(host.textContent).not.toContain(unknown);
  // Current readback and a local refusal never send an additional decision.
  expect(calls.filter((call) => call.init?.method === 'POST')).toHaveLength(2);
  const exit = host.querySelector<HTMLAnchorElement>('a[href="/security"]')!;
  await flush(() => {
    exit.focus();
    exit.click();
  });
  expect((await departureDialog()).textContent).toContain('Leaving does not cancel');
  await flushFrame();
  await click('Stay');
  await flushFrame();
  expect(document.activeElement === exit, 'Stay restores focus to the Security link').toBe(true);
  expect(host.textContent).not.toContain(unknown);
  const unload = new dom.Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  await flush(() => exit.click());
  await departureDialog();
  await click('Leave');
  expect(host.textContent).toContain('Security destination');
  expect(host.textContent).not.toContain('current@example.test');
});
