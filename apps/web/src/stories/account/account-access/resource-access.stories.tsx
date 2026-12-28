import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { findGrantAction } from './grant-action';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { createKernelClient } from '@rezics/client';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { collectionReviewIds, prepareCollectionVisit } from '../../../kernel/fake/a-collection-review';
import { interfaceRealmId } from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { PageStory } from '../../page';
import { ResourceAccessPage } from '../../../accounts/resource-access/page';
import { loadAccess, lookupIdentity } from '../../../accounts/resource-access/read';
import { writeAccess, type AccessIO } from '../../../accounts/resource-access/data';
import type { AccessSnapshot, AccessState, Change } from '../../../accounts/resource-access/model';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { grantAcknowledged } from '../../../accounts/resource-access/response';
import { collectionGrants, permissionSnapshot, scheduledCollectionEdit, snapshot } from './fixtures';

type Scenario = {
  status?: AccessState['status'];
  scenario?:
    | 'current'
    | 'empty'
    | 'lost'
    | 'refused'
    | 'realm'
    | 'scheduled'
    | 'deleted-unknown'
    | 'organization'
    | 'delegated'
    | 'permission-review'
    | 'long'
    | 'generic'
    | 'reload'
    | 'retired';
};

function windowPage(page: AccessSnapshot, cursor?: string | null) {
  const start = cursor === 'story-next-window' ? 20 : 0;
  const grants = page.grants.slice(start, start + 20);
  const ids = new Set([page.authority.accountId, page.authority.principalId, page.resource.id]);
  for (const { subject } of grants) if (subject.kind !== 'active_accounts') ids.add(subject.id);
  return {
    ...page,
    grants,
    identities: page.identities.filter((identity) => ids.has(identity.id)),
    next: page.grants.length > start + 20 ? 'story-next-window' : null,
  };
}
function grantTransport(page: AccessSnapshot, status: AccessState['status'], scenario: Scenario['scenario']) {
  const receipts = new Map<string, unknown>();
  return (async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (request.method === 'GET') {
      if (url.pathname === '/v1/accounts') {
        const accounts = page.identities.filter(
          (identity) =>
            identity.id === url.searchParams.get('ids') ||
            (identity.state === 'active' && identity.handle && identity.handle === url.searchParams.get('handle')),
        );
        return Response.json({ accounts, next: null });
      }
      return (status === 'ready' || scenario === 'reload') && scenario !== 'retired'
        ? Response.json(windowPage(page, url.searchParams.get('cursor')))
        : Response.json({ type: 'not_found' }, { status: status === 'denied' || scenario === 'retired' ? 404 : 503 });
    }
    if (scenario === 'refused') return Response.json({ type: 'forbidden' }, { status: 403 });
    const key = request.headers.get('idempotency-key')!;
    if (receipts.has(key)) return Response.json(receipts.get(key));
    const body = (await request.json()) as Pick<Change, 'subject' | 'valid'> &
      Partial<Pick<Change, 'actions' | 'role' | 'previous'>>;
    const index = page.grants.findIndex(
      (grant) =>
        grant.subject.kind !== 'realm' &&
        grantAcknowledged(
          { grant: { ...body, ...body.previous } },
          { ...grant, subject: grant.subject, operation: 'revoke', key, resourceId: page.resource.id },
          page.resource.route,
        ),
    );
    if ((url.pathname.endsWith(':change') || url.pathname.endsWith(':revoke')) && index < 0)
      return new Response(null, { status: 409 });
    if (url.pathname.endsWith(':revoke')) page.grants.splice(index, 1);
    else {
      const [start, end] = body.valid.slice(1, -1).replaceAll('"', '').split(',');
      const row: AccessSnapshot['grants'][number] = {
        state: start && Date.parse(start) > Date.now() ? 'scheduled' : 'active',
        kind: body.role ? 'role' : 'direct',
        subject: body.subject,
        actions: body.actions ?? page.roles[0]!.actions,
        role: body.role ?? null,
        valid: body.valid,
        startsAt: start || null,
        endsAt: end || null,
        manageable: true,
      };
      if (url.pathname.endsWith(':change')) page.grants[index] = row;
      else page.grants.unshift(row);
    }
    const receipt = { grant: body };
    receipts.set(key, receipt);
    if (scenario === 'lost') throw new Error('Story: response lost after effect');
    return Response.json(receipt, { status: url.pathname.includes(':') ? 200 : 201 });
  }) as typeof fetch;
}

