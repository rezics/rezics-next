import { pageButton } from './support/visited-page';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import type { InstalledRealmBanPage } from '../src/community/realm-bans';
import { admitRealmBanCurrent, observeRealmBanCurrent } from '../src/community/realm-ban-current';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/realms/by-address/one' });
const restoreDomGlobals = installLayoutGlobals(window, {
  location: window.location,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLFormElement: window.HTMLFormElement,
  matchMedia: window.matchMedia.bind(window),
});
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const realmId = id(100),
  selectedId = id(999),
  moderatorId = id(200);
type Ban = InstalledRealmBanPage['items'][number];
const identity = (accountId: string, handle: string): Ban['account'] => ({
  state: 'available',
  accountId,
  displayName: handle,
  handle,
  label: `Disclosed ${handle}`,
  destination: `/@${handle}`,
});
const episode = (accountId: string, n = 0): Ban => ({
  accountId,
  actor: n % 3 === 2 ? null : moderatorId,
  reason: `Actual reason ${n}`,
  at: '2026-11-02T14:05:00Z',
  expiresAt: null,
  account:
    n % 3 === 1 ? { state: 'concealed', accountId, label: 'Account', destination: null } : identity(accountId, 'river'),
  moderator:
    n % 3 === 2
      ? null
      : n % 3 === 1
        ? { state: 'concealed', accountId: moderatorId, label: 'Account', destination: null }
        : identity(moderatorId, 'moderator'),
  unban: {
    state: 'permitted',
    realmId,
    accountId,
    episode: id(1900 + n),
    observedAt: '2026-11-02T14:05:00Z',
    membershipRestored: false,
  },
  removal: { state: 'unavailable' },
});
let rows: Ban[] = [],
  current: Ban | null = null,
  selectionStatus = 200,
  ambiguous = true;
