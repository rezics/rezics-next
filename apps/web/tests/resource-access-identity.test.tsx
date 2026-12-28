import { closeResourceDetails, openResourceDetails } from './support/resource-details';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, type ReactNode } from 'react';
import type { AccessIO } from '../src/accounts/resource-access/data';
import type { AccessSnapshot, AccessState, Identity } from '../src/accounts/resource-access/model';
import type { OwnerTransfer } from '../src/accounts/resource-access/owner-transfer.ts';
import { snapshot, managerId, readerId, scheduledCollectionEdit } from '../src/stories/account/account-access/fixtures';

// UNRUN. Actual React renderer assertions; neither Happy DOM nor authored stories establish browser/native proof.
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/accounts/resource-access', width: 1280, height: 900 });
const restoreDomGlobals = installLayoutGlobals(window, {
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLFormElement: window.HTMLFormElement,
  NodeFilter: window.NodeFilter,
  ShadowRoot: window.ShadowRoot,
  Event: window.Event,
  KeyboardEvent: window.KeyboardEvent,
  FocusEvent: window.FocusEvent,
  MouseEvent: window.MouseEvent,
  PointerEvent: window.PointerEvent,
  CSS: window.CSS,
});
const { createRoot } = await import('react-dom/client');
const { within, userEvent, waitFor } = await import('storybook/test');
const { shortenIdentifier } = await import('@rezics/ui/short-identifier');
const { ResourceAccessPage } = await import('../src/accounts/resource-access/page');
const { findGrantAction } = await import('../src/stories/account/account-access/grant-action');
const { OwnerTransferForm } = await import('../src/accounts/resource-access/owner-transfer.tsx');
const { realmOwnerRole, transferOwner } = await import('../src/accounts/resource-access/owner-transfer.ts');
const { m } = await import('../src/paraglide/messages.js');
const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
const previousLocale = getLocale();
const user = userEvent.setup({ document: window.document as unknown as Document });
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  setLocale('en', { reload: false });
  host = window.document.createElement('div') as unknown as HTMLDivElement;
  window.document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
afterAll(async () => {
  setLocale(previousLocale, { reload: false });
  await window.happyDOM.close();
  restoreDomGlobals();
});
const show = async (node: ReactNode) => {
  await act(async () => root.render(node));
};
function activeIdentity(id: string) {
  const identity = snapshot.identities.find((item) => item.id === id);
  if (identity?.state !== 'active') throw new Error('Expected active illustrative identity');
  return identity;
}
function ioFor(page: AccessSnapshot) {
  return {
    read: mock(async (): Promise<AccessState> => ({ status: 'ready', page: structuredClone(page) })),
    save: mock(async () => ({ status: 'refused' as const })),
    lookup: mock(async (): Promise<Identity | null> => structuredClone(snapshot.identities[1]!)),
    transfer: mock(async () => ({ status: 'refused' as const, current: { status: 'denied' as const } })),
  };
}
function realm(): AccessSnapshot {
  const page = structuredClone(snapshot);
  page.resource.type = 'community.realm';
  page.actions = ['realm:read', 'access:grant'];
  page.roles = [{ id: realmOwnerRole, actions: page.actions, delegable: true }];
  page.grants = [
    {
      ...page.grants[0]!,
      kind: 'role',
      role: realmOwnerRole,
      actions: page.actions,
      subject: { kind: 'account', id: managerId },
    },
  ];
  return page;
}
async function details(element: HTMLElement, expected: Array<string | number>) {
  const panel = await openResourceDetails(element, m.access_identity_details());
  const values = [...panel.querySelectorAll('dd')];
  expect(values.map((node) => node.textContent)).toEqual(expected.map(String));
  for (const node of values) {
    expect(node.previousElementSibling?.tagName).toBe('DT');
    const control = node.querySelector('button') ?? node;
    expect(control.tabIndex).toBe(0);
    control.focus();
    expect(window.document.activeElement).toBe(control);
  }
  await closeResourceDetails(panel);
}