function Example({ status = 'ready', scenario = 'current' }: Scenario) {
  const [setup] = useState(() => {
    let page = structuredClone(scenario === 'permission-review' ? permissionSnapshot : snapshot);
    if (scenario === 'current') page = collectionGrants();
    // Illustrative supplied summaries; no directory or per-row identity requests.
    if (scenario === 'delegated') page.authority.principalId = '0192f3a0-6c1e-7b2a-a001-000200000099';
    if (scenario === 'generic') page.resource.type = 'illustrative.unrecognized_resource_type_' + 'exact_'.repeat(20);
    if (scenario === 'long') {
      const acting = page.identities[0]!;
      const identity = page.identities[1]!;
      if (acting.state !== 'active' || identity.state !== 'active')
        throw new Error('Expected active illustrative identities');
      page.identities = [
        { ...acting, displayName: 'Mira · 管理者 · Administratrice · 관리자' },
        { ...identity, id: '0192f3a0-6c1e-7b2a-a001-000200000098', displayName: 'Delegating account · 委任元' },
        ...Array.from({ length: 20 }, (_, index) => ({
          ...identity,
          id: `0192f3a0-6c1e-7b2a-a001-${String(300000000 + index).padStart(12, '0')}`,
          handle: `reader-${index + 1}`,
          displayName: `読書会 · Cercle de lecture · 독서 모임 · ${'研究と共同作業'.repeat(12)} ${index + 1}`,
        })),
      ];
      page.authority.principalId = page.identities[1]!.id;
      page.grants = page.identities.slice(2).map((identity) => ({
        ...page.grants[0]!,
        subject: { kind: 'account', id: identity.id },
      }));
    }
    if (scenario === 'empty') page.grants = [];
    if (scenario === 'deleted-unknown') {
      page.identities[1]!.state = 'deleted';
      page.grants.push({
        ...page.grants[0]!,
        subject: { kind: 'account', id: '0192f3a0-6c1e-7b2a-a001-000200000099' },
        manageable: false,
      });
    }
    if (scenario === 'organization') {
      page.identities[1]!.kind = 'organization';
      page.grants = (['owner', 'member'] as const).map((role) => ({
        ...page.grants[0]!,
        subject: { kind: 'organization', id: page.identities[1]!.id, role },
      }));
    }
    if (scenario === 'scheduled')
      page.grants = [
        {
          ...page.grants[0]!,
          state: 'scheduled',
          startsAt: '2030-12-01T00:00:00.000Z',
          valid: '["2030-12-01 00:00:00+00",)',
        },
      ];
    if (scenario === 'realm') {
      page.resource.type = 'community.realm';
      page.mutationState = 'realm_guard_unavailable';
      page.actions = [];
      page.roles = [{ id: 'community.realm.standing', actions: ['realm:join', 'realm:participate'], delegable: false }];
      page.grants = [
        {
          ...page.grants[0]!,
          kind: 'role',
          subject: { kind: 'realm', id: page.resource.id, role: 'member' },
          role: 'community.realm.member',
          actions: ['realm:read', 'realm:participate'],
          manageable: false,
        },
      ];
    }
    const initial: AccessState = status === 'ready' ? { status, page: structuredClone(windowPage(page)) } : { status };
    const client = createKernelClient('https://kernel.invalid', { fetch: grantTransport(page, status, scenario) });
    const io: AccessIO = {
      read: (cursor) => loadAccess(client, 'Bearer story', page.resource.id, cursor),
      save: (change) => writeAccess(client, 'Bearer story', change),
      lookup: (handle) => lookupIdentity(client, 'Bearer story', handle),
    };
    return { initial, io };
  });
  return (
    <div className="px-4 py-5 sm:px-8">
      <ResourceAccessPage initial={setup.initial} io={setup.io} />
    </div>
  );
}

