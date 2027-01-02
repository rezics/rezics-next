import { expect, test } from 'bun:test';
import { button, creationFixture, dom, flush, open } from './creation-page-fixture';
import { SecurityPage } from '../src/routes/security';
import { m } from '../src/paraglide/messages.js';
import { receiveOtherSessionsResponse, type OtherSessionsResult } from '../src/security-other-sessions';
import type { NativeSecurityPage } from '../src/security-inventory';
import { initial, otherSessionsInitial } from '../src/stories/account/security/fixtures';
import { populatedInventory } from '../src/stories/support/auth-story';

creationFixture();

async function mount(data = structuredClone(otherSessionsInitial)) {
  const calls: { accountId: string; sessionId: string }[] = [];
  const write = Promise.withResolvers<OtherSessionsResult>();
  const read = Promise.withResolvers<NativeSecurityPage>();
  let reads = 0;
  const view = await open(
    <SecurityPage
      initial={data}
      identitySource={async () => ({ kind: 'unavailable' })}
      inventorySource={populatedInventory}
      securitySource={{
        act: async () => ({ kind: 'failure' }),
        read: async () => ({ kind: 'unavailable' }),
        revokeOthers: (target) => {
          calls.push(target);
          return write.promise;
        },
        readOtherSessions: () => {
          reads++;
          return read.promise;
        },
      }}
    />,
    {},
  );
  return { ...view, calls, write, read, reads: () => reads };
}

const ready = (): NativeSecurityPage => ({ kind: 'ready', page: structuredClone(initial.page!) });
const action = () => m.auth_security_other_sessions_action();
const confirm = () => m.auth_security_other_sessions_confirm();
const click = (host: HTMLElement, name: string) => flush(() => button(host, name)!.click());

