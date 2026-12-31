import { expect, test } from 'bun:test';
import { button, creationFixture, fill, flush, mountPage } from './creation-page-fixture';
import { DeviceVerificationPage } from '../src/device-verification-view';
import { deviceLoginHref, deviceSwitchAccountHref } from '../src/device-verification';
import { m } from '../src/paraglide/messages.js';
import { signInTarget } from '../src/sign-in';
import { parseSignInPage } from '../src/signin-page';

creationFixture();

const userCode = 'BCDFG-HJKLM';
const review = {
  review: 'issuer-review-handle',
  clientId: 'rezics-library',
  clientName: 'REZICS Library',
  accountLabel: 'first@example.test',
  deviceName: 'Living room',
  scopes: ['library_resource:read', 'library_resource:write', 'account:read', 'subject:read'],
};
const paths = { viewer: '/signin/page', inspect: '/device/verify/inspect', decide: '/device/verify/decide' };

function viewer(signedIn: boolean, href = '/device') {
  return {
    methods: { password: true, passkey: true },
    viewer: signedIn ? { kind: 'signed-in', account_id: 'first', email: review.accountLabel } : { kind: 'signed-out' },
    continuation: { href, requires_sign_in: false },
  };
}

function serve({
  signedIn = true,
  inspection,
  decision,
}: {
  signedIn?: boolean;
  inspection?: () => Response;
  decision?: () => Response | Promise<Response>;
} = {}) {
  const calls: { path: string; body: unknown }[] = [];
  globalThis.fetch = (async (path, options) => {
    const pathname = String(path);
    calls.push({ path: pathname, body: JSON.parse(String(options?.body)) });
    expect(options?.method).toBe('POST');
    expect(options?.credentials).toBe('same-origin');
    switch (pathname) {
      case paths.viewer:
        return Response.json(viewer(signedIn));
      case paths.inspect:
        return inspection?.() ?? Response.json(review);
      case paths.decide:
        return (await decision?.()) ?? Response.json({ status: 'approved' });
      default:
        return new Response(null, { status: 404 });
    }
  }) as typeof fetch;
  return calls;
}

async function inspect(host: HTMLElement) {
  const input = host.querySelector<HTMLInputElement>('#device-user-code')!;
  const form = input.form!;
  await flush(() => fill(input, userCode));
  await flush(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  return input;
}

test('sign-in pause uses the fixed issuer return and never puts a code in the URL', async () => {
  serve({ signedIn: false });
  const { host } = await mountPage(<DeviceVerificationPage />);
  expect(host.querySelector('input')).toBeNull();
  expect(host.querySelector(`a[href="${deviceLoginHref}"]`)).not.toBeNull();
  const origin = 'https://auth.test';
  expect(signInTarget(new URL(deviceLoginHref, origin).search, origin)).toBe(`${origin}/device`);
  expect(signInTarget(new URL(deviceSwitchAccountHref, origin).search, origin)).toBe(`${origin}/device`);
  expect(signInTarget('?return_to=%2Fdevice%3Fuser_code%3Dprivate', origin)).toBe(`${origin}/security`);
  expect(parseSignInPage(viewer(true), origin)?.continuation.href).toBe('/device');
});

test('a signed-in person can switch accounts before entry and when device access is refused', async () => {
  const calls = serve({ inspection: () => Response.json({ error: 'access_denied' }, { status: 403 }) });
  const { host } = await mountPage(<DeviceVerificationPage />);
  const switchAccount = () => host.querySelector<HTMLAnchorElement>(`a[href="${deviceSwitchAccountHref}"]`);
  expect(switchAccount()?.textContent).toBe(m.auth_login_switch_account());

  const input = await inspect(host);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.auth_device_forbidden());
  expect(switchAccount()?.textContent).toBe(m.auth_login_switch_account());
  expect(switchAccount()?.href).not.toContain(userCode);
  expect(input.value).toBe('');
  expect(host.querySelector('input')).toBeNull();
  expect(calls.map(({ path }) => path)).toEqual([paths.viewer, paths.inspect]);
});

test('approval sends only the issuer review after the person sees the account, application and scope', async () => {
  const calls = serve();
  const { host } = await mountPage(<DeviceVerificationPage />);
  const input = await inspect(host);
  expect(calls).toEqual([
    { path: paths.viewer, body: { query: '?return_to=%2Fdevice' } },
    { path: paths.inspect, body: { user_code: userCode } },
  ]);
  expect(input.value).toBe('');
  expect(host.textContent).toContain(review.accountLabel);
  expect(host.textContent).toContain(review.clientName);
  expect(host.textContent).toContain(review.deviceName);
  expect(host.textContent).toContain(m.auth_device_renewable());
  for (const scope of review.scopes) expect(host.textContent).toContain(scope);
  expect(host.textContent).toContain(m.auth_device_library_resource_read());
  expect(host.textContent).toContain(m.auth_device_library_resource_write());
  expect(host.textContent).toContain(m.auth_permission_description_account_read());
  expect(host.querySelector(`a[href="${deviceSwitchAccountHref}"]`)).not.toBeNull();

  await flush(() => button(host, m.auth_consent_approve())!.click());
  expect(calls.at(-1)).toEqual({ path: paths.decide, body: { review: review.review, decision: 'approve' } });
  expect(host.textContent).toContain(m.auth_device_approved());
  expect(host.textContent).not.toContain(review.accountLabel);
});