const meta = {
  title: 'Account/Account Access/Resource Access',
  id: 'pages-account-resource-access',
  component: Example,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

async function chooseValue(trigger: HTMLElement, name: string | RegExp) {
  await userEvent.click(trigger);
  await userEvent.click(await screen.findByRole('option', { name }));
}

function prepareGrants(interrupted = false) {
  const release = prepareCollectionVisit('books', getLocale());
  const page = collectionGrants();
  page.resource.id = collectionReviewIds.books;
  // The same recipient has independent current and scheduled grants.
  page.grants.splice(1, 0, structuredClone(scheduledCollectionEdit));
  return connectGrants(page, release, interrupted);
}
function connectGrants(page: AccessSnapshot, release: () => void, interrupted = false) {
  const respond = grantTransport(page, 'ready', 'current');
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (
      url.origin !== storyKernelOrigin ||
      !/^\/v1\/(?:accounts|(?:roleGrants|grants)(?::change|:revoke)?)$/.test(url.pathname)
    )
      return original(input, init);
    const request = new Request(input, init);
    if (!request.headers.has('authorization')) return new Response(null, { status: 403 });
    if (
      request.method === 'GET' &&
      url.pathname === '/v1/grants' &&
      url.searchParams.get('resourceId') !== page.resource.id
    )
      return new Response(null, { status: 404 });
    if (page.resource.type === 'community.realm' && pauseRefresh && url.pathname === '/v1/grants') {
      pauseRefresh = false;
      await new Promise<void>((resolve) => {
        finishRefresh = resolve;
      });
    }
    if (interrupted && request.method === 'GET' && url.pathname === '/v1/grants') {
      const cursor = url.searchParams.get('cursor');
      if (cursor === 'expired') return new Response(null, { status: 400 });
      // Empty responses can still carry a continuation. Keep the sparse tail independently addressable.
      const sparse = (grants: AccessSnapshot['grants'], next: string) =>
        Response.json({ ...windowPage({ ...page, grants }), next });
      if (cursor === 'story-next-window') return sparse([], 'later');
      if (cursor === 'later') return sparse(page.grants.slice(20, 21), 'last');
      if (cursor === 'last') return sparse(page.grants.slice(21), 'expired');
    }
    return respond(request);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
    release();
  };
}
const prepareCollectionGrants = () => prepareGrants();
const prepareInterruptedGrants = () => prepareGrants(true);
function GrantVisit({ interrupted = false }: { interrupted?: boolean }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={snapshot.authority.accountId}
      credentialMode="session"
      path={`/access/${collectionReviewIds.books}`}
      prepareFixture={interrupted ? prepareInterruptedGrants : prepareCollectionGrants}
    />
  );
}
export const Grants: Story = { render: () => <GrantVisit /> };
export const InterruptedGrantPages: Story = {
  render: () => <GrantVisit interrupted />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const next = () => canvas.getAllByRole('button', { name: m.access_next_page() })[0]!;
    await canvas.findAllByRole('heading', { name: 'Aki' });
    await userEvent.click(next());
    await expect(await canvas.findByText(m.access_empty())).toBeVisible();
    await userEvent.click(next());
    await expect(await canvas.findByRole('heading', { name: 'Emil' })).toBeVisible();
    await userEvent.click(next());
    await expect(await canvas.findByRole('heading', { name: 'Mira' })).toBeVisible();
    await userEvent.click(next());
    await expect(await canvas.findByText(m.access_denied())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.access_first_page() }));
    await waitFor(() => expect(canvas.getAllByRole('heading', { name: 'Aki' })).toHaveLength(2));
  },
};

