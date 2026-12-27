import { afterEach, expect, spyOn, test } from 'bun:test';
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { creationFixture, accountChoice, button, dom, fill, flush, open, send } from './creation-page-fixture';
import { Route } from '../src/routes/login';
import { m } from '../src/paraglide/messages.js';
import { initializeDocumentLocale } from '../src/locale-observation';
import * as passkeys from '../src/passkeys';
import * as stepUp from '../src/step-up';
import { nativeSignInProof } from './sign-in-fixture';
import { readingQuery, readingReview } from './step-up-reading-fixture';
creationFixture();
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
});
const advice = (account: string | null = 'a', required = false, href = '/security') => ({
  methods: { password: true, passkey: true },
  viewer: account
    ? { kind: 'signed-in', account_id: account, email: `${account}@example.test` }
    : { kind: 'signed-out' },
  continuation: { href, requires_sign_in: required },
});
async function setup(
  initial = advice(),
  query = '?return_to=%2Fsecurity',
  supported = true,
  chooser = false,
  providers = '',
) {
  initializeDocumentLocale('en');
  window.history.replaceState(null, '', `/login${query}`);
  for (const spy of [
    spyOn(passkeys, 'passkeysSupported').mockReturnValue(supported),
    spyOn(passkeys, 'passkeyAutofillSupported').mockResolvedValue(false),
  ])
    cleanup.push(() => spy.mockRestore());
  const assign = spyOn(window.location, 'assign').mockImplementation(() => {});
  const ceremony = Promise.withResolvers<passkeys.PasskeySignInResult>();
  const passkey = spyOn(passkeys, 'signInWithPasskey').mockImplementation((options) => {
    options?.onPhase?.('dispatched');
    return ceremony.promise.then((result) => {
      options?.onPhase?.(
        result.ok
          ? 'acknowledged'
          : result.reason === 'unavailable'
            ? 'unknown'
            : result.reason === 'cancelled'
              ? 'cancelled'
              : 'refused',
      );
      return result;
    });
  });
  cleanup.push(
    () => assign.mockRestore(),
    () => passkey.mockRestore(),
  );
  const p = await open(null, {});
  const transport = globalThis.fetch;
  const reads: { body: unknown; resolve: (r: Response) => void }[] = [];
  globalThis.fetch = ((path, init) => {
    if (path !== '/signin/page') return transport(path, init);
    const response = Promise.withResolvers<Response>();
    reads.push({ body: JSON.parse(String(init?.body)), resolve: response.resolve });
    if (reads.length === 1)
      response.resolve(
        Response.json(initial, {
          headers: {
            ...(chooser && { 'X-Rezics-Account-Chooser': '1' }),
            ...(providers && { 'X-Rezics-Social-Providers': providers }),
          },
        }),
      );
    return response.promise;
  }) as typeof fetch;
  const parent = createRootRoute();
  const login = Route.update({ id: '/login', path: '/login', getParentRoute: () => parent } as never);
  const history = createBrowserHistory({ window: dom });
  cleanup.push(() => history.destroy());
  const router = createRouter({ history, routeTree: parent.addChildren([login]) });
  await router.load();
  await p.render(<RouterProvider router={router} />);
  const click = (label: string) => flush(() => button(p.host, label)!.click());
  const enter = () =>
    flush(() => {
      fill(p.host.querySelector<HTMLInputElement>('#login-email')!, 'b@example.test');
      fill(p.host.querySelector<HTMLInputElement>('#login-password')!, 'private password');
    });
  const review = async (next: object | null) => {
    await click(m.auth_login_review_session());
    expect(p.host.textContent).not.toContain('a@example.test');
    await flush(() => reads.at(-1)!.resolve(next ? Response.json(next) : new Response('', { status: 503 })));
  };
  return { ...p, reads, assign, ceremony, passkey, click, enter, review, history };
}

test.each(['password', 'passkey'])(
  'requires_sign_in excludes Switch and Review during pending %s work',
  async (method) => {
    const p = await setup(advice('a', true));
    const oldSwitch = button(p.host, 'Use a different account')!;
    await p.enter();
    await flush(() => {
      if (method === 'password') send(p.host);
      else button(p.host, 'Sign in with a passkey')!.click();
      oldSwitch.click(); // React has not rendered disabled yet.
      button(p.host, m.auth_login_review_session())!.click();
    });
    expect(button(p.host, 'Continue')).toBeUndefined();
    expect(p.host.querySelector<HTMLInputElement>('#login-email')!.value).toBe('b@example.test');
    expect(p.reads).toHaveLength(1);
    expect(p.calls).toHaveLength(method === 'password' ? 1 : 0);
    await flush(() => {
      if (method === 'password') p.calls[0]!.resolve(Response.json(nativeSignInProof(p.calls[0]!.body)));
      else p.ceremony.resolve({ ok: true });
    });
    expect(p.assign).toHaveBeenCalledTimes(1);
  },
);

