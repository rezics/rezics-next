import { managementOperationProfile } from '@rezics/auth-contract';
import { recoveryPage } from '../../../services/auth/src/recovery-page';
import { afterAll, afterEach, expect, spyOn, test } from 'bun:test';
import { creationFixture, button, dom, fill, flush, open as mount, send } from './creation-page-fixture';
import type { PasskeySignInResult } from '../src/passkeys';
import { nativeSignInOptions, nativeSignInProof } from './sign-in-fixture';
import { readingProfile, readingQuery, readingReview } from './step-up-reading-fixture';
import { m } from '../src/paraglide/messages.js';

creationFixture();
let cleanup = () => {};
afterEach(() => cleanup());
const previousScrollTo = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
Object.defineProperty(globalThis, 'scrollTo', { value: dom.scrollTo.bind(dom), configurable: true, writable: true });
afterAll(() => {
  if (previousScrollTo) Object.defineProperty(globalThis, 'scrollTo', previousScrollTo);
  else Reflect.deleteProperty(globalThis, 'scrollTo');
});
const { createRootRoute, createRoute, createRouter, createBrowserHistory, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { Route } = await import('../src/routes/step-up');
const passkeys = await import('../src/passkeys');
const { WebAuthnAbortService } = await import('@simplewebauthn/browser');
const signInQuery =
  '?response_type=code&client_id=rezics-website&redirect_uri=https%3A%2F%2Fweb.rezics.test%2Fauth%2Fcallback' +
  '&scope=openid+offline_access&state=opaque%2Bstate%26next%3D%2Fevil&nonce=nonce%2Fone' +
  '&code_challenge=challenge&code_challenge_method=S256&resource=https%3A%2F%2Fapi.rezics.test' +
  '&resource=urn%3Asecond&empty=&prompt=login&prompt=select_account&max_age=600&exp=1893456000&sig=opaque-signature';

async function setup(query = signInQuery) {
  window.history.replaceState(null, '', `/step-up${query}`);
  const parent = createRootRoute({ component: Outlet });
  const stepUp = createRoute({ path: '/step-up', getParentRoute: () => parent, component: Route.options.component });
  const away = createRoute({ getParentRoute: () => parent, path: '/away', component: () => 'Away' });
  const history = createBrowserHistory({ window: dom });
  const router = createRouter({ routeTree: parent.addChildren([stepUp, away]), history });
  await router.load();
  const supported = spyOn(passkeys, 'passkeysSupported').mockReturnValue(true);
  const ceremony = Promise.withResolvers<PasskeySignInResult>();
  const signInWithPasskey = spyOn(passkeys, 'signInWithPasskey').mockImplementation(() => ceremony.promise);
  const cancel = spyOn(WebAuthnAbortService, 'cancelCeremony');
  const assign = spyOn(window.location, 'assign').mockImplementation(() => {});
  const page = await mount(<RouterProvider router={router} />, {});
  const navigate = async (href: string) => {
    let navigation!: Promise<unknown>;
    await flush(async () => {
      navigation = router.navigate({ href });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return { navigation };
  };
  const choose = (label: 'Stay' | 'Leave') =>
    flush(() => document.body.querySelector<HTMLButtonElement>(`[data-${label.toLowerCase()}]`)!.click());
  const unload = () => {
    const event = new dom.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event as unknown as Event);
    return event.defaultPrevented;
  };
  const dispose = () => {
    history.destroy();
    for (const spy of [supported, signInWithPasskey, cancel, assign]) spy.mockRestore();
  };
  cleanup = dispose;
  return {
    ...page,
    router,
    ceremony,
    signInWithPasskey,
    cancel,
    assign,
    navigate,
    choose,
    unload,
    dispose,
  };
}

test('Stay keeps validation and masked input; replacement starts a clean request', async () => {
  const page = await setup();
  expect(page.unload()).toBe(false);
  const email = page.host.querySelector<HTMLInputElement>('[name=email]')!;
  const password = page.host.querySelector<HTMLInputElement>('[name=password]')!;
  await flush(() => {
    fill(email, 'invalid');
    fill(password, 'private password');
    send(page.host);
  });
  expect(email.getAttribute('aria-invalid')).toBe('true');
  expect(page.unload()).toBe(true);
  await page.navigate('/away');
  expect(document.body.querySelector('[data-stay]')).not.toBeNull();
  await page.choose('Stay');
  expect([email.value, password.value, password.type, email.getAttribute('aria-invalid')]).toEqual([
    'invalid',
    'private password',
    'password',
    'true',
  ]);
  expect(document.activeElement === email, 'Stay restores focus to the email input').toBe(true);
  const replacement = await page.navigate('/step-up?return_to=%2Fsecurity&nonce=replaced');
  await replacement.navigation;
  expect(page.router.history.location.pathname).toBe('/step-up');
  expect(page.host.querySelector<HTMLInputElement>('[name=email]')!.value).toBe('');
  expect(page.unload()).toBe(false);
});

test('Leave retires a dispatched password continuation without cancelling its sign-in', async () => {
  const page = await setup();
  await flush(() => {
    fill(page.host.querySelector('[name=email]')!, 'reader@example.test');
    fill(page.host.querySelector('[name=password]')!, 'private password');
    send(page.host);
  });
  expect(page.calls[0]?.path).toBe('/signin');
  expect(page.unload()).toBe(true);
  const { navigation } = await page.navigate('/away');
  await page.choose('Leave');
  await navigation;
  expect(page.cancel).not.toHaveBeenCalled();
  page.calls[0]!.resolve(Response.json(nativeSignInProof(page.calls[0]!.body)));
  await flush(() => Promise.resolve());
  expect(page.assign).not.toHaveBeenCalled();
});

test('Leave cancels an unfinished browser passkey ceremony', async () => {
  const page = await setup();
  await flush(() => button(page.host, 'Verify with a passkey')!.click());
  expect(page.unload()).toBe(true);
  const { navigation } = await page.navigate('/away');
  await page.choose('Leave');
  await navigation;
  expect(page.cancel).toHaveBeenCalledTimes(1);
  expect(page.calls).toHaveLength(0);
  page.ceremony.resolve({ ok: false, reason: 'cancelled' });
});

test('successful confirmation releases a blocked departure and continues to its target', async () => {
  const page = await setup();
  await flush(() => {
    fill(page.host.querySelector('[name=email]')!, 'reader@example.test');
    fill(page.host.querySelector('[name=password]')!, 'private password');
    send(page.host);
  });
  await page.navigate('/away');
  expect(document.body.querySelector('[data-stay]')).not.toBeNull();
  page.calls[0]!.resolve(Response.json(nativeSignInProof(page.calls[0]!.body)));
  await flush(() => Promise.resolve());
  expect(page.router.history.location.pathname).toBe('/step-up');
  expect(page.assign).toHaveBeenCalledTimes(1);
  expect(document.body.querySelector('[data-stay]')).toBeNull();
  expect(page.unload()).toBe(false);
});

const { completeStepUpFactor, confirmStepUp, confirmStepUpWithPasskey } = await import('../src/step-up');
const { accountOperationProfile } = await import('../src/account-operation-step-up');
const accountId = '11111111-1111-4111-8111-111111111111';
const organizationId = '22222222-2222-4222-8222-222222222222';
for (const method of ['password', 'passkey'] as const)
  for (const phase of ['authentication', 'session'] as const)
    for (const kind of ['delete', 'organization', 'organization-delete'] as const)
      test(`${method} ${kind} refuses changed continuations during ${phase}`, async () => {
        const organization = kind === 'organization-delete';
        const storageKey = organization ? 'rezics.organization-delete.step-up' : 'rezics.account-operation.step-up';
        const query = organization
          ? '?organization_delete=1&return_to=%2Forganizations%2Fdelete'
          : `?account_operation=${kind}&return_to=${kind === 'delete' ? '%2Faccount%2Fdelete' : '%2Forganizations%2Fnew'}`;
        const original = organization
          ? {
              version: 1,
              operation: 'delete',
              humanAccountId: accountId,
              organizationId,
              operationKey: 'a'.repeat(32),
              returnTo: '/organizations/delete',
            }
          : {
              version: 1,
              kind,
              accountId,
              operationKey: 'a'.repeat(32),
              operation: kind === 'delete' ? { kind, accountId } : { kind, handle: 'original' },
              returnTo: kind === 'delete' ? '/account/delete' : '/organizations/new',
            };
        for (const replacement of [
          null,
          '{',
          JSON.stringify({ ...original, operationKey: 'b'.repeat(32) }),
          JSON.stringify({ ...original, returnTo: '/security' }),
          JSON.stringify(
            organization
              ? { ...original, organizationId: '33333333-3333-4333-8333-333333333333' }
              : {
                  ...original,
                  operation:
                    kind === 'organization'
                      ? { kind, handle: 'replacement' }
                      : { kind: 'organization', handle: 'replacement' },
                  kind: 'organization',
                  returnTo: '/organizations/new',
                  submitted: false,
                },
          ),
        ]) {
          window.sessionStorage.setItem(storageKey, JSON.stringify(original));
          const authentication = Promise.withResolvers<Response>();
          const observed = Promise.withResolvers<Response>();
          const observing = Promise.withResolvers<void>();
          const paths: string[] = [];
          const profile = accountOperationProfile(kind === 'organization' ? kind : 'delete');
          const request = spyOn(globalThis, 'fetch').mockImplementation((input) => {
            const url = new URL(input instanceof Request ? input.url : String(input), 'https://auth.test');
            expect(url.origin).toBe('https://auth.test');
            paths.push(url.pathname);
            if (url.pathname === '/session') {
              observing.resolve();
              return observed.promise;
            }
            return authentication.promise;
          });
          const passkey = Promise.withResolvers<PasskeySignInResult>();
          const ceremony = spyOn(passkeys, 'signInWithPasskey').mockImplementation(() => passkey.promise);
          const authenticate = () => {
            authentication.resolve(Response.json(nativeSignInProof(profile, 'pwd', accountId)));
            passkey.resolve({ ok: true });
          };
          try {
            const outcome =
              method === 'password'
                ? confirmStepUp('person@example.test', 'private password', query, 'https://auth.test')
                : confirmStepUpWithPasskey(query, 'https://auth.test');
            if (phase === 'session') {
              authenticate();
              await observing.promise;
            }
            if (replacement === null) window.sessionStorage.removeItem(storageKey);
            else window.sessionStorage.setItem(storageKey, replacement);
            authenticate();
            observed.resolve(
              Response.json(nativeSignInProof(profile, method === 'passkey' ? 'pop' : 'pwd', accountId)),
            );
            expect(await outcome).toEqual({ ok: false, message: m.auth_step_up_continuation_changed() });
            expect(window.sessionStorage.getItem(storageKey)).toBe(replacement);
            expect(paths.every((path) => path === '/signin' || path === '/session')).toBe(true);
            if (phase === 'authentication') expect(paths).not.toContain('/session');
          } finally {
            request.mockRestore();
            ceremony.mockRestore();
          }
        }
      });

test('step-up removes old account advice during refresh and rejects late viewer results', async () => {
  const page = await setup();
  const old = Promise.withResolvers<Response>();
  const nativePage = (account: string) =>
    Response.json(
      recoveryPage(
        'step-up',
        { minPasswordLength: 8, maxPasswordLength: 128 },
        { kind: 'signed-in', account_id: account, email: `${account}@example.test` },
      ),
    );
  const request = spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(nativePage('first'))
    .mockImplementationOnce(() => old.promise)
    .mockResolvedValueOnce(nativePage('replacement'));
  try {
    await flush(() => window.dispatchEvent(new dom.Event('focus') as unknown as Event));
    expect(page.host.textContent).toContain('first@example.test');
    await flush(() => window.dispatchEvent(new dom.Event('focus') as unknown as Event));
    expect(page.host.textContent).not.toContain('first@example.test');
    await flush(() => window.dispatchEvent(new dom.Event('focus') as unknown as Event));
    expect(page.host.textContent).toContain('replacement@example.test');
    old.resolve(nativePage('obsolete'));
    await flush(() => {});
    expect(page.host.textContent).not.toContain('obsolete@example.test');
    request.mockResolvedValueOnce(new Response('', { status: 503 }));
    await flush(() => window.dispatchEvent(new dom.Event('focus') as unknown as Event));
    expect(page.host.textContent).not.toContain('replacement@example.test');
    expect(page.host.textContent).toContain('unavailable');
    expect(page.host.querySelector('input[name=password], button[type=submit]')).toBeNull();
  } finally {
    request.mockRestore();
  }
});

const orgApps = '/developers?organization_id=01a1a000-0000-7000-8000-000000000102';
const appsQuery = '?return_to=' + encodeURIComponent(orgApps);
const issuer = 'https://auth.test';

test('organization console passkey verification shows the organization and preserves the exact local target', async () => {
  const page = await setup(appsQuery);
  expect(page.host.textContent).toContain(m.auth_step_up_organization_apps());
  expect(page.host.textContent).toContain('01a1a000-0000-7000-8000-000000000102');
  await flush(() => button(page.host, 'Verify with a passkey')!.click());
  expect(page.signInWithPasskey.mock.calls[0]?.[0]).toMatchObject({ management: 'security' });
  page.ceremony.resolve({ ok: true });
  await flush(() => Promise.resolve());
  expect(page.assign).toHaveBeenCalledWith(issuer + orgApps);
});

test('password and second-factor completion bind the management profile to the organization console return', async () => {
  const profile = managementOperationProfile('security');
  const proof = nativeSignInProof(profile);
  const id = 'C'.repeat(43);
  const request = spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ status: 'second_factor_required', challenge_id: id }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ ...proof, amr: ['pwd', 'otp', 'mfa'] }));
  try {
    const first = await confirmStepUp('person@example.test', 'password', appsQuery, issuer);
    if (first.ok || !first.challenge) throw new Error('Expected a second factor');
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({
      email: 'person@example.test',
      password: 'password',
      ...profile,
    });
    expect(await completeStepUpFactor(first.challenge, 'totp', '123456', appsQuery, issuer, () => true)).toEqual({
      ok: true,
      target: issuer + orgApps,
    });
    expect(request.mock.calls.map(([path]) => path)).toEqual(['/signin', '/signin/authenticator']);
  } finally {
    request.mockRestore();
  }
});