export const CurrentAccess: Story = {
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: m.access_heading() })).toBeVisible();
    const title = canvas.getByRole('heading', { level: 3, name: 'Aki' });
    const row = within(title.closest('li')!);
    await expect(title).toBeVisible();
    await expect(row.getAllByRole('heading')).toHaveLength(1);
    await expect(row.queryByRole('link')).toBeNull();
    const menu = row.getByRole('button', { name: m.access_grant_actions() });
    await expect(menu.closest('a, h3')).toBeNull();
    menu.focus();
    await expect(menu).toHaveFocus();
    await expect(menu.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    await expect(menu.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(menu);
    await userEvent.click(await findGrantAction(m.access_edit_grant()));
    const editor = within(await canvas.findByRole('form', { name: m.access_edit_grant() }));
    await chooseValue(editor.getByLabelText(m.access_action()), /collection:update/);
    await userEvent.click(editor.getByRole('button', { name: m.access_review_title() }));
    const review = within(canvas.getByRole('region', { name: m.access_review_title() }));
    await expect(review.getByRole('heading', { name: m.access_review_title() })).toHaveFocus();
    await expect(review.getByText(m.access_acting_as({ name: 'Mira (@mira)' }))).toBeVisible();
    await expect(review.getByText('Aki')).toBeVisible();
    const current = within(review.getByRole('region', { name: m.access_review_current() }));
    const proposed = within(review.getByRole('region', { name: m.access_review_proposed() }));
    await expect(current.getByText(m.access_permission_read())).toBeVisible();
    await expect(proposed.getByText(m.access_permission_edit())).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.access_review_confirm() }));
    await waitFor(() => expect(canvas.getByText(m.access_saved()).closest('[role=status]')).toBeVisible());
    const updated = await canvas.findByRole('heading', { level: 3, name: 'Aki' });
    await expect(within(updated.closest('li')!).getByText(m.access_permission_edit())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.access_add_grant() }));
    await chooseValue(canvas.getByLabelText(m.access_recipient()), m.access_active_accounts());
    await expect(canvas.getByLabelText(m.access_role())).toHaveTextContent('library.collection.owner');
    await chooseValue(canvas.getByLabelText(m.access_grant_kind()), m.access_direct_action());
    await expect(canvas.getByLabelText(m.access_action())).toHaveTextContent('collection:read');
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_title() }));
    const creation = within(canvas.getByRole('region', { name: m.access_review_title() }));
    await expect(creation.getByText(m.access_active_accounts_description())).toBeVisible();
    await expect(creation.getByText(m.access_permission_read())).toBeVisible();
    await expect(creation.queryByText('library.collection.owner')).toBeNull();
    await userEvent.click(creation.getByRole('button', { name: m.access_review_confirm() }));
    const audience = await canvas.findByRole('heading', { level: 3, name: m.access_active_accounts() });
    await expect(audience).toBeVisible();
    await expect(within(audience.closest('li')!).getByText(m.access_permission_read())).toBeVisible();
    await expect(canvas.getByText(m.access_saved()).closest('[role=status]')).toBeVisible();
    const next = canvas.getAllByRole('button', { name: m.access_next_page() })[0]!;
    await expect(next).toBeVisible();
    await expect(next.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    next.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('heading', { level: 3, name: 'Mira' })).toBeVisible());
    await expect(canvas.queryByRole('heading', { level: 3, name: 'Aki' })).toBeNull();
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.access_current_grants() })).toHaveFocus());
    await expect(canvas.getByRole('button', { name: m.access_first_page() })).toBeVisible();
  },
};
export const KeepDirectPermissions: Story = {
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = within(canvas.getByRole('heading', { level: 3, name: 'Noor' }).closest('li')!);
    await userEvent.click(row.getByRole('button', { name: m.access_grant_actions() }));
    await userEvent.click(await findGrantAction(m.access_edit_grant()));
    await userEvent.clear(canvas.getByLabelText(m.access_ends()));
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_title() }));
    const proposed = within(canvas.getByRole('region', { name: m.access_review_proposed() }));
    await expect(proposed.getByText(m.access_permission_read())).toBeVisible();
    await expect(proposed.getByText(m.access_permission_edit())).toBeVisible();
  },
};
export const PermissionSelectionReview: Story = {
  args: { scenario: 'permission-review' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.access_add_grant() }));
    await chooseValue(canvas.getByLabelText(m.access_recipient()), m.access_active_accounts());
    await chooseValue(canvas.getByLabelText(m.access_grant_kind()), m.access_direct_action());
    const permission = canvas.getByLabelText(m.access_action());
    const filter = canvas.getByLabelText(m.access_search_permissions());
    await chooseValue(permission, /context:accept/);
    await userEvent.type(filter, 'adopt');
    await expect(permission).toHaveTextContent('context:accept');
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_title() }));
    const review = within(canvas.getByRole('region', { name: m.access_review_title() }));
    await expect(review.getByText(m.access_permission_context_accept())).toBeVisible();
    await userEvent.click(review.getByText(m.access_identity_details()));
    await expect(review.getByText('context:accept')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_edit() }));
    await chooseValue(canvas.getByLabelText(m.access_action()), /context:adopt/);
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_title() }));
    const changed = within(canvas.getByRole('region', { name: m.access_review_title() }));
    await expect(changed.getByText(m.access_permission_context_adopt())).toBeVisible();
    await userEvent.click(changed.getByText(m.access_identity_details()));
    await expect(changed.getByText('context:adopt')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_confirm() }));
  },
};
export const LostResponse: Story = {
  args: { scenario: 'lost' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.access_grant_actions() }));
    await userEvent.click(await findGrantAction(m.access_revoke()));
    const dialog = within(await screen.findByRole('alertdialog'));
    await waitFor(() => expect(dialog.getByRole('button', { name: m.access_cancel() })).toHaveFocus());
    await userEvent.click(dialog.getByRole('button', { name: m.access_revoke() }));
    await expect(canvas.getByRole('button', { name: m.access_retry_operation() })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.access_retry_operation() }));
    await expect(canvas.getByText(m.access_saved())).toBeVisible();
    await expect(canvas.getByText(m.access_empty())).toBeVisible();
  },
};
export const Refused: Story = {
  args: { scenario: 'refused' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.access_add_grant() }));
    await chooseValue(canvas.getByLabelText(m.access_recipient()), m.access_active_accounts());
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_title() }));
    await userEvent.click(canvas.getByRole('button', { name: m.access_review_confirm() }));
    await expect(canvas.getByText(m.access_refused()).closest('[role=status]')).toBeVisible();
    await expect(canvas.getByText('Aki')).toBeVisible();
  },
};
export const Empty: Story = { args: { scenario: 'empty' } };
export const Denied: Story = { args: { status: 'denied' } };
export const Preparing: Story = { args: { status: 'preparing' } };
export const Unavailable: Story = { args: { status: 'unavailable' } };
export const Loading: Story = { args: { status: 'loading' } };
export const RealmGuard: Story = {
  args: { scenario: 'realm' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole('heading', {
      level: 3,
      name: m.access_realm_members(),
    });
    const row = within(title.closest('li')!);
    await expect(title).toBeVisible();
    await expect(row.getByText(m.access_role_member())).toBeVisible();
    await expect(row.getAllByRole('heading')).toHaveLength(1);
    await expect(row.queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
    await inspectIdentity(title.closest('li')!, snapshot.resource.id);
    await expect(row.queryByRole('link')).toBeNull();
    await expect(canvas.getByText(m.access_realm_guard())).toBeVisible();
  },
};

export const Scheduled: Story = {
  args: { scenario: 'scheduled' },
  play: async ({ canvasElement }) => {
    const row = within(within(canvasElement).getByRole('heading', { level: 3, name: 'Aki' }).closest('li')!);
    await expect(row.getByText(m.access_scheduled())).toBeVisible();
    await expect(row.getByText(m.access_direct_action())).toBeVisible();
    await expect(row.getByText(m.access_permission_read())).toBeVisible();
    await expect(
      row.getByText(
        m.access_no_end({
          start: new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
            new Date('2030-12-01T00:00:00.000Z'),
          ),
        }),
      ),
    ).toBeVisible();
    await expect(row.queryByRole('link')).toBeNull();
  },
};