test('twenty long grant labels share one Collection read and retain the correct subject references', async () => {
  const page = structuredClone(snapshot);
  const long = '読書会 · Cercle de lecture · 독서 모임 · ' + '共同研究'.repeat(60);
  const grantees = Array.from({ length: 20 }, (_, index) => ({
    ...activeIdentity(readerId),
    id: `0192f3a0-6c1e-7b2a-a001-${String(300000000 + index).padStart(12, '0')}`,
    displayName: `${long} ${index}`,
  }));
  page.identities.push(...grantees);
  page.grants = grantees.map((identity) => ({ ...page.grants[0]!, subject: { kind: 'account', id: identity.id } }));
  page.authority.principalId = readerId;
  const collection = mock(async (_viewer: string, id: string) => ({ id, title: 'Shared reading', detail: null }));
  const io = { ...ioFor(page), collection };
  await show(<ResourceAccessPage initial={{ status: 'ready', page }} io={io} />);
  const canvas = within(host);
  expect(canvas.getByRole('heading', { name: 'Shared reading' })).toBeDefined();
  expect(canvas.getByText(m.access_acting_as({ name: 'Mira' })).closest('details')).toBeNull();
  expect(canvas.getByText(m.access_delegated_by({ name: 'Aki' })).closest('details')).toBeNull();
  expect(canvas.getAllByRole('heading', { level: 3 })).toHaveLength(20);
  for (const identity of grantees) {
    const row = canvas.getByRole('heading', { level: 3, name: identity.displayName }).closest('li')!;
    expect(row.querySelector('a')).toBeNull();
    await details(row, [identity.id, 'collection:read', page.grants[0]!.valid]);
  }
  await details(canvas.getByRole('region', { name: m.access_resource() }), [
    page.resource.id,
    page.resource.type,
    page.resource.route,
    managerId,
    readerId,
  ]);
  expect(io.read.mock.calls).toHaveLength(0);
  expect(io.lookup.mock.calls).toHaveLength(0);
  expect(io.save.mock.calls).toHaveLength(0);
  expect(io.transfer.mock.calls).toHaveLength(0);
  expect(collection.mock.calls).toHaveLength(1);
  expect(collection.mock.calls[0]!.slice(0, 2)).toEqual([managerId, page.resource.id]);
});

test('missing identity is unavailable, only explicit deletion is tombstoned, and exact IDs remain focusable', async () => {
  const page = structuredClone(snapshot);
  const missing = '0192f3a0-6c1e-7b2a-a001-000200000099';
  page.identities[1]!.state = 'deleted'; // Deliberately retain stale display fields to detect accidental disclosure.
  page.authority.accountId = missing;
  page.authority.principalId = missing;
  page.resource.type = 'illustrative.unsupported_' + 'exact_type_'.repeat(40);
  page.grants.push({ ...page.grants[0]!, subject: { kind: 'account', id: missing }, manageable: false });
  const unnamed = '0192f3a0-6c1e-7b2a-a001-000200000098';
  page.identities.push({ ...activeIdentity(managerId), id: unnamed, handle: null, displayName: null });
  page.grants.push({ ...page.grants[0]!, subject: { kind: 'account', id: unnamed }, manageable: false });
  const io = ioFor(page);
  await show(<ResourceAccessPage initial={{ status: 'ready', page }} io={io} />);
  const canvas = within(host);
  const rows = canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.closest('li')!);
  expect(rows).toHaveLength(3);
  expect(within(rows[0]!).getByRole('heading', { level: 3 }).textContent).toBe(m.access_deleted_account());
  expect(rows[0]!.querySelector('[data-slot="tombstone"]')).not.toBeNull();
  expect(within(rows[1]!).getByRole('heading', { level: 3 }).textContent).toBe(m.access_unknown_account());
  expect(rows[1]!.querySelector('[data-slot="tombstone"]')).toBeNull();
  expect(within(rows[2]!).getByRole('heading', { level: 3 }).textContent).toBe(m.access_unknown_account());
  expect(rows[2]!.querySelector('[data-slot="tombstone"]')).toBeNull();
  expect(within(rows[1]!).queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
  expect(host.innerHTML).not.toContain('Aki');
  expect(host.innerHTML).not.toContain('@aki');
  expect(canvas.getByText(m.access_acting_as({ name: m.access_unknown_account() })).closest('details')).toBeNull();
  expect(canvas.getByText(m.access_delegated_by({ name: m.access_unknown_account() })).closest('details')).toBeNull();
  expect(canvas.getByRole('heading', { name: m.access_resource() })).toBeTruthy();
  await details(rows[1]!, [missing, 'collection:read', page.grants[1]!.valid]);
  await details(rows[2]!, [unnamed, 'collection:read', page.grants[2]!.valid]);
  await details(canvas.getByRole('region', { name: m.access_resource() }), [
    page.resource.id,
    page.resource.type,
    page.resource.route,
    missing,
    missing,
  ]);
  expect(io.read.mock.calls).toHaveLength(0);
  expect(io.lookup.mock.calls).toHaveLength(0);
});