test('switching A to B retires old Continue before render and during replacement; competing submits dispatch once', async () => {
  const p = await setup();
  const oldContinue = button(p.host, 'Continue')!;
  await flush(() => {
    button(p.host, 'Use a different account')!.click();
    oldContinue.click();
  });
  expect(p.assign).not.toHaveBeenCalled();
  expect(button(p.host, 'Continue')).toBeUndefined();
  expect(p.host.textContent).not.toContain('a@example.test');
  expect(document.activeElement?.id).toBe('login-email');
  await p.enter();
  await flush(() => {
    send(p.host);
    send(p.host);
    oldContinue.click();
    button(p.host, 'Sign in with a passkey')!.click();
  });
  expect(p.calls).toHaveLength(1);
  expect(p.passkey).not.toHaveBeenCalled();
  expect(p.assign).not.toHaveBeenCalled();
  await flush(() => p.calls[0]!.resolve(Response.json({ error: 'authentication_denied' }, { status: 401 })));
  expect(p.host.querySelector('[role=alert]')?.textContent).toContain('email or password is incorrect');
  expect(document.activeElement?.getAttribute('role')).toBe('alert');
});

test('a same-turn Switch cannot submit the retired form credentials or open its passkey prompt', async () => {
  const p = await setup(advice('a', true));
  await p.enter();
  await flush(() => {
    button(p.host, 'Use a different account')!.click();
    send(p.host);
    button(p.host, 'Sign in with a passkey')!.click();
  });
  expect(p.calls).toHaveLength(0);
  expect(p.passkey).not.toHaveBeenCalled();
  expect(p.host.querySelector<HTMLInputElement>('#login-password')!.value).toBe('');
});

test.each(['a', 'b', null, 'unavailable'])(
  'unknown authentication review observes %s without resend or attribution',
  async (viewer) => {
    const p = await setup();
    await p.click('Use a different account');
    await p.enter();
    await flush(() => send(p.host));
    await flush(() => p.calls[0]!.resolve(new Response('', { status: 502 })));
    expect(p.host.textContent).toContain('Sign-in could not be confirmed. It may have completed.');
    expect(button(p.host, 'Continue')).toBeUndefined();
    await p.review(viewer === 'unavailable' ? null : advice(viewer));
    expect(p.calls).toHaveLength(1);
    expect(p.reads).toHaveLength(2);
    expect(p.reads.map((r) => r.body)).toEqual([
      { query: '?return_to=%2Fsecurity' },
      { query: '?return_to=%2Fsecurity' },
    ]);
    expect(p.assign).not.toHaveBeenCalled();
    expect(p.host.textContent).toContain('A matching account does not confirm this attempt');
    expect(p.host.textContent).toContain('The account shown now is a separate check.');
    if (viewer === 'b') expect(p.host.textContent).toContain('account has changed');
    if (viewer === null) expect(p.host.textContent).toContain(m.auth_login_review_signed_out());
    if (viewer === 'unavailable') {
      expect(p.host.textContent).not.toContain('a@example.test');
      expect(button(p.host, 'Try loading sign-in again')).toBeDefined();
    } else if (viewer) {
      await p.click('Continue');
      await flush(() => p.reads.at(-1)!.resolve(Response.json(advice(viewer))));
      expect(p.assign).toHaveBeenCalledWith('/security');
    }
  },
);

test('review invalidates the old control and Continue rechecks the viewer with the exact native return encoding', async () => {
  const href = '/authorize?scope=&scope=openid%20profile&state=%2f&state=';
  const p = await setup(advice('a', false, href), '?scope=&scope=openid%20profile&state=%2f&state=');
  const oldContinue = button(p.host, 'Continue')!;
  await flush(() => {
    button(p.host, m.auth_login_review_session())!.click();
    oldContinue.click();
  });
  expect(p.assign).not.toHaveBeenCalled();
  expect(p.reads.map(({ body }) => body)).toEqual([
    { query: '?scope=&scope=openid%20profile&state=%2f&state=' },
    { query: '?scope=&scope=openid%20profile&state=%2f&state=' },
  ]);
  await flush(() => p.reads[1]!.resolve(Response.json(advice('b', false, href))));
  expect(p.host.textContent).not.toContain('a@example.test');
  await p.click('Continue');
  await flush(() => p.reads[2]!.resolve(Response.json(advice('a', false, href))));
  expect(p.assign).not.toHaveBeenCalled();
  expect(p.host.textContent).toContain('a@example.test');
  await p.click('Continue');
  await flush(() => p.reads[3]!.resolve(Response.json(advice('a', false, href))));
  expect(p.assign).toHaveBeenCalledWith(href);
  expect(p.calls).toHaveLength(0);
});