export const DeletedAndUnknown: Story = {
  args: { scenario: 'deleted-unknown' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole('heading', { level: 3 }).map((title) => title.closest('li')!);
    await expect(rows).toHaveLength(2);
    const deleted = within(rows[0]!);
    await expect(deleted.getByRole('heading', { level: 3, name: m.access_deleted_account() })).toBeVisible();
    await expect(deleted.getByText(m.access_deleted_account(), { selector: 'p' })).toBeVisible();
    await expect(deleted.queryByText('Aki')).toBeNull();
    await expect(deleted.queryByText('@aki')).toBeNull();
    await expect(within(rows[1]!).getByRole('heading', { level: 3, name: m.access_unknown_account() })).toBeVisible();
    await expect(within(rows[1]!).queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
    await inspectIdentity(rows[1]!, '0192f3a0-6c1e-7b2a-a001-000200000099');
    for (const row of rows) {
      await expect(within(row).getAllByRole('heading')).toHaveLength(1);
      await expect(within(row).queryByRole('link')).toBeNull();
    }
  },
};

export const OrganizationGroups: Story = {
  args: { scenario: 'organization' },
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement)
      .getAllByRole('heading', { level: 3 })
      .map((title) => title.closest('li')!);
    await expect(rows).toHaveLength(2);
    for (const [index, qualification] of [m.access_org_owners(), m.access_org_members()].entries()) {
      const row = within(rows[index]!);
      await expect(row.getByRole('heading', { level: 3, name: `Aki · ${qualification}` })).toBeVisible();
      await expect(row.queryByRole('link')).toBeNull();
      await expect(row.getByRole('button', { name: m.access_grant_actions() })).toBeEnabled();
    }
  },
};