test('organization and unnamed Realm owner/member groups keep human qualification and exact subject provenance', async () => {
  const page = structuredClone(snapshot);
  page.mutationState = 'realm_guard_unavailable';
  page.actions = [];
  page.roles = [];
  page.grants = (['organization', 'realm'] as const).flatMap((kind) =>
    (['owner', 'member'] as const).map((role) => ({
      ...snapshot.grants[0]!,
      subject: { kind, id: kind === 'realm' ? page.resource.id : readerId, role },
      manageable: false,
    })),
  );
  await show(<ResourceAccessPage initial={{ status: 'ready', page }} io={ioFor(page)} />);
  const canvas = within(host);
  const rows = canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.closest('li')!);
  expect(rows.map((row) => within(row).getByRole('heading', { level: 3 }).textContent)).toEqual([
    `Aki · ${m.access_org_owners()}`,
    `Aki · ${m.access_org_members()}`,
    m.access_realm_owners(),
    m.access_realm_members(),
  ]);
  expect(canvas.getByText(m.access_realm_guard()).closest('details')).toBeNull();
  for (const [index, row] of rows.entries()) {
    expect(row.querySelector('a')).toBeNull();
    expect(within(row).queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
    await details(row, [index < 2 ? readerId : page.resource.id, 'collection:read', page.grants[index]!.valid]);
  }
});

async function selectTransfer() {
  const canvas = within(host);
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_grant_actions() })));
  const item = await findGrantAction(m.access_transfer_owner());
  await act(async () => user.click(item));
}
async function reviewTransfer() {
  const canvas = within(host);
  await act(async () => user.type(canvas.getByLabelText(m.access_handle()), 'aki'));
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_find_account() })));
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_transfer_owner() })));
  return within(window.document.body as unknown as HTMLElement).getByRole('alertdialog');
}

test('unavailable retry and current grant/permission retirement remove stale identities and transfer controls', async () => {
  const page = realm();
  let current: AccessState = { status: 'ready', page };
  let finish: ((value: AccessState) => void) | undefined;
  const io = {
    ...ioFor(page),
    read: mock(
      () =>
        new Promise<AccessState>((resolve) => {
          finish = resolve;
        }),
    ),
  };
  await show(<ResourceAccessPage initial={{ status: 'unavailable' }} io={io} />);
  const canvas = within(host);
  expect(canvas.getByRole('alert').textContent).toBe(m.access_unavailable());
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_retry_page() })));
  await act(async () => finish!(current));
  await selectTransfer();
  expect(canvas.getByRole('heading', { name: m.access_transfer_owner() })).toBeTruthy();
  for (const next of [
    { status: 'ready', page: { ...page, grants: [] } },
    {
      status: 'ready',
      page: {
        ...page,
        roles: page.roles.map((role) => ({ ...role, delegable: false })),
        grants: page.grants.map((grant) => ({ ...grant, manageable: false })),
      },
    },
    { status: 'denied' },
  ] satisfies AccessState[]) {
    current = next;
    await act(async () => user.click(canvas.getByRole('button', { name: m.access_reload() })));
    expect(
      canvas.getByRole('heading', { name: m.access_current_grants() }).closest('section')!.getAttribute('aria-busy'),
    ).toBe('true');
    expect(canvas.getByText(m.access_acting_as({ name: 'Mira' }))).toBeTruthy();
    expect(canvas.getByRole('button', { name: m.access_reload() }).getAttribute('aria-disabled')).toBe('true');
    expect(canvas.queryByRole('heading', { name: m.access_transfer_owner() })).toBeNull();
    await act(async () => finish!(current));
    expect(canvas.queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
  }
  expect(canvas.queryByRole('heading', { level: 3 })).toBeNull();
  expect(host.innerHTML).not.toContain('Mira');
  expect(host.innerHTML).not.toContain(page.resource.id);
  expect(host.innerHTML).not.toContain(managerId);
  expect(io.read.mock.calls).toHaveLength(4);
  expect(io.lookup.mock.calls).toHaveLength(0);
  expect(io.transfer.mock.calls).toHaveLength(0);
});