test('extra or malformed organization selectors cannot request the management profile', async () => {
  const request = spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json(nativeSignInProof({ client_id: 'login', scope: [] })),
  );
  const ceremony = spyOn(passkeys, 'signInWithPasskey').mockResolvedValue({ ok: true });
  try {
    for (const query of [
      appsQuery + '&prompt=login',
      appsQuery + '&return_to=%2Fsecurity',
      appsQuery + '&client_id=external',
      '?return_to=%2Fdevelopers',
      '?return_to=' + encodeURIComponent(orgApps + '&scope=openid'),
      '?return_to=' + encodeURIComponent(orgApps.replace('01a1', '01A1')),
      '?return_to=' + encodeURIComponent(orgApps.replace('01a1a000', 'invalid')),
    ]) {
      const password = await confirmStepUp('person@example.test', 'password', query, issuer);
      expect(password.ok).toBe(true);
      expect(JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body))).toMatchObject({ client_id: 'login', scope: [] });
      await confirmStepUpWithPasskey(query, issuer);
      expect(ceremony.mock.calls.at(-1)?.[0]).not.toHaveProperty('management');
    }
  } finally {
    request.mockRestore();
    ceremony.mockRestore();
  }
});

test('reading preview explains privacy and resumes the original review only after the matching second factor', async () => {
  const page = await setup(readingQuery);
  expect(page.host.textContent).toContain(m.auth_step_up_reading_preview());
  expect(page.host.textContent).not.toContain('subject_id');
  await flush(() => {
    fill(page.host.querySelector('[name=email]')!, 'reader@example.test');
    fill(page.host.querySelector('[name=password]')!, 'private password');
    send(page.host);
  });
  expect(page.calls[0]?.body).toEqual({
    email: 'reader@example.test',
    password: 'private password',
    ...readingProfile,
  });
  const id = 'C'.repeat(43);
  await flush(() =>
    page.calls[0]!.resolve(Response.json({ status: 'second_factor_required', challenge_id: id }, { status: 202 })),
  );
  expect(page.assign).not.toHaveBeenCalled();
  expect(page.host.textContent).toContain(m.auth_step_up_reading_preview());
  await flush(() => fill(page.host.querySelector<HTMLInputElement>('[data-auth-factor-challenge] input')!, '123456'));
  await flush(() => send(page.host));
  expect(page.calls[1]).toMatchObject({
    path: '/signin/authenticator',
    body: { challenge_id: id, method: 'totp', code: '123456' },
  });
  const proof = {
    ...nativeSignInProof(readingProfile),
    auth_time: Math.floor(Date.now() / 1000),
    amr: ['pwd', 'otp', 'mfa'],
  };
  await flush(() => page.calls[1]!.resolve(Response.json(proof)));
  expect(page.assign).toHaveBeenCalledWith(issuer + readingReview);
  expect(page.calls).toHaveLength(2);
});