test('decline is explicit and returning after a stale account review requires a new code entry', async () => {
  let stale = true;
  const calls = serve({
    decision: () =>
      stale ? Response.json({ error: 'invalid_grant' }, { status: 409 }) : Response.json({ status: 'denied' }),
  });
  const { host } = await mountPage(<DeviceVerificationPage />);
  await inspect(host);
  await flush(() => button(host, m.auth_consent_decline())!.click());
  expect(calls.at(-1)).toEqual({ path: paths.decide, body: { review: review.review, decision: 'deny' } });
  expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.auth_device_review_stale());
  expect(host.textContent).not.toContain(review.accountLabel);
  expect(calls).toHaveLength(3);
  stale = false;
  await inspect(host);
  await flush(() => button(host, m.auth_consent_decline())!.click());
  expect(host.textContent).toContain(m.auth_device_denied());
});

test('a late acknowledgement after pagehide preserves only an unresolved outcome', async () => {
  const decisionReply = Promise.withResolvers<Response>();
  const calls = serve({ decision: () => decisionReply.promise });
  const { host } = await mountPage(<DeviceVerificationPage />);
  await inspect(host);
  await flush(() => button(host, m.auth_consent_approve())!.click());
  expect(calls).toHaveLength(3);
  expect(button(host, m.auth_consent_approve())?.disabled).toBe(true);

  await flush(() => window.dispatchEvent(new Event('pagehide')));
  expect(host.textContent).not.toContain(review.accountLabel);
  const restore = Object.assign(new Event('pageshow'), { persisted: true });
  await flush(() => {
    window.dispatchEvent(restore);
    decisionReply.resolve(Response.json({ status: 'approved' }));
  });
  expect(host.textContent).toContain(m.auth_device_unknown());
  expect(host.textContent).not.toContain(m.auth_device_approved());
  expect(button(host, m.auth_consent_approve())).toBeUndefined();
  expect(calls).toHaveLength(3);
});

test('the unnamed CLI approval shows only its short read session', async () => {
  serve({
    inspection: () =>
      Response.json({ ...review, deviceName: null, scopes: ['library_entry:list', 'progress_session:list'] }),
  });
  const { host } = await mountPage(<DeviceVerificationPage />);
  await inspect(host);
  expect(host.textContent).toContain(m.auth_device_once());
  expect(host.textContent).not.toContain(m.auth_device_renewable());
  expect(host.textContent).not.toContain(review.deviceName);
});

const agentReview = {
  ...review,
  clientId: 'rezics-personal-agent',
  clientName: 'REZICS Personal Agent',
  deviceName: 'Reading desk',
  scopes: ['agent_memos:create', 'agent_memos:read'],
  lifetimes: ['once', 'session', 'day', 'extended'],
};

test('a stale agent review does not carry a long-lived choice into the next request', async () => {
  let stale = true;
  const calls = serve({
    inspection: () => Response.json(agentReview),
    decision: () => (stale ? Response.json({}, { status: 409 }) : Response.json({ status: 'approved' })),
  });
  const { host } = await mountPage(<DeviceVerificationPage />);
  await inspect(host);
  expect(host.textContent).toContain(m.auth_agent_memos_create());
  expect(host.textContent).not.toContain(m.auth_device_renewable());
  const long = [...host.querySelectorAll('label')].find(
    (label) => label.textContent === m.auth_agent_lifetime_extended(),
  );
  await flush(() => long!.querySelector<HTMLElement>('[role="radio"]')!.click());
  expect(host.textContent).toContain(m.auth_agent_extended_hint());
  await flush(() => button(host, m.auth_consent_approve())!.click());
  expect(calls.at(-1)?.body).toEqual({ review: agentReview.review, decision: 'approve', lifetime: 'extended' });
  stale = false;
  await inspect(host);
  expect(host.textContent).toContain(m.auth_agent_once_hint());
  await flush(() => button(host, m.auth_consent_approve())!.click());
  expect(calls.at(-1)?.body).toEqual({ review: agentReview.review, decision: 'approve', lifetime: 'once' });
  expect(host.querySelector('a[href="/security#devices"]')).not.toBeNull();
});

test('reject an agent review with no host, a Library scope or an unrecognized lifetime', async () => {
  let invalid: unknown;
  serve({ inspection: () => Response.json(invalid) });
  const { host } = await mountPage(<DeviceVerificationPage />);
  for (const change of [
    { deviceName: null },
    { scopes: ['library_entry:list'] },
    { lifetimes: undefined },
    { lifetimes: ['once', 'session', 'day', 'forever'] },
  ]) {
    invalid = { ...agentReview, ...change };
    await inspect(host);
    expect(button(host, m.auth_consent_approve())).toBeUndefined();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.auth_device_unavailable());
  }
});