for (const state of ['missing', 'deleted'] as const)
  test(`transfer review keeps ${state} source honest and exact callback operands inspectable before confirmation`, async () => {
    const page = realm();
    page.identities = page.identities.filter((identity) => identity.id !== managerId);
    if (state === 'deleted') page.identities.push({ id: managerId, state: 'deleted', kind: 'actor' });
    const io = ioFor(page);
    const onConfirm = mock();
    await show(
      <OwnerTransferForm page={page} grant={page.grants[0]!} io={io} onConfirm={onConfirm} onCancel={() => {}} />,
    );
    const element = await reviewTransfer();
    const dialog = within(element);
    expect(
      dialog
        .getByText((text) =>
          text.includes(state === 'deleted' ? m.access_deleted_account() : m.access_unknown_account()),
        )
        .closest('details'),
    ).toBeNull();
    const disclosure = element.querySelector('details')!;
    expect(disclosure.open).toBe(false);
    await act(async () => user.click(dialog.getByText(m.access_identity_details())));
    expect(disclosure.open).toBe(true);
    const values = [...disclosure.querySelectorAll('dd')];
    expect(values.map((node) => node.textContent)).toEqual([
      'Realm',
      page.resource.id,
      page.resource.type,
      String(page.resource.route),
      managerId,
      managerId,
      readerId,
      page.grants[0]!.valid,
    ]);
    expect(
      dialog.getByRole('button', {
        name: (label) => label.includes(m.access_identity_to_id()) && label.includes(readerId),
      }),
    ).toBeTruthy();
    expect(element.textContent).toContain(m.access_transfer_responsibility());
    expect(onConfirm.mock.calls).toHaveLength(0);
    await act(async () => user.click(dialog.getByRole('button', { name: m.access_transfer_owner() })));
    expect(JSON.stringify(onConfirm.mock.calls[0]![0])).toBe(
      JSON.stringify({
        resource: { id: page.resource.id, route: page.resource.route },
        fromAccountId: managerId,
        toAccountId: readerId,
        previousValid: page.grants[0]!.valid,
      }),
    );
    expect(io.read.mock.calls).toHaveLength(0);
    expect(io.lookup.mock.calls).toHaveLength(1);
  });

test('actual page confirmation and uncertain retry send byte-identical original operands, key and credential without extra reads', async () => {
  const page = realm();
  const originalValid = page.grants[0]!.valid;
  const commands: { body: string; key: string | null; authorization: string | null; input: OwnerTransfer }[] = [];
  let effects = 0;
  const read = mock(async (): Promise<AccessState> => ({ status: 'ready', page: structuredClone(page) }));
  const io: AccessIO = {
    ...ioFor(page),
    read,
    transfer: (input) =>
      transferOwner('https://kernel.test', 'Bearer original', input, read, (async (_url, init) => {
        const headers = new Headers(init?.headers);
        commands.push({
          body: String(init?.body),
          key: headers.get('idempotency-key'),
          authorization: headers.get('authorization'),
          input: structuredClone(input),
        });
        if (commands.length === 1) {
          effects++;
          page.grants = [{ ...page.grants[0]!, subject: { kind: 'account', id: readerId }, valid: '[2026-11-02,)' }];
          throw new Error('Response lost after effect');
        }
        return Response.json({
          roleGrant: {
            resource: input.resource,
            subject: { kind: 'account', id: readerId },
            role: realmOwnerRole,
            valid: page.grants[0]!.valid,
          },
        });
      }) as typeof fetch),
  };
  await show(<ResourceAccessPage initial={{ status: 'ready', page: structuredClone(page) }} io={io} />);
  await selectTransfer();
  const dialog = within(await reviewTransfer());
  expect(commands).toHaveLength(0);
  expect(read.mock.calls).toHaveLength(0);
  await act(async () => user.click(dialog.getByRole('button', { name: m.access_transfer_owner() })));
  const canvas = within(host);
  expect(canvas.getByRole('status').textContent).toBe(m.access_uncertain());
  expect(canvas.getByRole('status').closest('details')).toBeNull();
  const pending = canvas.getByRole('region', { name: m.access_transfer_owner() });
  const panel = await openResourceDetails(pending, m.access_identity_details());
  const retained = panel.querySelector('pre')!;
  expect(JSON.parse(retained.textContent!)).toEqual(commands[0]!.input);
  expect(retained.textContent).not.toContain('Bearer original');
  await closeResourceDetails(panel);
  expect(canvas.getByRole('heading', { level: 3 }).textContent).toBe('Aki');
  expect(read.mock.calls).toHaveLength(2);
  await details(canvas.getByRole('heading', { level: 3 }).closest('li')!, [
    readerId,
    realmOwnerRole,
    page.grants[0]!.valid,
  ]);
  expect(read.mock.calls).toHaveLength(2);
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_retry_operation() })));
  expect(commands).toHaveLength(2);
  expect(commands[1]).toEqual(commands[0]);
  expect(commands[0]!.body).toBe(
    JSON.stringify({
      resource: { route: page.resource.route, id: page.resource.id },
      fromAccountId: managerId,
      toAccountId: readerId,
      previousValid: originalValid,
    }),
  );
  expect(commands[0]!.key).toBe(JSON.stringify(commands[0]!.input.key));
  expect(commands[0]!.authorization).toBe('Bearer original');
  expect(read.mock.calls).toHaveLength(4);
  expect(effects).toBe(1);
  expect(canvas.getByRole('status').textContent).toBe(m.access_saved());
  expect(canvas.queryByRole('button', { name: m.access_retry_operation() })).toBeNull();
});