test('a deliberate reading passkey sends the preview profile and returns locally without sharing a book', async () => {
  const browser = await import('@simplewebauthn/browser');
  const prompt = spyOn(browser, 'startAuthentication').mockResolvedValue({ id: 'assertion' } as never);
  const request = spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json(nativeSignInOptions()))
    .mockResolvedValueOnce(
      Response.json({ ...nativeSignInProof(readingProfile, 'pop'), auth_time: Math.floor(Date.now() / 1000) }),
    );
  try {
    expect(await confirmStepUpWithPasskey(readingQuery, issuer)).toEqual({ ok: true, target: issuer + readingReview });
    expect(request.mock.calls.map(([url]) => url)).toEqual(['/signin/passkey/options', '/signin/passkey']);
    expect(JSON.parse(String(request.mock.calls[1]?.[1]?.body))).toEqual({
      response: { id: 'assertion' },
      ...readingProfile,
    });
  } finally {
    request.mockRestore();
    prompt.mockRestore();
  }
});

test('a malformed reading marker cannot submit a credential or become an OAuth authorization request', async () => {
  const { signInTarget } = await import('../src/sign-in');
  const request = spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 403 }));
  const ceremony = spyOn(passkeys, 'signInWithPasskey').mockResolvedValue({ ok: true });
  try {
    for (const query of [
      readingQuery + '&reading=1',
      readingQuery + '&return_to=%2Fsecurity',
      readingQuery + '&prompt=login',
      readingQuery.replace('reading_status', 'profile'),
      '?reading=1&return_to=%2Fsecurity',
    ]) {
      expect(signInTarget(query)).toBe('/security');
      expect((await confirmStepUp('reader@example.test', 'password', query, issuer)).ok).toBe(false);
      expect((await confirmStepUpWithPasskey(query, issuer)).ok).toBe(false);
    }
    expect(request).not.toHaveBeenCalled();
    expect(ceremony).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
    ceremony.mockRestore();
  }
});