test('review keeps the current session, takes one confirmation and refreshes after the native acknowledgement', async () => {
  const ui = await mount();
  const origin = button(ui.host, action())!;
  origin.focus();
  await click(ui.host, action());
  const review = ui.host.querySelector('[role="dialog"]')!;
  expect(review.querySelector('h2')?.textContent).toBe(m.auth_security_other_sessions_review());
  expect(review.textContent).toContain(m.auth_security_other_sessions_consequence());
  expect(button(ui.host, m.auth_security_other_sessions_step_up_action())).toBeUndefined();
  expect(document.activeElement?.textContent).toBe(m.auth_inventory_cancel());
  expect(button(ui.host, m.auth_security_sign_out())!.disabled).toBe(true);
  await flush(() => review.dispatchEvent(new dom.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(document.activeElement).toBe(origin);
  expect(ui.calls).toHaveLength(0);

  await click(ui.host, action());
  const confirmation = button(ui.host, confirm())!;
  await flush(() => {
    confirmation.click();
    confirmation.click();
  });
  expect(ui.calls).toEqual([{ accountId: initial.accountId, sessionId: 'current' }]);
  expect(ui.reads()).toBe(0);
  const sessionList = ui.host.querySelector(`[aria-label="${m.auth_security_sessions_heading()}"]`)!;
  expect(sessionList.querySelectorAll('li')).toHaveLength(2);
  await flush(() => ui.write.resolve({ kind: 'accepted', revokedCount: 1 }));
  expect(ui.reads()).toBe(1);
  expect(ui.host.textContent).toContain(m.auth_security_other_sessions_complete({ count: 1 }));
  expect(sessionList.querySelectorAll('li')).toHaveLength(2);
  await flush(() => ui.read.resolve(ready()));
  expect(ui.host.textContent).toContain(m.auth_security_this_device());
  expect(sessionList.querySelectorAll('li')).toHaveLength(1);
  expect(button(ui.host, action())).toBeUndefined();
  expect(ui.calls).toHaveLength(1);
});

test('uncertainty gets one current read and never turns absence into command success', async () => {
  const ui = await mount();
  await click(ui.host, action());
  await click(ui.host, confirm());
  await flush(() => ui.write.resolve({ kind: 'unknown' }));
  expect(ui.host.textContent).toContain(m.auth_security_target_checking());
  expect(button(ui.host, action())!.disabled).toBe(true);
  expect(button(ui.host, confirm())).toBeUndefined();
  expect(ui.reads()).toBe(1);
  await flush(() => ui.read.resolve(ready()));
  expect(ui.host.textContent).toContain(m.auth_security_other_sessions_only_current());
  expect(ui.host.textContent).not.toContain(m.auth_security_other_sessions_complete({ count: 1 }));
  expect(ui.calls).toHaveLength(1);
});

test('a requested wait suppresses the automatic check without unlocking another command', async () => {
  const ui = await mount();
  await click(ui.host, action());
  await click(ui.host, confirm());
  await flush(() => ui.write.resolve({ kind: 'unknown', wait: true }));
  expect(ui.reads()).toBe(0);
  expect(button(ui.host, action())!.disabled).toBe(true);
  expect(ui.calls).toHaveLength(1);
});

test('the step-up review explains session replacement and signs in before any command can be sent', async () => {
  const stale = structuredClone(otherSessionsInitial);
  stale.page.actions.revoke_other_sessions = 'step-up-required';
  const ui = await mount(stale);
  await click(ui.host, action());
  const review = ui.host.querySelector('[role="dialog"]')!;
  expect(review.querySelector('h2')?.textContent).toBe(m.auth_step_up_heading());
  expect(review.textContent).toContain(m.auth_security_other_sessions_step_up_consequence());
  expect(review.textContent).not.toContain(m.auth_security_other_sessions_consequence());
  expect(button(ui.host, confirm())).toBeUndefined();
  await click(ui.host, m.auth_security_other_sessions_step_up_action());
  expect(window.location.pathname).toBe('/step-up');
  expect(window.location.search).toBe('?return_to=%2Fsecurity');
  expect(ui.calls).toHaveLength(0);
});

test('readback for a different session clears the old account view', async () => {
  const other = await mount();
  await click(other.host, action());
  await click(other.host, confirm());
  await flush(() => other.write.resolve({ kind: 'unknown' }));
  const result = ready();
  if (result.kind !== 'ready' || result.page.sessions.kind !== 'ready') throw new Error('fixture');
  result.page.viewer.session_id = 'replacement';
  result.page.sessions.rows[0]!.id = 'replacement';
  await flush(() => other.read.resolve(result));
  expect(other.host.querySelector('#security-sessions-heading')).toBeNull();
  expect(other.host.textContent).toContain(m.auth_security_action_unverified());
  expect(other.calls).toHaveLength(1);
});

test('only bounded exact issuer responses confirm the command or allow a known refusal', async () => {
  const read = (body: string, status = 200, headers?: HeadersInit) =>
    receiveOtherSessionsResponse(
      new Response(body, { status, ...(headers ? { headers } : {}) }),
      new AbortController().signal,
    );
  expect(await read('{"revoked_count":0}')).toEqual({ kind: 'accepted', revokedCount: 0 });
  expect(await read('{"revoked_count":63}')).toEqual({ kind: 'accepted', revokedCount: 63 });
  expect(await read('{"error":"step_up_required","effect_status":"not_applied"}', 401)).toEqual({ kind: 'step-up' });
  expect(await read('{"error":"authentication_denied","code":"stale_review"}', 409)).toEqual({ kind: 'denied' });
  expect(await read('{"revoked_count":64}')).toEqual({ kind: 'unknown' });
  expect(await read('{"revoked_count":1,"extra":true}')).toEqual({ kind: 'unknown' });
  expect(await read('{"revoked_count":1}', 503)).toEqual({ kind: 'unknown' });
  expect(await read('{"revoked_count":1}', 200, { 'Set-Cookie': 'session=expired; Max-Age=0' })).toEqual({
    kind: 'unknown',
  });
});