test('recoverable admission retains transfer text but retires resolved identity and confirmation', async () => {
  const page = realm();
  let current: AccessState = { status: 'unavailable' };
  const io = { ...ioFor(page), read: mock(async () => structuredClone(current)) };
  await show(<ResourceAccessPage initial={{ status: 'ready', page }} io={io} />);
  await selectTransfer();
  const canvas = within(host);
  await act(async () => user.type(canvas.getByLabelText(m.access_handle()), 'aki'));
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_find_account() })));
  expect(host.textContent).toContain('@aki');
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_reload() })));
  expect(host.querySelector('#owner-transfer-handle')).toBeNull();
  expect(host.textContent).not.toContain('@aki');
  current = { status: 'ready', page: structuredClone(page) };
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_retry_page() })));
  expect((canvas.getByLabelText(m.access_handle()) as HTMLInputElement).value).toBe('aki');
  expect(canvas.getByRole('button', { name: m.access_transfer_owner(), exact: true }).hasAttribute('disabled')).toBe(
    true,
  );
  expect(io.lookup.mock.calls).toHaveLength(1);
  expect(io.transfer.mock.calls).toHaveLength(0);
});

test('same-name Collections keep the selected Aki permission and exact resource through cancellation', async () => {
  for (const [suffix, curator] of [
    ['000800', '@south-wharf'],
    ['000801', '@windward'],
  ] as const) {
    const page = structuredClone(snapshot);
    const id = '0193c000-0000-7000-8000-000000' + suffix;
    page.resource.id = id;
    page.grants.push(scheduledCollectionEdit);
    const io = { ...ioFor(page), collection: async () => ({ id, title: 'Harbour walks', detail: curator }) };
    await show(<ResourceAccessPage initial={{ status: 'ready', page }} io={io} />);
    const canvas = within(host);
    const scope = canvas.getByRole('region', { name: m.access_resource() });
    const row = canvas.getByText(m.access_scheduled()).closest('li')!;
    const trigger = within(row).getByRole('button', { name: m.access_grant_actions() });
    await act(async () => user.click(trigger));
    const revoke = await findGrantAction(m.access_revoke());
    await act(async () => user.click(revoke));
    const dialog = within(window.document.body as unknown as HTMLElement).getByRole('alertdialog');
    for (const surface of [scope, dialog]) {
      expect(surface.textContent).toContain('Harbour walks');
      expect(surface.textContent).toContain(curator);
      expect(surface.textContent).toContain(shortenIdentifier(id));
    }
    expect(dialog.textContent).toContain('Aki');
    expect(dialog.textContent).toContain(m.access_scheduled());
    expect(dialog.textContent).toContain(m.access_permission_edit());
    expect(dialog.textContent).not.toContain(m.access_permission_read());
    await act(async () => user.click(within(dialog).getByText(m.access_identity_details())));
    expect(within(dialog).getByText(id)).toBeTruthy();
    await act(async () => user.click(within(dialog).getByRole('button', { name: m.access_cancel() })));
    await waitFor(() => expect(window.document.activeElement).toBe(trigger));
    expect(io.save).not.toHaveBeenCalled();
    expect(canvas.getAllByRole('heading', { name: 'Aki' })).toHaveLength(2);
  }
});