test('late reviewed advice is retired by pagehide; restoration observes before exposing private controls', async () => {
  const p = await setup();
  await p.click(m.auth_login_review_session());
  await flush(() => window.dispatchEvent(new dom.Event('pagehide') as unknown as Event));
  await flush(() => p.reads[1]!.resolve(Response.json(advice('b'))));
  expect(p.host.textContent).not.toContain('b@example.test');
  await flush(() =>
    window.dispatchEvent(Object.assign(new dom.Event('pageshow'), { persisted: true }) as unknown as Event),
  );
  expect(button(p.host, 'Continue')).toBeUndefined();
  expect(p.reads).toHaveLength(3);
  await flush(() => p.reads[2]!.resolve(Response.json(advice('c'))));
  expect(p.host.textContent).toContain('c@example.test');
  expect(p.calls).toHaveLength(0);
});

test.each(['method', 'browser'])(
  '%s unavailability keeps password validation attached and focuses the first invalid field',
  async (kind) => {
    const p = await setup(
      { ...advice(null), methods: { password: true, passkey: kind !== 'method' } },
      '?return_to=%2Fsecurity',
      kind !== 'browser',
    );
    expect(button(p.host, 'Sign in with a passkey')).toBeUndefined();
    expect(p.host.textContent).toContain(
      kind === 'method' ? m.auth_login_passkey_method_unavailable() : m.auth_login_passkey_browser_unsupported(),
    );
    await flush(() => send(p.host));
    expect(p.calls).toHaveLength(0);
    const email = p.host.querySelector<HTMLInputElement>('#login-email')!;
    expect(document.activeElement).toBe(email);
    expect(email.getAttribute('aria-describedby')).toBe('login-email-error');
    expect(p.host.querySelector('#login-password')?.getAttribute('aria-describedby')).toBe('login-password-error');
  },
);

test('an uncertain explicit passkey offers review without restarting autofill or another assertion', async () => {
  const p = await setup(advice('a', true));
  await p.click('Sign in with a passkey');
  await flush(() => p.ceremony.resolve({ ok: false, reason: 'unavailable' }));
  expect(p.host.textContent).toContain('Sign-in could not be confirmed. It may have completed.');
  await p.review(advice('a'));
  expect(p.host.textContent).toContain('A matching account does not confirm this attempt');
  expect(p.passkey).toHaveBeenCalledTimes(1);
  expect(p.reads).toHaveLength(2);
  expect(p.calls).toHaveLength(0);
  expect(p.assign).not.toHaveBeenCalled();
});

test('session review for an account operation cannot bypass the installed step-up return helper', async () => {
  const confirm = spyOn(stepUp, 'confirmStepUp').mockResolvedValue({ ok: false, message: 'Retained review changed' });
  cleanup.push(() => confirm.mockRestore());
  const p = await setup(advice(), '?management_operation=rename&return_to=%2Faccount%2Frename');
  expect(button(p.host, 'Continue')).toBeUndefined();
  await p.review(advice('b'));
  expect(button(p.host, 'Continue')).toBeUndefined();
  await p.enter();
  await flush(() => send(p.host));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(p.calls).toHaveLength(0);
  expect(p.assign).not.toHaveBeenCalled();
  expect(p.host.textContent).toContain('Retained review changed');
});

test('the password response waits for a second factor and only sends the selected backup code', async () => {
  const p = await setup(advice(null));
  await p.enter();
  await flush(() => send(p.host));
  const profile = p.calls[0]!.body;
  const challenge = 'C'.repeat(43);
  await flush(() =>
    p.calls[0]!.resolve(Response.json({ status: 'second_factor_required', challenge_id: challenge }, { status: 202 })),
  );
  expect(p.assign).not.toHaveBeenCalled();
  expect(p.host.querySelector('#login-password')).toBeNull();
  expect(p.host.querySelector('[data-auth-factor-challenge] input')).not.toBeNull();

  await p.click('Use a backup code');
  await flush(() => {
    fill(p.host.querySelector<HTMLInputElement>('[data-auth-factor-challenge] input')!, '1234-5678-9abc-def0-1234');
  });
  await flush(() => send(p.host));
  expect(p.assign).not.toHaveBeenCalled();
  expect(p.calls[1]).toMatchObject({
    path: '/signin/authenticator',
    body: { challenge_id: challenge, method: 'backup_code', code: '1234-5678-9abc-def0-1234' },
  });
  await flush(() => p.calls[1]!.resolve(Response.json({ ...nativeSignInProof(profile), amr: ['pwd', 'otp', 'mfa'] })));
  expect(p.assign).toHaveBeenCalledWith('https://auth.test/security');
});

