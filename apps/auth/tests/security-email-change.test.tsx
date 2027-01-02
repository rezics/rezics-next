import { expect, test } from 'bun:test';
import { button, creationFixture, dom, fill, flush, open } from './creation-page-fixture';
import { SecurityPage } from '../src/routes/security';
import { m } from '../src/paraglide/messages.js';
import {
  receiveEmailChangeResponse,
  type EmailChangeRequest,
  type EmailChangeState,
  type EmailChangeTransport,
} from '../src/security-email-change';
import { initial } from '../src/stories/account/security/fixtures';
import { populatedInventory } from '../src/stories/support/auth-story';

creationFixture();

const operationId = '20261201-0000-4000-8000-000000000001';
const pending: Extract<EmailChangeState, { kind: 'pending' }> = {
  kind: 'pending',
  operation_id: operationId,
  current_email: 'old@example.test',
  new_email: 'new@example.test',
  current_confirmed: false,
  new_confirmed: false,
  expires_at: '2026-12-01T12:00:00.000Z',
};
const binding = { accountId: initial.page!.viewer.account_id, sessionId: initial.page!.viewer.session_id };
const click = (host: HTMLElement, label: string) => flush(() => button(host, label)!.click());

async function mount(reply: EmailChangeTransport) {
  const requests: EmailChangeRequest[] = [];
  const view = await open(
    <SecurityPage
      initial={structuredClone(initial)}
      identitySource={async () => ({ kind: 'unavailable' })}
      inventorySource={populatedInventory}
      securitySource={{
        act: async () => ({ kind: 'failure' }),
        read: async () => ({ kind: 'unavailable' }),
        emailChange: (request, signal) => {
          requests.push(request);
          return reply(request, signal);
        },
      }}
    />,
    {},
  );
  return { requests, ...view };
}

const formInput = (host: HTMLElement, id: string) =>
  host.querySelector<HTMLInputElement>('#security-email-change-' + id)!;
const submit = (input: HTMLInputElement, value: string) =>
  flush(() => {
    fill(input, value);
    input.form!.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true }));
  });

test('email change uses separate mail proofs and an exact reviewed apply before ending the old session', async () => {
  const currentProof = 'a'.repeat(43);
  const newProof = 'b'.repeat(43);
  const ui = await mount(async (request) => {
    switch (request.action) {
      case 'status':
        return { kind: 'idle' };
      case 'start':
        return pending;
      case 'prove':
        return { ...pending, current_confirmed: true, new_confirmed: request.purpose === 'new' };
      case 'apply':
        return { kind: 'applied', operation_id: operationId, notification: 'sent', sessionEnded: true };
    }
  });

  expect(ui.requests).toHaveLength(0);
  await click(ui.host, m.auth_security_email_change_begin());
  expect(ui.requests).toEqual([{ ...binding, action: 'status' }]);
  await submit(formInput(ui.host, 'address'), pending.new_email);
  expect(ui.requests[1]).toEqual({ ...binding, action: 'start', newEmail: pending.new_email });

  const current = formInput(ui.host, 'current-code');
  const next = formInput(ui.host, 'new-code');
  await submit(current, currentProof);
  expect(current.value).toBe('');
  expect(formInput(ui.host, 'current-code')).toBeNull();
  expect(button(ui.host, m.auth_security_email_change_confirm())).toBeUndefined();
  await submit(next, newProof);
  expect(next.value).toBe('');
  expect(ui.requests.slice(2)).toEqual([
    { ...binding, action: 'prove', operationId, purpose: 'current', proof: currentProof },
    { ...binding, action: 'prove', operationId, purpose: 'new', proof: newProof },
  ]);

  await click(ui.host, m.auth_security_email_change_review());
  const review = ui.host.querySelector('[role="dialog"]')!;
  expect(review.textContent).toContain(pending.current_email);
  expect(review.textContent).toContain(pending.new_email);
  expect(review.textContent).toContain(m.auth_security_email_change_consequence());
  expect(ui.requests).toHaveLength(4);
  const confirm = button(ui.host, m.auth_security_email_change_confirm())!;
  await flush(() => {
    confirm.click();
    confirm.click();
  });
  expect(ui.requests.slice(4)).toEqual([{ ...binding, action: 'apply', operationId }]);
  expect(ui.host.textContent).toContain(m.auth_security_email_change_applied());
  expect(ui.host.querySelector('#security-email-change-heading')).toBeNull();
});