let delayed: Promise<Response> | undefined;
const requests: Request[] = [];
const boundaries: { headers?: Record<string, string> }[] = [];
const native = createKernelClient('https://kernel.test', {
  fetch: async (url, init) => {
    const request = new Request(url, init);
    requests.push(request);
    expect(request.headers.get('authorization')).toBe('Bearer original-reader');
    const path = new URL(request.url);
    if (request.method === 'GET' && path.pathname.endsWith('/bans')) {
      expect(path.searchParams.get('limit')).toBe('20');
      const selected = path.searchParams.get('selectedAccountId');
      if (selected && delayed) {
        const response = delayed;
        delayed = undefined;
        return response;
      }
      if (selected && selectionStatus !== 200) return Response.json({}, { status: selectionStatus });
      return Response.json({
        items: rows,
        next: rows.length ? 'opaque-next' : null,
        context: { state: 'available', realmTitle: 'Native Realm' },
        viewer: {
          accountId: moderatorId,
          clientId: 'web',
          requestedBy: null,
          authnEpoch: 1,
          unban: {
            state: 'permitted',
            operationId: 'realm.unban',
            action: 'realm:ban',
            resource: { route: 1, id: realmId },
            reauthorizes: true,
          },
        },
        selected: selected
          ? current
            ? { state: 'current', ban: current }
            : { state: 'absent', accountId: selected, account: identity(selected, 'river') }
          : { state: 'not-requested' },
      } satisfies InstalledRealmBanPage);
    }
    if (request.method === 'GET' && path.pathname === '/v1/accounts') {
      expect(path.searchParams.get('handle')).toBe('river');
      return Response.json({
        accounts: [
          {
            id: selectedId,
            kind: 'actor',
            state: 'active',
            handle: 'river',
            displayName: 'Disclosed river',
            automated: false,
            operatorId: null,
          },
        ],
      });
    }
    expect(path.pathname).toBe(`/v1/realms/${realmId}/bans/${selectedId}`);
    if (request.method === 'DELETE') {
      if (path.searchParams.get('expectedEpisode') !== current?.unban.episode)
        return Response.json({ code: 'conflict' }, { status: 409 });
      if (ambiguous) {
        ambiguous = false;
        return Response.json({}, { status: 503 });
      }
      current = null;
      return new Response(null, { status: 204 });
    }
    expect(request.method).toBe('PUT');
    const body = await request.clone().json();
    current = {
      ...episode(selectedId),
      reason: body.reason,
      at: '2026-11-04T15:00:00Z',
      expiresAt: body.expiresAt ?? null,
      unban: { ...episode(selectedId, 2).unban, observedAt: '2026-11-04T15:00:00Z' },
    };
    return Response.json({
      ban: {
        accountId: selectedId,
        reason: current.reason,
        actor: moderatorId,
        at: current.at,
        expiresAt: current.expiresAt,
        realmId,
        workflowId: id(777),
      },
    });
  },
});
// Keep original validators/handlers; replace only the server transport and native HTTP responses.
mock.module('@tanstack/react-start', () => ({
  ...start,
  createServerFn: () => {
    const original = start.createServerFn();
    const chain = {
      validator(next: (input: unknown) => unknown) {
        original.validator(next);
        return chain;
      },
      handler<T extends (...args: never[]) => unknown>(handler: T): T {
        const invoke = original.handler(handler);
        return ((input: unknown) => {
          boundaries.push(input as (typeof boundaries)[number]);
          return invoke(input as never);
        }) as unknown as T;
      },
    };
    return chain;
  },
}));
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest: () => new Request('https://site.test/action', { headers: { authorization: 'Bearer original-reader' } }),
}));
mock.module('cloudflare:workers', () => ({ env: {} }));
const originalKernel = { ...(await import('../src/kernel/client')) };
mock.module('../src/kernel/client', () => ({ ...originalKernel, kernelClient: () => native }));
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { sessionQuery } = await import('../src/session/query');
const { RealmBansPanel } = await import('../src/community/realm-bans-panel');
const { m } = await import('../src/paraglide/messages.js');
const host = document.createElement('main');
document.body.append(host);
let root: ReturnType<typeof createRoot> | undefined, cache: InstanceType<typeof QueryClient>;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function close() {
  if (root)
    await act(async () => {
      root!.unmount();
      await tick();
    });
  root = undefined;
  cache?.clear();
}
async function mount() {
  await close();
  requests.length = 0;
  boundaries.length = 0;
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: moderatorId, csrfToken: 'original-csrf' });
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={cache}>
        <RealmBansPanel realmId={realmId} />
      </QueryClientProvider>,
    );
    await tick();
  });
}
function button(label: string) {
  const node = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (node) => node.textContent?.trim() === label,
  );
  expect(node).toBeDefined();
  return node!;
}
async function click(label: string) {
  await act(async () => {
    button(label).click();
    await tick();
  });
}
async function edit(node: HTMLInputElement | HTMLTextAreaElement, value: string) {
  node.closest('details')!.open = true;
  await act(async () => {
    const prototype =
      node.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(node, value);
    node.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}
async function select() {
  await edit(host.querySelector<HTMLInputElement>('input[name="inspect-account"]')!, selectedId);
  await click(m.realm_bans_inspect_action());
}
afterAll(async () => {
  await close();
  host.remove();
  restoreDomGlobals();
  window.close();
});

test('1/10/20 installed composition retains every row, exact retry/frontier and independent unban/reban receipts without row lookups', async () => {
  let lastBytes = 0;
  for (const count of [1, 10, 20]) {
    rows = Array.from({ length: count }, (_, n) => episode(id(n + 1), n));
    current = { ...episode(selectedId), account: identity(selectedId, 'river-east') };
    selectionStatus = 503;
    ambiguous = true;
    const bytes = new TextEncoder().encode(JSON.stringify(rows)).byteLength;
    expect(bytes).toBeGreaterThan(lastBytes);
    expect(bytes).toBeLessThan(count * 1500);
    lastBytes = bytes;
    await mount();
    expect(requests.length).toBe(1);
    expect(host.querySelectorAll('li').length).toBe(count);
    expect(host.querySelector('h2 + p')?.textContent).toBe('Native Realm');
    expect(host.textContent).not.toContain('Native Space');
    expect(host.textContent).toContain('Disclosed river');
    expect(host.textContent).toContain('Disclosed moderator');
    expect(host.querySelector('a[href$="/@river"]')).not.toBeNull();
    expect(host.textContent).toContain('Actual reason 0');
    expect(host.textContent).toContain('2026-11-02 14:05:00 UTC');
    expect(host.textContent).toContain(m.realm_bans_native_advice());
    if (count > 1) {
      const concealed = host.querySelectorAll('li')[1]!;
      expect(concealed.textContent).toContain(id(2));
      expect(concealed.querySelector('a')).toBeNull();
      expect(host.querySelectorAll('li')[2]!.textContent).toContain(m.realm_bans_moderator_erased());
    }
    await act(async () => {
      pageButton(host, 'next')!.click();
      await tick();
    });
    await select();
    expect(host.textContent).toContain(m.realm_bans_inspect_unavailable());
    selectionStatus = 403;
    await click(m.realm_bans_inspect_retry());
    expect(host.textContent).toContain(m.realm_bans_forbidden());
    expect(host.textContent).not.toContain(m.realm_bans_inspect_absent());
    selectionStatus = 200;
    await click(m.realm_bans_inspect_retry());
    expect(requests.length).toBe(5);
    for (const request of requests.slice(2))
      expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
        limit: '20',
        cursor: 'opaque-next',
        selectedAccountId: selectedId,
      });
    expect(host.querySelectorAll('li').length).toBe(count);
    await click(m.realm_bans_unban());
    await act(async () => {
      const confirm = button(m.realm_bans_confirm());
      confirm.focus();
      confirm.click();
      confirm.click();
      await tick();
    });
    expect(requests.filter((r) => r.method === 'DELETE').length).toBe(1);
    const originalKey = requests.find((request) => request.method === 'DELETE')!.headers.get('idempotency-key');
    await act(async () => {
      await Bun.sleep(20);
    });
    expect(host.textContent).toContain(m.my_realms_standing_label());
    expect(host.textContent).toContain(m.realm_bans_write_unavailable());
    expect(new URL(requests.at(-1)!.url).searchParams.get('selectedAccountId')).toBe(selectedId);
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(1);
    await click(m.realm_bans_retry());
    const deletes = requests.filter((r) => r.method === 'DELETE');
    expect(deletes.length).toBe(2);
    expect(deletes[1]!.headers.get('idempotency-key')).toBe(originalKey);
    expect(host.querySelectorAll('[data-slot="realm-ban-outcome"]').length).toBe(1);
    const lifted = host.querySelector('[data-slot="realm-ban-outcome"]')!;
    // The ordinary list refresh includes the exact account. Changed disclosure
    // retires its reviewed name without copying a new one into the receipt.
    expect(lifted.textContent).toContain(m.realm_bans_inspect_absent());
    expect(lifted.querySelector('a')).toBeNull();
    expect(lifted.textContent).not.toContain('@river');
    expect(lifted.textContent).not.toContain(m.realm_bans_receipt_reviewed());
    expect(host.querySelectorAll('[data-slot="realm-ban-outcome"]').length).toBe(1);
    await edit(host.querySelector('input')!, '@river');
    await click(m.realm_bans_target_lookup());
    await click(m.realm_bans_target_select());
    await edit(host.querySelector('textarea')!, 'Deliberate new episode');
    await click(m.realm_bans_ban());
    await click(m.realm_bans_confirm_ban());
    const put = requests.find((r) => r.method === 'PUT')!;
    expect(put.headers.get('idempotency-key')).not.toBe(originalKey);
    expect(host.querySelectorAll('[data-slot="realm-ban-outcome"]').length).toBe(2);
    expect(host.textContent).toContain(m.realm_bans_removal_pending());
    await select();
    expect(host.textContent).toContain('Deliberate new episode');
    expect(host.textContent).toContain('2026-11-04 15:00:00 UTC');
    expect(host.querySelectorAll('[data-slot="realm-ban-outcome"]').length).toBe(2);
    expect(requests.filter((r) => new URL(r.url).pathname === '/v1/accounts').length).toBe(2);
    expect(boundaries.filter((b) => b.headers).every((b) => b.headers!['X-CSRF-Token'] === 'original-csrf')).toBe(true);
    // Fixed consumer work at each size; identity and authority arrive in the page, never per row.
    expect(requests.length).toBe(14);
    await act(async () => {
      cache.setQueryData(sessionQuery.queryKey, { state: 'signed-out' });
      await tick();
    });
    expect(host.textContent).not.toContain('Actual reason');
    expect(host.textContent).not.toContain('Deliberate new episode');
    expect(host.querySelectorAll('[data-slot="realm-ban-outcome"]').length).toBe(0);
  }
});