async function inspectIdentity(element: HTMLElement, id: string) {
  const details = await openResourceDetails(element, m.access_identity_details());
  await waitFor(() => expect(details.getByText(m.access_identity_subject_id())).toBeVisible());
  const reference = details.getByRole('button', {
    name: (label) => label.startsWith(m.resource_id_copy()) && label.endsWith(id),
  });
  await expect(reference).toBeVisible();
  await expect(reference.scrollWidth).toBeLessThanOrEqual(reference.clientWidth + 1);
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(reference).not.toBeInTheDocument());
  // On phones the details dialog returns to the grant action sheet.
  if (
    screen.queryByRole('dialog', { name: (label) => label.startsWith(m.access_grant_actions()) }) ||
    screen.queryByRole('dialog', { name: (label) => label.startsWith(m.report_more()) })
  ) {
    await userEvent.keyboard('{Escape}');
  }
  await waitFor(() =>
    expect(screen.queryByText(m.access_identity_details(), { selector: '[data-slot="menu-entry-label"]' })).toBeNull(),
  );
  await waitFor(() => expect(within(element).getByRole('heading', { level: 3 })).toBeVisible());
}
export const DelegatedAccess: Story = {
  args: { scenario: 'delegated' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: m.library_following_kind_collection() })).toBeVisible();
    await expect(canvas.getByText(m.access_acting_as({ name: 'Mira' }))).toBeVisible();
    await expect(canvas.getByText(m.access_delegated_by({ name: m.access_unknown_account() }))).toBeVisible();
    const section = canvas.getByRole('region', { name: m.access_resource() });
    const details = await openResourceDetails(section, m.access_identity_details());
    await expect(details.getByText(m.access_identity_principal_id())).toBeVisible();
    await expect(details.getByText('0192f3a0-6c1e-7b2a-a001-000200000099')).toBeVisible();
  },
};
async function longIdentities({ canvasElement }: { canvasElement: HTMLElement }) {
  const rows = within(canvasElement)
    .getAllByRole('heading', { level: 3 })
    .map((title) => title.closest('li')!);
  await expect(rows).toHaveLength(20);
  for (const [index, row] of rows.entries()) {
    const title = within(row).getByRole('heading', { level: 3 });
    await expect(title).toHaveTextContent('読書会 · Cercle de lecture · 독서 모임');
    await expect(getComputedStyle(title).getPropertyValue('-webkit-line-clamp')).toBe('none');
    await expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth + 1);
    const id = `0192f3a0-6c1e-7b2a-a001-${String(300000000 + index).padStart(12, '0')}`;
    await inspectIdentity(row, id);
  }
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
}
export const LongIdentities: Story = {
  args: { scenario: 'long' },
  play: longIdentities,
};