test('an uncertain start checks the exact address and never resends an outstanding code automatically', async () => {
  let started = false;
  const ui = await mount(async (request) => {
    if (request.action === 'status') return started ? pending : { kind: 'idle' };
    if (!started) {
      started = true;
      return { kind: 'unknown' };
    }
    return pending;
  });
  await click(ui.host, m.auth_security_email_change_begin());
  await submit(formInput(ui.host, 'address'), pending.new_email);
  expect(ui.requests).toHaveLength(3);
  expect(button(ui.host, m.auth_security_email_change_send())).toBeUndefined();
  expect(ui.host.textContent).toContain(m.auth_security_email_change_unknown());
  expect(ui.requests[2]).toEqual({ ...binding, action: 'status', newEmail: pending.new_email });
  await click(ui.host, m.auth_security_email_change_resend());
  expect(ui.requests[3]).toEqual({ ...binding, action: 'start', operationId, newEmail: pending.new_email });
});

test('an interrupted proof cannot transfer a review to a different current operation', async () => {
  let proved = false;
  const ui = await mount(async (request) => {
    if (request.action === 'status')
      return proved
        ? {
            ...pending,
            operation_id: '20261201-0000-4000-8000-000000000002',
            new_email: 'replacement@example.test',
            current_confirmed: true,
            new_confirmed: true,
          }
        : pending;
    proved = true;
    throw new Error('Lost reply');
  });
  await click(ui.host, m.auth_security_email_change_begin());
  await submit(formInput(ui.host, 'current-code'), 'c'.repeat(43));
  expect(ui.requests.map(({ action }) => action)).toEqual(['status', 'prove', 'status']);
  expect(ui.requests[2]).toEqual({ ...binding, action: 'status', operationId });
  expect(ui.host.textContent).not.toContain('replacement@example.test');
  expect(ui.host.textContent).not.toContain(pending.new_email);
  expect(button(ui.host, m.auth_security_email_change_review())).toBeUndefined();
  expect(button(ui.host, m.auth_security_check_current())).toBeDefined();
});

test('an applied notice retry from a fresh session leaves that session signed in', async () => {
  const ui = await mount(async (request) => ({
    kind: 'applied',
    operation_id: operationId,
    notification: request.action === 'apply' ? 'sent' : 'pending',
  }));
  await click(ui.host, m.auth_security_email_change_begin());
  expect(ui.host.textContent).toContain(m.auth_security_email_change_notice_pending());
  await click(ui.host, m.auth_security_email_change_retry_notice());
  expect(ui.requests[1]).toEqual({ ...binding, action: 'apply', operationId });
  expect(ui.host.textContent).toContain(m.auth_security_email_change_notice_sent());
  expect(formInput(ui.host, 'address')).toBeTruthy();
});

test('unavailable feature discovery stays closed and contradictory native result stays unconfirmed', async () => {
  const ui = await mount(async () => ({ kind: 'unavailable' }));
  expect(ui.requests).toHaveLength(0);
  await click(ui.host, m.auth_security_email_change_begin());
  expect(ui.requests).toEqual([{ ...binding, action: 'status' }]);
  expect(ui.host.textContent).toContain(m.auth_security_readback_unavailable());
  expect(formInput(ui.host, 'address')).toBeNull();
  expect(button(ui.host, m.auth_security_email_change_send())).toBeUndefined();

  const command = { action: 'start', operationId, newEmail: pending.new_email } as const;
  const signal = new AbortController().signal;
  expect(await receiveEmailChangeResponse(command, Response.json(pending), signal)).toEqual(pending);
  expect(
    await receiveEmailChangeResponse(
      command,
      Response.json({}, { status: 503, headers: { 'Retry-After': '8' } }),
      signal,
    ),
  ).toEqual({ kind: 'deferred' });
  expect(
    await receiveEmailChangeResponse(
      { action: 'status', newEmail: 'elsewhere@example.test' },
      Response.json(pending),
      signal,
    ),
  ).toEqual({ kind: 'unavailable' });
  expect(
    await receiveEmailChangeResponse(
      command,
      Response.json({ ...pending, operation_id: '20261201-0000-4000-8000-000000000002' }),
      signal,
    ),
  ).toEqual({ kind: 'unknown' });
  expect(
    await receiveEmailChangeResponse(
      command,
      Response.json({ error: 'step_up_required', effect_status: 'not_applied' }, { status: 401 }),
      signal,
    ),
  ).toEqual({ kind: 'step-up' });
});