test('installed unban retains the reviewed episode if a replacement appears before confirmation', async () => {
  const original = episode(selectedId);
  const replacement = episode(selectedId, 1);
  rows = [original];
  current = original;
  ambiguous = false;
  await mount();
  await click(m.realm_bans_unban());
  expect(host.textContent).toContain(original.reason);
  current = replacement;
  rows = [replacement];
  await click(m.realm_bans_confirm());
  const stale = requests.find((request) => request.method === 'DELETE')!;
  expect(new URL(stale.url).searchParams.get('expectedEpisode')).toBe(original.unban.episode);
  expect(host.textContent).toContain(m.realm_bans_conflict());
  expect(host.querySelector('[data-slot="realm-ban-outcome"]')).toBeNull();
  expect(current).toEqual(replacement);

  expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(1);
  expect(host.textContent).toContain(m.realm_bans_active());
  await click(m.realm_bans_unban());
  await click(m.realm_bans_confirm());
  const fresh = requests.filter((request) => request.method === 'DELETE').at(-1)!;
  expect(new URL(fresh.url).searchParams.get('expectedEpisode')).toBe(replacement.unban.episode);
  expect(current).toBeNull();
});

test('installed Realm ban review, native write and receipt preserve the chosen UTC expiry', async () => {
  rows = [];
  current = null;
  selectionStatus = 200;
  await mount();
  host.querySelector('form')!.closest('details')!.open = true;
  await edit(host.querySelector('input')!, '@river');
  await click(m.realm_bans_target_lookup());
  await click(m.realm_bans_target_select());
  await edit(host.querySelector('textarea')!, 'Scheduled episode');
  const expiresAt = '2030-01-02T03:45:00.000Z';
  await edit(host.querySelector<HTMLInputElement>('input[type="datetime-local"]')!, '2030-01-02T03:45');
  await click(m.realm_bans_ban());
  expect(host.querySelector(`time[datetime="${expiresAt}"]`)?.textContent).toBe('2030-01-02 03:45:00 UTC');
  await click(m.realm_bans_confirm_ban());
  const put = requests.find((r) => r.method === 'PUT')!;
  expect(await put.json()).toEqual({ reason: 'Scheduled episode', expiresAt });
  const receipt = host.querySelector(`[data-slot="realm-ban-outcome"] time[datetime="${expiresAt}"]`);
  expect(receipt?.textContent).toBe('2030-01-02 03:45:00 UTC');
  await select();
  expect(host.querySelectorAll(`time[datetime="${expiresAt}"]`)).toHaveLength(2);
});