export const GenericResource: Story = {
  args: { scenario: 'generic' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: m.access_resource() })).toBeVisible();
    const section = canvas.getByRole('region', { name: m.access_resource() });
    const details = await openResourceDetails(section, m.access_identity_details());
    const type = details.getByText(/^illustrative\.unrecognized_resource_type_/, { selector: 'dd' });
    await expect(type).toHaveClass('select-all', 'break-all');
    await expect(type.scrollWidth).toBeLessThanOrEqual(type.clientWidth + 1);
  },
};
export const ReloadUnavailable: Story = {
  args: { status: 'unavailable', scenario: 'reload' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.access_unavailable())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.access_retry_page() }));
    await expect(canvas.getByRole('heading', { level: 3, name: 'Aki' })).toBeVisible();
  },
};
export const RetiredAccess: Story = {
  args: { scenario: 'retired' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.access_reload() }));
    await expect(canvas.queryByRole('heading', { level: 3 })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
    await expect(canvas.queryByText(snapshot.resource.id)).toBeNull();
  },
};

// Route through the real Community workspace, grant reader and departure guard. Only HTTP evidence is illustrative.
let finishRefresh: (() => void) | undefined;
let pauseRefresh = false;
function realmGrants() {
  const owner = { ...snapshot.identities[0]!, id: realmSettingsOwnerId };
  const reader = snapshot.identities[1]!;
  const role = 'community.realm.owner';
  const actions = ['realm:manage', 'realm:read', 'access:grant', 'thread:classify'];
  const page: AccessSnapshot = {
    ...structuredClone(snapshot),
    resource: { type: 'community.realm', id: interfaceRealmId, route: 0 },
    authority: { ...snapshot.authority, accountId: realmSettingsOwnerId },
    identities: [owner, reader],
    actions,
    roles: [{ id: role, actions, delegable: true }],
    grants: [
      { ...snapshot.grants[0]!, kind: 'role', subject: { kind: 'account', id: owner.id }, role, actions },
      {
        ...snapshot.grants[0]!,
        actions: ['realm:read'],
        state: 'scheduled',
        startsAt: '2030-02-01T00:00:00.000Z',
        valid: '["2030-02-01 00:00:00+00",)',
      },
      {
        ...snapshot.grants[0]!,
        kind: 'role',
        role: 'community.realm.member',
        subject: { kind: 'realm', id: interfaceRealmId, role: 'member' },
        actions: ['realm:participate'],
        manageable: false,
      },
    ],
  };
  return connectGrants(page, () => {
    finishRefresh?.();
    finishRefresh = undefined;
    pauseRefresh = false;
  });
}
export const CommunityReviewAndReturn: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={realmSettingsOwnerId}
      credentialMode="session"
      path={`/realms/${interfaceRealmId}/manage?section=community`}
      prepareFixture={realmGrants}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const entry = await canvas.findByRole('link', { name: m.access_heading() });
    await userEvent.click(entry);
    await canvas.findByRole('heading', { level: 1, name: m.access_heading() });
    const page = within(canvas.getByRole('main'));
    const back = page.getByRole('link', { name: `${m.rw_realm_manage()} · ${m.rw_realm_community()}` });
    await expect(back).toHaveAttribute('href', `/${getLocale()}/realms/${interfaceRealmId}/manage?section=community`);
    const permissions = page.getByRole('button', { name: m.rw_access_authority() });
    await userEvent.click(permissions);
    const authority = await screen.findByRole('dialog', { name: m.rw_access_authority() });
    await waitFor(() => expect(within(authority).getByText('access:grant')).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(permissions).toHaveFocus());
    const filter = await canvas.findByRole('searchbox', { name: m.rw_access_filter_grants() });
    await userEvent.type(filter, 'realm:participate{Enter}');
    await expect(page.getByRole('heading', { name: m.access_realm_members() })).toBeVisible();
    await expect(page.getByText(m.rw_access_view_only())).toBeVisible();
    await expect(page.queryByRole('button', { name: m.access_grant_actions() })).toBeNull();
    await userEvent.clear(filter);
    await userEvent.type(filter, '{Enter}');
    const reload = page.getByRole('button', { name: m.access_reload() });
    pauseRefresh = true;
    await userEvent.click(reload);
    await waitFor(() => expect(finishRefresh).toBeDefined());
    await expect(reload).toHaveFocus();
    await expect(page.getByText(m.access_scheduled())).toBeVisible();
    finishRefresh!();
    await waitFor(() => expect(reload).toHaveAttribute('aria-disabled', 'false'));
    const owner = within(page.getByRole('heading', { level: 3, name: 'Mira' }).closest('li')!);
    const actions = owner.getByRole('button', { name: m.access_grant_actions() });
    await userEvent.click(actions);
    await userEvent.click(await findGrantAction(m.access_revoke()));
    const dialog = within(await screen.findByRole('alertdialog'));
    await waitFor(() => expect(dialog.getByText(m.rw_access_last_owner())).toBeVisible());
    await waitFor(() => expect(dialog.getByRole('button', { name: m.access_cancel() })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(
      () => {
        const currentOwner = page.getByRole('heading', { level: 3, name: 'Mira' }).closest('li')!;
        expect(within(currentOwner).getByRole('button', { name: m.access_grant_actions() })).toHaveFocus();
      },
      { timeout: 4000 },
    );
    await userEvent.click(page.getByRole('button', { name: m.access_add_grant() }));
    await expect(page.getByRole('heading', { name: m.access_add_grant() })).toHaveFocus();
    await userEvent.type(page.getByLabelText(m.access_handle()), 'aki');
    await userEvent.click(back);
    const departure = within(await screen.findByRole('alertdialog'));
    await userEvent.click(departure.getByRole('button', { name: m.thread_authoring_stay() }));
    await expect(page.getByLabelText(m.access_handle())).toHaveValue('aki');
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    await userEvent.click(back);
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: m.thread_authoring_leave() }),
    );
    await expect(await canvas.findByRole('heading', { level: 1, name: m.rw_realm_community() })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: m.access_heading() })).toBeVisible();
  },
};

