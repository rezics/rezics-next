import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { findGrantAction } from './grant-action';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { ResourceAccessPage } from '../../../accounts/resource-access/page';
import { transferOwner, realmOwnerRole } from '../../../accounts/resource-access/owner-transfer.ts';
import type { AccessSnapshot, AccessState } from '../../../accounts/resource-access/model';
import type { AccessIO } from '../../../accounts/resource-access/data';
import { m } from '../../../paraglide/messages.js';
import { snapshot, managerId, readerId } from './fixtures';

/** Presentation-only HTTP responses exercise the real local transport, never simulate native proof. */
function Example({
  scenario = 'current',
}: {
  scenario?: 'current' | 'lost' | 'denied' | 'long' | 'unresolved' | 'deleted';
}) {
  const [setup] = useState(() => {
    const actions = ['realm:read', 'realm:manage', 'access:grant'];
    const page: AccessSnapshot = {
      ...structuredClone(snapshot),
      resource: { ...snapshot.resource, type: 'community.realm' },
      actions,
      roles: [{ id: realmOwnerRole, actions, delegable: true }],
      grants: [
        {
          ...snapshot.grants[0]!,
          kind: 'role',
          role: realmOwnerRole,
          subject: { kind: 'account', id: managerId },
          actions,
        },
      ],
    };
    if (scenario === 'long') {
      const source = page.identities[0]!;
      const recipient = page.identities[1]!;
      if (source.state !== 'active' || recipient.state !== 'active')
        throw new Error('Expected active illustrative identities');
      page.identities[0] = { ...source, displayName: 'Mira · 管理者 · ' + 'Responsable de la communauté '.repeat(8) };
      page.identities[1] = { ...recipient, displayName: 'Aki · 新しい所有者 · ' + '독서 모임 관리자 '.repeat(12) };
    }
    if (scenario === 'unresolved') page.identities = page.identities.filter((item) => item.id !== managerId);
    if (scenario === 'deleted') page.identities[0] = { id: managerId, kind: 'actor', state: 'deleted' };
    const initial: AccessState = { status: 'ready', page: structuredClone(page) };
    let denied = false;
    const receipts = new Map<string, unknown>();
    const read = async (): Promise<AccessState> =>
      denied ? { status: 'denied' } : { status: 'ready', page: structuredClone(page) };
    const io: AccessIO = {
      read,
      save: async () => ({ status: 'refused' }),
      lookup: async () => page.identities.find((identity) => identity.id === readerId) ?? null,
      transfer: (input) =>
        transferOwner('https://kernel.invalid', 'Bearer story', input, read, (async (_url, init) => {
          if (scenario === 'denied') {
            denied = true;
            return Response.json({ type: 'forbidden' }, { status: 403 });
          }
          const key = new Headers(init?.headers).get('idempotency-key')!;
          if (receipts.has(key)) return Response.json(receipts.get(key));
          page.grants = [{ ...page.grants[0]!, subject: { kind: 'account', id: readerId }, valid: '[2026-10-31,)' }];
          const receipt = {
            roleGrant: {
              resource: input.resource,
              subject: { kind: 'account', id: readerId },
              role: realmOwnerRole,
              valid: page.grants[0]!.valid,
            },
          };
          receipts.set(key, receipt);
          if (scenario === 'lost') throw new Error('Response lost after effect');
          return Response.json(receipt);
        }) as typeof fetch),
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
  title: 'Account/Account Access/Resource Access Ownership',
  id: 'pages-account-resource-access-ownership',
  component: Example,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
async function openTransferReview(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.access_grant_actions() }));
  await userEvent.click(await findGrantAction(m.access_transfer_owner()));
  const editor = within(await canvas.findByRole('region', { name: m.access_transfer_owner() }));
  const transfer = editor.getByRole('button', { name: m.access_transfer_owner() });
  await expect(transfer).toBeDisabled();
  await userEvent.type(editor.getByLabelText(m.access_handle()), 'aki{Enter}');
  await waitFor(() => expect(transfer).toBeEnabled());
  await userEvent.click(transfer);
  const element = await screen.findByRole('alertdialog', { name: m.access_transfer_owner() });
  const dialog = within(element);
  await waitFor(() => expect(dialog.getByRole('button', { name: m.access_cancel() })).toHaveFocus());
  await expect(dialog.getByText(m.access_identity_details(), { selector: 'summary' }).closest('details')!.open).toBe(
    false,
  );
  await expect(dialog.getByText(readerId, { selector: 'code' })).not.toBeVisible();
  return element;
}

async function confirm(canvasElement: HTMLElement) {
  const dialog = within(await openTransferReview(canvasElement));
  const decision = m.access_transfer_confirm({ source: 'Mira (@mira)', recipient: 'Aki (@aki)' });
  await expect(dialog.getByText(decision, { exact: false })).toBeVisible();
  await userEvent.click(dialog.getByRole('button', { name: m.access_transfer_owner() }));
}
export const TransferOwnership: Story = {
  play: async ({ canvasElement }) => {
    await confirm(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent(m.access_saved()));
    await expect(await canvas.findByRole('heading', { level: 3, name: 'Aki' })).toBeVisible();
    await expect(canvas.queryByRole('heading', { level: 3, name: 'Mira' })).toBeNull();
  },
};
export const LostResponse: Story = {
  args: { scenario: 'lost' },
  play: async ({ canvasElement }) => {
    await confirm(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent(m.access_uncertain()));
    await userEvent.click(canvas.getByRole('button', { name: m.access_retry_operation() }));
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent(m.access_saved()));
  },
};
export const AuthorityLost: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    await confirm(canvasElement);
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.access_denied())).toBeVisible();
    await expect(canvas.queryByText('Mira', { exact: true })).not.toBeInTheDocument();
    await expect(canvas.queryByText(m.access_acting_as({ name: 'Mira' }))).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.access_grant_actions() })).not.toBeInTheDocument();
  },
};

// Illustrative current review, not a native transfer or a recorded capture.
async function review({ canvasElement }: { canvasElement: HTMLElement }) {
  const element = await openTransferReview(canvasElement);
  const dialog = within(element);
  const toggle = dialog.getByText(m.access_identity_details(), { selector: 'summary' });
  await userEvent.click(toggle);
  await expect(dialog.getByText(m.access_identity_resource_id())).toBeVisible();
  for (const value of [
    snapshot.resource.id,
    'community.realm',
    String(snapshot.resource.route),
    managerId,
    readerId,
    snapshot.grants[0]!.valid,
  ]) {
    const entry = dialog.getAllByText(value, { exact: true, selector: 'dd, code' })[0]!;
    const exact = entry.closest('button') ?? entry;
    await expect(exact).toBeVisible();
    await expect(exact.closest('details')!.open).toBe(true);
    await expect(exact.scrollWidth).toBeLessThanOrEqual(exact.clientWidth + 1);
    exact.focus();
    await expect(exact).toHaveFocus();
  }
  await userEvent.click(toggle);
  await expect(dialog.getByText((text) => text.includes(m.access_transfer_responsibility()))).toBeVisible();
  await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
}
export const CurrentTransferReview: Story = { play: review };
export const LongTransferReview: Story = {
  args: { scenario: 'long' },
  play: review,
};

export const UnresolvedOwnerReview: Story = { args: { scenario: 'unresolved' }, play: review };
export const DeletedOwnerReview: Story = { args: { scenario: 'deleted' }, play: review };