test('a Collection never takes its name from an account, a return hint, a mismatched choice or a retired read', async () => {
  const page = structuredClone(snapshot);
  page.identities.push({
    ...activeIdentity(readerId),
    id: page.resource.id,
    displayName: 'Account name',
    handle: 'another-account',
  });
  const old = Promise.withResolvers<{ id: string; title: string; detail: null }>();
  const io = { ...ioFor(page), collection: mock(() => old.promise) };
  await show(<ResourceAccessPage initial={{ status: 'ready', page }} io={io} />);
  expect(io.collection).toHaveBeenCalledTimes(1);
  const replacement = structuredClone(page);
  replacement.authority.accountId = readerId;
  const current = {
    ...ioFor(replacement),
    collection: async () => ({ id: managerId, title: 'Other collection', detail: '@other' }),
  };
  const href = '/en/collections/' + page.resource.id;
  await show(
    <ResourceAccessPage initial={{ status: 'ready', page: replacement }} io={current} from={href + '?title=Hint'} />,
  );
  await act(async () => old.resolve({ id: page.resource.id, title: 'Retired title', detail: null }));
  const canvas = within(host);
  expect(canvas.getByText(m.library_archive_present_title_unavailable())).toBeTruthy();
  expect(host.textContent).not.toMatch(/Account name|Hint|Other collection|@other|Retired title/);
  expect(canvas.getByRole('link', { name: m.rw_access_back_collection() }).getAttribute('href')).toBe(href);
});

test('review lists only current grantable actions and filters the admitted page without looking up identities', async () => {
  const page = realm();
  page.grants.push({
    ...page.grants[0]!,
    kind: 'direct',
    role: null,
    subject: { kind: 'account', id: readerId },
    actions: ['realm:ban'],
    manageable: false,
  });
  const io = ioFor(page);
  await show(<ResourceAccessPage initial={{ status: 'ready', page }} io={io} />);
  const canvas = within(host);
  const authority = canvas.getByRole('button', { name: m.rw_access_authority() });
  await act(async () => user.click(authority));
  const advice = within(await within(document.body).findByRole('dialog', { name: m.rw_access_authority() }));
  expect(advice.getByText('realm:read')).toBeTruthy();
  expect(advice.getByText(page.authority.clientId)).toBeTruthy();
  expect(advice.queryByText('realm:ban')).toBeNull();
  await act(async () => user.keyboard('{Escape}'));
  const filter = canvas.getByRole('searchbox', { name: m.rw_access_filter_grants() });
  await act(async () => user.type(filter, '@aki'));
  expect(canvas.getAllByRole('heading', { level: 3 }).map((node) => node.textContent)).toEqual(['Aki']);
  expect(canvas.getByText(m.rw_access_view_only())).toBeTruthy();
  expect(canvas.queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
  await act(async () => user.type(filter, 'x'));
  expect(canvas.getByText(m.rw_access_no_matches())).toBeTruthy();
  expect(canvas.queryByText(m.access_empty())).toBeNull();
  await act(async () => user.clear(filter));
  expect(canvas.getAllByRole('heading', { level: 3 })).toHaveLength(2);
  expect(io.read).not.toHaveBeenCalled();
  expect(io.lookup).not.toHaveBeenCalled();
});

test('a newly read-only grant loses its reviewed editor even if the interval and recipient stay unchanged', async () => {
  const page = structuredClone(snapshot);
  const io = ioFor(page);
  await show(<ResourceAccessPage initial={{ status: 'ready', page: structuredClone(page) }} io={io} />);
  const canvas = within(host);
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_grant_actions() })));
  const edit = await findGrantAction(m.access_edit_grant());
  await act(async () => user.click(edit));
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_review_title() })));
  expect(document.activeElement).toBe(canvas.getByRole('heading', { name: m.access_review_title() }));
  page.grants[0]!.manageable = false;
  await act(async () => user.click(canvas.getByRole('button', { name: m.access_reload() })));
  expect(canvas.queryByRole('button', { name: m.access_review_confirm() })).toBeNull();
  expect(canvas.queryByRole('form')).toBeNull();
  expect(canvas.queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
  expect(canvas.getByText(m.rw_access_view_only())).toBeTruthy();
  expect(io.save).not.toHaveBeenCalled();
});
