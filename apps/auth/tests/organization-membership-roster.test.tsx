import { afterAll, afterEach, expect, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import * as membership from '../src/organization-membership';
import * as sessionReceiving from '../src/account-session';

// Adapt the installed session BFF to this mounted fixture's native response source.
const sessionRead = spyOn(sessionReceiving, 'requestAccountSession').mockImplementation(async () => {
  const response = await fetch('/session');
  if (response.status === 401) return { kind: 'signed-out' };
  if (response.status !== 200) return { kind: 'failure' };
  return sessionReceiving.parseAccountSession(await response.json(), 3);
});
afterAll(() => sessionRead.mockRestore());
import { privateAuthRead } from '../src/private-auth-read';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', `${import.meta.dir}/../../web`)))
);
const dom = new Window({ url: 'https://auth.test/organizations/members' });
const globals = {
  window: dom,
  document: dom.document,
  navigator: dom.navigator,
  HTMLElement: dom.HTMLElement,
  HTMLInputElement: dom.HTMLInputElement,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const original = new Map(
  [...Object.keys(globals), 'fetch'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
const { createRoot } = await import('react-dom/client');
const { OrganizationMembersPage } = await import('../src/routes/organizations.members');
const { overwriteGetLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
overwriteGetLocale(() => 'en');
const [org, account, member, other, reservation] = [1, 2, 3, 4, 5].map(
  (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
) as [string, string, string, string, string];
const profile = membership.membershipProfile()!;
const page = (cursor?: string, organizationId = org): membership.MembershipPage => ({
  kind: 'ready',
  organizationId,
  organization: { handle: organizationId === org ? 'north-pier' : 'west-pier', displayName: null },
  viewer: { accountId: account, handle: 'owner', role: 'owner', leave: 'unavailable' },
  members: {
    state: 'ready',
    next: `${cursor ?? 'first'}/+opaque=`,
    holders: [
      {
        accountId: member,
        account: { id: member, kind: 'actor', handle: 'reader', displayName: null },
        role: 'member',
        actions: { changeRole: 'allowed', remove: 'allowed' },
      },
    ],
  },
});
const list = spyOn(membership, 'loadMembershipPage');
let root: ReturnType<typeof createRoot>, host: HTMLDivElement, requests: string[];
const flush = async (action?: () => void) => {
  await act(async () => {
    action?.();
  });
};
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!;
const click = (label: string) => flush(() => button(label).click());
const targets = () => list.mock.calls.map((call) => call[2]);
function deferred() {
  let resolve!: (value: membership.MembershipPage) => void;
  return {
    promise: new Promise<membership.MembershipPage>((done) => {
      resolve = done;
    }),
    resolve: (value: membership.MembershipPage) => resolve(value),
  };
}
async function mount() {
  requests = [];
  globalThis.fetch = (async (input) => {
    const path = String(input);
    requests.push(path);
    return path === '/session'
      ? Response.json({ account_id: account, client_id: profile.client_id, scope: profile.scope })
      : Response.json({
          organizationId: org,
          memberAccountId: member,
          membership: { role: 'member', reservationId: reservation },
        });
  }) as typeof fetch;
  list.mockImplementation(async (id, _account, cursor) => page(cursor, id));
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await flush(() => root.render(<OrganizationMembersPage organizationId={org} />));
}
afterEach(async () => {
  await flush(() => root?.unmount());
  host?.remove();
  window.sessionStorage.clear();
  list.mockReset();
});
afterAll(async () => {
  list.mockRestore();
  for (const [key, descriptor] of original) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  await dom.happyDOM.close();
});

test('mounted first/next/previous/reload/first preserves exact targets and one prepared source call per activation', async () => {
  await mount();
  expect(host.querySelector('nav [aria-current="page"]')?.textContent).toBe(m.auth_members_first_page());
  expect(button(m.auth_members_previous_page()).disabled).toBe(true);
  await click(m.auth_inventory_next());
  await click(m.auth_inventory_reload());
  await click(m.auth_inventory_next());
  await click(m.auth_members_previous_page());
  expect(document.activeElement?.id).toBe('organization-members-heading');
  await click(m.auth_members_first_page());
  expect(targets()).toEqual([
    undefined,
    'first/+opaque=',
    'first/+opaque=',
    'first/+opaque=/+opaque=',
    'first/+opaque=',
    undefined,
  ]);
  expect(list.mock.calls.every(([id, viewer]) => id === org && viewer === account)).toBe(true);
  expect(requests).toEqual(Array(6).fill('/session'));
  expect(button(m.auth_members_previous_page()).disabled).toBe(true);
});

test('failed Previous retries exactly and commits one pop; failed First preserves the accepted back stack', async () => {
  await mount();
  await click(m.auth_inventory_next());
  await click(m.auth_inventory_next());
  const timer = spyOn(globalThis, 'setTimeout');
  const late = deferred();
  list.mockImplementationOnce(async (_org, _account, _cursor, signal) => {
    try {
      return await privateAuthRead(() => late.promise, signal);
    } catch {
      return { kind: 'unavailable' };
    }
  });
  try {
    await click(m.auth_members_previous_page());
    await flush(() => (timer.mock.calls.findLast((call) => call[1] === 5000)![0] as () => void)());
  } finally {
    timer.mockRestore();
  }
  expect(host.textContent).toContain(m.auth_members_unavailable());
  await click(m.auth_members_recovery_retry());
  expect(targets().slice(-2)).toEqual(['first/+opaque=', 'first/+opaque=']);
  expect(button(m.auth_members_previous_page()).disabled).toBe(false);
  await flush(() => late.resolve(page('late')));
  expect(targets().at(-1)).toBe('first/+opaque=');
  list.mockResolvedValueOnce({ kind: 'unavailable' });
  await click(m.auth_members_first_page());
  expect(host.textContent).not.toContain(m.auth_members_empty_page());
  // Retry must still mean First, and the failed request must not pop its predecessor.
  list.mockResolvedValueOnce({ kind: 'unavailable' });
  await click(m.auth_members_recovery_retry());
  expect(targets().slice(-2)).toEqual([undefined, undefined]);
  await click(m.auth_members_recovery_retry());
  expect(button(m.auth_members_previous_page()).disabled).toBe(true);
  await click(m.auth_inventory_next());
  await click(m.auth_members_previous_page());
  expect(targets().at(-1)).toBeUndefined();
});

test('a failed First can be retried while accepted history remains intact until success', async () => {
  await mount();
  await click(m.auth_inventory_next());
  list.mockResolvedValueOnce({ kind: 'preparing' });
  await click(m.auth_members_first_page());
  expect(button(m.auth_members_first_page()).disabled).toBe(false);
  await click(m.auth_members_recovery_retry());
  expect(targets()).toEqual([undefined, 'first/+opaque=', undefined, undefined]);
});

test('one activation skips an empty page and Previous returns to the displayed predecessor', async () => {
  await mount();
  const next = button(m.auth_inventory_next());
  list.mockResolvedValueOnce({
    kind: 'ready',
    organizationId: org,
    organization: { handle: 'north-pier', displayName: 'North Pier Press' },
    viewer: { accountId: account, handle: 'owner', role: 'owner', leave: 'unavailable' },
    members: { state: 'ready', holders: [], next: 'empty/+next=' },
  });
  await flush(() => {
    next.click();
    next.click();
  });
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
  expect(targets()).toEqual([undefined, 'first/+opaque=', 'empty/+next=']);
  expect(host.textContent).not.toContain(m.auth_members_empty_page());
  expect(host.textContent).toContain('@reader');
  expect(button(m.auth_inventory_next()).disabled).toBe(false);
  const pending = deferred();
  list.mockImplementationOnce(() => pending.promise);
  await click(m.auth_members_previous_page());
  expect(host.textContent).toContain(m.auth_members_navigation_pending({ action: m.auth_members_previous_page() }));
  await flush(() => pending.resolve(page()));
  expect(targets()).toEqual([undefined, 'first/+opaque=', 'empty/+next=', undefined]);
});

test('finite history stops at the oldest retained target and offers deliberate First', async () => {
  await mount();
  for (let n = 0; n < 34; n++) await click(m.auth_inventory_next());
  for (let n = 0; n < 32; n++) await click(m.auth_members_previous_page());
  expect(targets().at(-1)).toBe('first/+opaque=/+opaque=');
  expect(button(m.auth_members_previous_page()).disabled).toBe(true);
  expect(host.textContent).toContain(m.auth_members_previous_boundary());
  const count = list.mock.calls.length;
  await click(m.auth_members_previous_page());
  expect(list.mock.calls).toHaveLength(count);
  await click(m.auth_members_first_page());
  expect(targets().at(-1)).toBeUndefined();
  expect(host.textContent).not.toContain(m.auth_members_previous_boundary());
});

test('backward rows select through the native point read; Stay makes zero reads and preserves exact confirmation', async () => {
  await mount();
  await click(m.auth_inventory_next());
  await click(m.auth_members_previous_page());
  expect(host.textContent).toContain('@reader');
  expect(host.textContent).toContain('@north-pier');
  await click(m.auth_members_change_role());
  expect(requests.at(-1)).toBe('/account-management/organizations/member');
  const selected = membership.readMembershipCommand();
  expect(selected && selected !== 'invalid' && selected.operation.memberAccountId).toBe(member);
  await flush(() => host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  const reads = list.mock.calls.length,
    calls = requests.length;
  await click(m.auth_inventory_next());
  await click(m.auth_members_stay());
  expect(list.mock.calls).toHaveLength(reads);
  expect(requests).toHaveLength(calls);
  expect(membership.readMembershipCommand()).toEqual(selected);
  expect(host.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true);
  await click(m.auth_inventory_next());
  await click(m.auth_members_leave());
  expect(membership.readMembershipCommand()).toBeNull();
  await click(m.auth_members_previous_page());
  await click(m.auth_members_remove());
  expect(host.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false);
});

test('replacement and synchronous retirement remove private rows, cursor controls and late callbacks', async () => {
  await mount();
  await click(m.auth_inventory_next());
  const consoleLink = () => host.querySelector('a[href^="/developers?organization_id="]');
  expect(consoleLink()?.getAttribute('href')).toBe('/developers?organization_id=' + org);
  const detached = button(m.auth_inventory_next());
  const pending = deferred();
  list.mockImplementationOnce(() => pending.promise);
  await click(m.auth_members_previous_page());
  const retiredSignal = list.mock.calls.at(-1)![3]!;
  expect(retiredSignal.aborted).toBe(false);
  await flush(() => root.render(<OrganizationMembersPage organizationId={other} />));
  expect(retiredSignal.aborted).toBe(true);
  const count = list.mock.calls.length;
  const currentSignal = list.mock.calls.at(-1)![3]!;
  await flush(() => pending.resolve(page()));
  expect(currentSignal.aborted).toBe(false);
  expect(list.mock.calls).toHaveLength(count);
  expect(host.textContent).not.toContain('@north-pier');
  expect(host.textContent).toContain('@west-pier');
  expect(consoleLink()?.getAttribute('href')).toBe('/developers?organization_id=' + other);
  expect(consoleLink()?.textContent).toContain('@west-pier');
  await flush(() => {
    window.dispatchEvent(new dom.Event('pagehide'));
    expect(host.textContent).not.toContain('@reader');
    expect(host.textContent).not.toContain('@owner');
    expect(host.textContent).not.toContain('@west-pier');
    expect(consoleLink()).toBeNull();
    expect(host.querySelector('nav')).toBeNull();
    detached.click();
  });
  expect(list.mock.calls).toHaveLength(count);
  list.mockResolvedValueOnce({
    kind: 'ready',
    organizationId: other,
    organization: { handle: 'west-pier', displayName: null },
    viewer: { accountId: account, handle: 'reader', role: 'member', leave: 'allowed' },
    members: { state: 'ready', next: null, holders: [] },
  });
  await click(m.auth_members_recovery_retry());
  expect(host.textContent).toContain('@west-pier');
  expect(consoleLink()).toBeNull();
  expect(list.mock.calls.at(-1)?.slice(0, 3)).toEqual([other, account, undefined]);
  expect(list.mock.calls.at(-1)![3]!.aborted).toBe(false);
  expect(button(m.auth_members_previous_page()).disabled).toBe(true);
});

test('private retirement between activation and its clean departure promise prevents a new read', async () => {
  await mount();
  const count = list.mock.calls.length;
  await flush(() => {
    button(m.auth_inventory_next()).click();
    window.dispatchEvent(new dom.Event('pagehide'));
  });
  expect(list.mock.calls).toHaveLength(count);
  expect(host.textContent).not.toContain('@reader');
});
