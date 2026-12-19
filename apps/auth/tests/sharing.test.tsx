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
const page = { account_id, grants: [grant], next: null };
const updated = { ...grant, claims: ['profile'], revision: 'e11e8935-f40e-4057-846d-923b7dc7832f' };

test('stopping email keeps profile and stopping all spends the refreshed approval without disconnecting sign-in', async () => {
  const original = globalThis.fetch;
  const requests: { path: string; body: unknown }[] = [];
  const results = [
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
    await click(t.stopEmail);
    expect(requests).toHaveLength(1);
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
    const read = { path, body: { action: 'list' } };
    expect(requests).toEqual([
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
    expect(text()).toContain(body ? t.unconfirmed : t.stale);
    expect(text()).not.toContain(grant.name);
    expect(actions).toEqual(['list', 'revoke']);
    await click(m.auth_inventory_reload());
    expect(text()).toContain(grant.name);
    expect(text()).not.toContain(t.confirm);
    expect(actions).toEqual(['list', 'revoke', 'list']);
  }
});

test('paging cannot adopt grants from another account or treat an unknown permission as no access', async () => {
  const grants = Array.from({ length: 20 }, (_, index) => ({
    ...grant,
    client_id: client_id.slice(0, -2) + String(index).padStart(2, '0'),
  }));
  const next = grants[19]!.client_id;
  const pages = [
    { account_id, grants, next },
    { ...page, account_id: 'other', grants: [{ ...grant, name: 'Private app' }] },
    { ...page, grants: [{ ...grant, claims: ['future'] }] },
  ];
  const requests: SharingRequest[] = [];
  const transport: SharingTransport = async (request) => {
    requests.push(request);
    return { ok: true, body: pages.shift() };
  };
  await render(<Sharing transport={transport} />);
  await click(m.auth_inventory_next());
  expect(text()).toContain(t.stale);
  expect(text()).not.toContain('Private app');
  expect(text()).not.toContain(grant.name);
  await click(m.auth_inventory_reload());
  expect(text()).toContain(t.unavailable);
  expect(text()).not.toContain(t.empty);
  expect(requests).toEqual([{ action: 'list' }, { action: 'list', after: next }, { action: 'list' }]);
});