test('a provider callback consumes its tab flow once and preserves the original request through MFA', async () => {
  const p = await setup(advice(null), '?scope=&scope=openid&prompt=login&sig=private', false, false, 'github');
  expect(button(p.host, 'Google')).toBeUndefined();
  await p.click('GitHub');
  const start = p.calls[0]!;
  expect(start.path).toBe('/signin/social/start');
  expect(start.body).toEqual({
    action: 'signin',
    provider: 'github',
    flow: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
  });
  const url = 'https://github.com/login/oauth/authorize?state=opaque';
  await flush(() => start.resolve(Response.json({ url })));
  expect(p.assign).toHaveBeenCalledWith(url);
  p.assign.mockClear();
  await flush(() => p.history.push('/login?social=signin'));
  expect(p.calls[1]).toMatchObject({ path: '/signin/social/finish', body: { flow: start.body.flow } });
  const challenge = 'C'.repeat(43);
  await flush(() =>
    p.calls[1]!.resolve(Response.json({ status: 'second_factor_required', challenge_id: challenge }, { status: 202 })),
  );
  expect(p.assign).not.toHaveBeenCalled();
  await p.click('Use a backup code');
  await flush(() =>
    fill(p.host.querySelector<HTMLInputElement>('[data-auth-factor-challenge] input')!, '1234-5678-9abc-def0-1234'),
  );
  await flush(() => send(p.host));
  expect(p.calls[2]).toMatchObject({ path: '/signin/authenticator', body: { challenge_id: challenge } });
  await flush(() =>
    p.calls[2]!.resolve(
      Response.json({
        ...nativeSignInProof({ client_id: 'login', scope: [] }),
        amr: ['federated', 'otp', 'mfa'],
      }),
    ),
  );
  expect(p.assign).toHaveBeenCalledWith('https://auth.test/authorize?scope=&scope=openid');
  await flush(() => p.history.push('/login?social=signin'));
  expect(p.calls.filter(({ path }) => path === '/signin/social/finish')).toHaveLength(1);
});

test('ordinary login can resume a reading review but never requests the private preview profile', async () => {
  const p = await setup(advice(null, false, readingReview), readingQuery);
  await p.enter();
  await flush(() => send(p.host));
  expect(p.calls[0]?.body).toEqual({
    email: 'b@example.test',
    password: 'private password',
    client_id: 'login',
    scope: [],
  });
  await flush(() => p.calls[0]!.resolve(Response.json(nativeSignInProof(p.calls[0]!.body))));
  expect(p.assign).toHaveBeenCalledWith('https://auth.test' + readingReview);
});

test('login advice cannot substitute a different book in a reading preview return', async () => {
  const other = readingReview.slice(0, -1) + '3';
  const p = await setup(advice('a', false, other), readingQuery);
  expect(button(p.host, 'Continue')).toBeUndefined();
  expect(p.host.textContent).not.toContain('a@example.test');
  expect(p.assign).not.toHaveBeenCalled();
});

test.each(['b', 'a'] as const)('choosing saved account b requires review with account %s active', async (active) => {
  const p = await setup(advice(), '?return_to=%2Fsecurity', true, true);
  expect(p.calls[0]?.path).toBe('/signin/accounts');
  await flush(() =>
    p.calls[0]!.resolve(
      Response.json({
        current: 'first',
        account: 'a',
        others: [{ id: 'second', account_id: 'b', email: 'b@example.test' }],
      }),
    ),
  );
  await flush(() => accountChoice(p.host, 'b@example.test')!.click());
  expect(p.calls[1]?.body).toEqual({ action: 'select', current: 'first', target: 'second' });
  await flush(() => p.calls[1]!.resolve(Response.json({})));
  await flush(() => p.reads[1]!.resolve(Response.json(advice(active))));
  expect(p.assign).not.toHaveBeenCalled();
  expect(p.host.textContent).toContain(active + '@example.test');
  if (active === 'b') {
    expect(p.host.textContent).not.toContain('a@example.test');
    expect(p.host.textContent).not.toContain(m.auth_login_viewer_changed());
    expect(p.host.ownerDocument.activeElement?.id).toBe('login-current');
  } else {
    expect(p.host.textContent).toContain(m.auth_login_viewer_changed());
  }
  expect(button(p.host, 'Continue')).toBeDefined();
});