test('installed exact results are fenced by caller retirement; admitted snapshots freeze nested episode facts', async () => {
  rows = [episode(id(1))];
  current = episode(selectedId);
  selectionStatus = 200;
  await mount();
  let finish!: (response: Response) => void;
  delayed = new Promise((resolve) => {
    finish = resolve;
  });
  await select();
  await act(async () => {
    cache.setQueryData(sessionQuery.queryKey, { state: 'signed-out' });
    await tick();
    finish(Response.json({ items: [], next: null, selected: { state: 'current', ban: current } }));
    await tick();
  });
  expect(host.textContent).not.toContain(selectedId);
  const input = { realmId, accountId: selectedId, cursor: 'frozen' };
  const snapshot = admitRealmBanCurrent(input, { state: 'current', input, ban: current! });
  current!.account.label = 'Replaced identity';
  current!.unban.observedAt = 'later';
  if (snapshot.state !== 'current') throw new Error('Expected current');
  expect(snapshot.ban.account!.label).toBe('Disclosed river');
  expect(snapshot.ban.unban!.observedAt).toBe(snapshot.ban.at);
  expect(Object.isFrozen(snapshot.ban.account)).toBe(true);
  expect(observeRealmBanCurrent(input, { state: 'ready', page: { items: [], next: null } })).toEqual({
    state: 'unavailable',
  });
});
