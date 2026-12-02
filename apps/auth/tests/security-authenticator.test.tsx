import { expect, test } from 'bun:test';
import { button, creationFixture, flush, mountPage } from './creation-page-fixture';
import { m } from '../src/paraglide/messages.js';
import { readAuthenticatorStatus } from '../src/security-authenticator';
import { SecurityAuthenticatorView } from '../src/security-authenticator-view';

creationFixture();

const target = { accountId: 'account-id', sessionId: 'session-id' };
const stepUpAdvice = { account_id: target.accountId, session_id: target.sessionId, step_up_required: true };

test('a signed-in user with step-up-only authenticator advice can reauthenticate without seeing factor state', async () => {
  const requests: string[] = [];
  let stepUps = 0;
  globalThis.fetch = (async (path, init) => {
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({});
    requests.push(String(path));
    return Response.json(stepUpAdvice);
  }) as typeof fetch;

  const { host } = await mountPage(
    <SecurityAuthenticatorView
      target={target}
      disabled={false}
      begin={() => {
        throw new Error('Step-up advice cannot open an authenticator command');
      }}
      stepUp={() => {
        stepUps++;
      }}
      sessionEnded={() => {}}
    />,
  );

  const stepUp = button(host, m.auth_step_up_heading());
  expect(stepUp).toBeDefined();
  expect(host.textContent).not.toContain(m.auth_factor_enabled());
  expect(host.textContent).not.toContain(m.auth_factor_disabled());
  expect(button(host, m.auth_factor_enable())).toBeUndefined();
  expect(button(host, m.auth_factor_rotate_codes())).toBeUndefined();
  await flush(() => stepUp!.click());
  expect(stepUps).toBe(1);
  expect(requests).toEqual(['/authenticator/status']);
});

test('step-up-only authenticator advice requires the exact reviewed account and session', async () => {
  for (const reply of [
    { ...stepUpAdvice, account_id: 'another-account' },
    { ...stepUpAdvice, session_id: 'another-session' },
    { ...stepUpAdvice, factor_id: 'unexpected-factor' },
    { ...stepUpAdvice, step_up_required: false },
  ]) {
    globalThis.fetch = (async () => Response.json(reply)) as typeof fetch;
    expect(await readAuthenticatorStatus(target, new AbortController().signal)).toBeNull();
  }
});