export const GrantAndRevokeFiling: Story = {
  ...CommunityReviewAndReturn,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.access_heading() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.access_add_grant() }));
    const editor = within(await canvas.findByRole('form', { name: m.access_add_grant() }));
    const permission = editor.getByLabelText(m.access_action());
    await expect(permission).toHaveTextContent(m.access_choose());
    await userEvent.type(editor.getByLabelText(m.access_handle()), 'aki');
    await userEvent.click(editor.getByRole('button', { name: m.access_find_account() }));
    await expect(await editor.findByText('Aki (@aki)')).toBeVisible();
    await chooseValue(permission, /thread:classify/);
    await expect(editor.getByText(m.access_permission_thread_classify_effect())).toBeVisible();
    await userEvent.click(editor.getByRole('button', { name: m.access_review_title() }));
    const review = within(await canvas.findByRole('region', { name: m.access_review_title() }));
    await expect(review.getByText(m.access_permission_thread_classify_effect())).toBeVisible();
    await expect(review.queryByText(m.access_permission_manage())).toBeNull();
    await userEvent.click(review.getByRole('button', { name: m.access_review_confirm() }));
    const filingGrant = () =>
      canvas
        .queryAllByRole('heading', { level: 3, name: 'Aki' })
        .map((heading) => within(heading.closest('li')!))
        .find((grant) => grant.queryByText(m.access_permission_thread_classify()));
    await waitFor(() => expect(filingGrant()).toBeDefined());
    const row = filingGrant()!;
    await userEvent.click(row.getByRole('button', { name: m.access_grant_actions() }));
    await userEvent.click(await findGrantAction(m.access_revoke()));
    const dialog = within(await screen.findByRole('alertdialog'));
    await waitFor(() => expect(dialog.getByRole('button', { name: m.access_cancel() })).toHaveFocus());
    await waitFor(() => expect(dialog.getByText(m.access_permission_thread_classify())).toBeVisible());
    await userEvent.click(dialog.getByRole('button', { name: m.access_revoke() }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(canvas.getAllByRole('heading', { level: 3, name: 'Aki' })).toHaveLength(1));
    await expect(filingGrant()).toBeUndefined();
    await expect(canvas.getByText(m.access_scheduled())).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: `${m.rw_realm_manage()} · ${m.rw_realm_community()}` }));
    await expect(await canvas.findByRole('heading', { level: 1, name: m.rw_realm_community() })).toBeVisible();
  },
};
