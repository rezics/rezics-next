import { button, click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { expect, test } from 'bun:test';
import { sharingMessages } from '../src/sharing-messages';
import type { SharingGrant, SharingRequest, SharingTransport } from '../src/sharing-request';
import { Sharing } from '../src/sharing-view';

mountedSuite();

const t = sharingMessages('en');
const account_id = 'reader';
const grant: SharingGrant = {
  client_id: 'app-322d80a7-e56a-4090-a028-f9376eb1983f',
  name: 'Book club',
  claims: ['profile', 'email'],
  expires_at: '2026-12-19T15:01:20.000Z',
  revision: '9834ba3f-e652-49af-9c52-34f7b3d61f21',
};
const { client_id, revision } = grant;
const viewer = 's'.repeat(43);
const page = { viewer, account_id, grants: [grant], next: null };
const updated = { ...grant, claims: ['profile'], revision: 'e11e8935-f40e-4057-846d-923b7dc7832f' };

test('stopping one-book access keeps both identity fields and each subsequent change spends the refreshed approval', async () => {
  const original = globalThis.fetch;
  const requests: { path: string; body: unknown }[] = [];
  const initial = {
    ...grant,
    claims: ['profile', 'email', 'reading_status'],
    revision: '37b9c13c-4660-4d16-81c3-aabe7fb624ea',
  };
  const results = [
    { ...page, grants: [initial] },
    { account_id, client_id, revision: initial.revision, claims: grant.claims },
    page,
    { account_id, client_id, revision, claims: updated.claims },
    { ...page, grants: [updated] },
    { account_id, client_id, revision: updated.revision, claims: [] },
    { ...page, grants: [] },
  ];
  globalThis.fetch = (async (path, init) => {
    requests.push({ path: String(path), body: JSON.parse(String(init?.body)) });
    return Response.json(results.shift());
  }) as typeof fetch;
  try {
    await render(<Sharing />);
    expect(host.querySelector('a[href="/security#connections"]')?.textContent).toBe(t.disconnect);
    await click(t.stopProfile);
    await click(m.auth_inventory_cancel());
    expect(text()).toContain(t.reading_status);
    await click(t.stopReading);
    const expiry = host.querySelector('time');
    const offset = new Intl.DateTimeFormat('en', { timeZoneName: 'shortOffset' })
      .formatToParts(new Date(initial.expires_at))
      .find((part) => part.type === 'timeZoneName')!.value;
    expect(expiry?.getAttribute('datetime')).toBe(initial.expires_at);
    expect(expiry?.textContent).toContain(offset);
    expect(requests).toHaveLength(1);
    await click(t.confirm);
    expect(text()).not.toContain(t.reading_status);
    expect(text()).toContain(t.email);
    await click(t.stopEmail);
    const confirm = button(t.confirm);
    await tick(() => {
      confirm.click();
      confirm.click();
    });
    expect(text()).toContain(t.updated);
    expect(text()).toContain(t.profile);
    expect(text()).not.toContain(t.email);
    await click(t.stopAll);
    await click(t.confirm);
    expect(text()).toContain(t.empty);
    const path = '/connect/sharing';
    const read = { path, body: { action: 'list', viewer } };
    expect(requests).toEqual([
      { path, body: { action: 'list' } },
      {
        path,
        body: { action: 'revoke', account_id, client_id, revision: initial.revision, retain: ['profile', 'email'] },
      },
      read,
      { path, body: { action: 'revoke', account_id, client_id, revision, retain: ['profile'] } },
      read,
      { path, body: { action: 'revoke', account_id, client_id, revision: updated.revision, retain: [] } },
      read,
    ]);
  } finally {
    globalThis.fetch = original;
  }
});

test('expired approvals and mismatched acknowledgements require a new read without replaying the stop', async () => {
  const receipt = { account_id, client_id, revision, claims: ['email'] };
  for (const body of [
    null,
    { ...receipt, account_id: 'other' },
    { ...receipt, client_id: 'app-b927cca5-d169-4d8d-b421-e797e6d44c1c' },
    { ...receipt, revision: updated.revision },
    { ...receipt, claims: ['profile'] },
  ]) {
    const actions: string[] = [];
    const transport: SharingTransport = async (request) => {
      actions.push(request.action);
      if (request.action === 'list') return { ok: true, body: page };
      return body ? { ok: true, body } : { ok: false, status: 409, body: null, retryAfter: null };
    };
    await render(<Sharing transport={transport} />);
    await click(t.stopProfile);
    await click(t.confirm);
    expect(text()).not.toContain(t.updated);
    expect(text()).toContain(grant.name);
    expect(text()).not.toContain(t.confirm);
    expect(text()).toContain(t.earlier);
    expect(actions).toEqual(['list', 'revoke', 'list']);
  }
});

test('same-name grants remain distinct and paging refuses another account or invalid disclosures', async () => {
  const grants = Array.from({ length: 20 }, (_, index) => ({
    ...grant,
    client_id: client_id.slice(0, -2) + String(index).padStart(2, '0'),
  }));
  const next = grants[19]!.client_id;
  const pages = [
    { viewer, account_id, grants, next },
    { ...page, account_id: 'other', grants: [{ ...grant, name: 'Private app' }] },
    { ...page, grants: [{ ...grant, claims: ['future'] }] },
    { ...page, grants: [{ ...grant, claims: ['reading_status'], subject_id: '6abc226c-994e-4ff0-896c-3f5dc895ecd2' }] },
  ];
  const requests: SharingRequest[] = [];
  const transport: SharingTransport = async (request) => {
    requests.push(request);
    return { ok: true, body: pages.shift() };
  };
  await render(<Sharing transport={transport} />);
  const choices = [...host.querySelectorAll('button')].filter((control) => control.textContent === t.stopAll);
  const labels = choices.map((control) => control.getAttribute('aria-label'));
  expect(new Set(labels).size).toBe(grants.length);
  const selected = choices.at(-1)!;
  const reference = selected.closest('[role="listitem"]')!.querySelector('code')!.textContent!;
  expect(labels.at(-1)).toContain(reference);
  await tick(() => selected.click());
  expect(button(t.confirm).getAttribute('aria-label')).toContain(reference);
  await click(m.auth_inventory_cancel());
  expect(document.activeElement).toBe(selected);
  await click(m.auth_inventory_next());
  expect(text()).toContain(t.stale);
  expect(text()).not.toContain('Private app');
  expect(text()).not.toContain(grant.name);
  for (let i = 0; i < 2; i++) {
    await click(m.auth_inventory_reload());
    expect(text()).toContain(t.unavailable);
    expect(text()).not.toContain(t.empty);
  }
  expect(requests).toEqual([
    { action: 'list' },
    { action: 'list', after: next, viewer },
    { action: 'list' },
    { action: 'list' },
  ]);
});

test('an acknowledged change survives a failed refresh without showing the previous account or replaying', async () => {
  const actions: string[] = [];
  const transport: SharingTransport = async (request) => {
    actions.push(request.action);
    if (request.action === 'revoke') return { ok: true, body: { account_id, client_id, revision, claims: [] } };
    if (actions.length === 3) return { ok: false, status: 503, body: null, retryAfter: null };
    return { ok: true, body: actions.length === 1 ? page : { ...page, grants: [] } };
  };
  await render(<Sharing transport={transport} />);
  await click(t.stopAll);
  await click(t.confirm);
  expect(text()).toContain(t.updated);
  expect(text()).toContain(t.unavailable);
  expect(text()).not.toContain(grant.name);
  expect(text()).not.toContain(client_id);
  await click(m.auth_inventory_reload());
  expect(text()).toContain(t.empty);
  expect(actions).toEqual(['list', 'revoke', 'list', 'list']);
});

test('a persisted return during a stop cannot reveal a new session or confirm the original change', async () => {
  const actions: string[] = [];
  const pending = Promise.withResolvers<Awaited<ReturnType<SharingTransport>>>();
  const transport: SharingTransport = async (request) => {
    actions.push(request.action);
    if (request.action === 'revoke') return pending.promise;
    return {
      ok: true,
      body: actions.length === 1 ? page : { account_id, viewer: 'b'.repeat(43), grants: [], next: null },
    };
  };
  await render(<Sharing transport={transport} />);
  await click(t.stopAll);
  await click(t.confirm);
  await tick(() => window.dispatchEvent(new Event('pagehide')));
  const restore = new Event('pageshow');
  Object.defineProperty(restore, 'persisted', { value: true });
  await tick(() => window.dispatchEvent(restore));
  await tick(() => pending.resolve({ ok: true, body: { account_id, client_id, revision, claims: [] } }));
  expect(text()).toContain(t.earlier);
  expect(text()).toContain(t.stale);
  expect(text()).not.toContain(t.empty);
  expect(text()).not.toContain(grant.name);
  expect(text()).not.toContain(client_id);
  expect(text()).not.toContain(t.updated);
  await click(m.auth_security_target_return_dismiss());
  expect(text()).not.toContain(t.earlier);
  expect(actions).toEqual(['list', 'revoke', 'list']);
});
