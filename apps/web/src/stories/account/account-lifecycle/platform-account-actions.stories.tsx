import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { AccountLifecyclePage } from '../../../accounts/lifecycle-controls/page';
import type { Intent, Outcome, Page } from '../../../accounts/lifecycle-controls/data';
import { m } from '../../../paraglide/messages.js';

// Illustrative responses exercise presentation and local recovery, not installed native capability.
const ready: Extract<Page, { status: 'ready' }> = {
  status: 'ready',
  account: {
    id: '01a1a000-0000-7000-8000-000000000101',
    kind: 'actor',
    displayName: 'Avery Reader',
    handle: 'avery',
  },
  offered: ['suspend'],
  currentState: 'active',
};
const privateReason = '  Private review reason\nKeep this exact wording.  ';
const receiptId = '01a1a000-0000-7000-8000-000000000102';
const meta = {
  title: 'Account/Account Lifecycle/Platform Account Actions',
  id: 'pages-account-lifecycle',
  component: AccountLifecyclePage,
  parameters: {
    layout: 'padded',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
  args: {
    initial: ready,
    io: {
      read: fn(async (): Promise<Page> => ready),
      change: fn(async (_intent: Intent): Promise<Outcome> => ({ status: 'refused', current: ready })),
    },
  },
} satisfies Meta<typeof AccountLifecyclePage>;
export default meta;
type Story = StoryObj<typeof meta>;

async function review(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.type(canvas.getByLabelText(m.lifecycle_reason()), privateReason);
  await userEvent.click(canvas.getByRole('button', { name: m.lifecycle_review() }));
  const confirmation = within(canvas.getByRole('region', { name: m.lifecycle_confirmation() }));
  await expect(confirmation.getByRole('heading', { name: m.lifecycle_confirmation() })).toHaveFocus();
  await expect(confirmation.getByText('Avery Reader')).toBeVisible();
  await expect(confirmation.getByText('@avery')).toBeVisible();
  await expect(confirmation.getByText(m.lifecycle_reason()).nextElementSibling).toHaveTextContent(
    /Private review reason/,
  );
  expect(confirmation.getByText(m.lifecycle_reason()).nextElementSibling?.textContent).toBe(privateReason);
  await expect(confirmation.queryByText(ready.account.id)).toBeNull();
  const details = await openResourceDetails(
    canvas.getByRole('region', { name: m.lifecycle_confirmation() }),
    m.lifecycle_identity_details(),
  );
  await expect(details.getByText(m.lifecycle_account_id())).toBeVisible();
  await expect(details.getByText(ready.account.id)).toBeVisible();
  await userEvent.keyboard('{Escape}');
  return { canvas, confirmation };
}

export const ReviewConfirmation: Story = {
  play: async ({ canvasElement, args }) => {
    const { canvas, confirmation } = await review(canvasElement);
    await expect(confirmation.getByText(m.lifecycle_suspend())).toBeVisible();
    await expect(confirmation.getByText(m.lifecycle_suspend_effect())).toBeVisible();
    expect(args.io.change).not.toHaveBeenCalled();
    await userEvent.click(confirmation.getByRole('button', { name: m.lifecycle_cancel() }));
    await expect(canvas.getByLabelText(m.lifecycle_reason())).toHaveValue(privateReason);
    await expect(canvas.getByLabelText(m.lifecycle_reason())).toHaveFocus();
    await expect(canvas.getByRole('button', { name: m.lifecycle_review() })).toBeEnabled();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('heading', { name: m.lifecycle_confirmation() })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByLabelText(m.lifecycle_reason())).toHaveFocus();
    await expect(canvas.getByLabelText(m.lifecycle_reason())).toHaveValue(privateReason);
    expect(args.io.change).not.toHaveBeenCalled();
  },
};
export const ReviewReinstatement: Story = {
  args: { initial: { ...ready, offered: ['reinstate'], currentState: 'suspended' } },
  play: async ({ canvasElement }) => {
    const { confirmation } = await review(canvasElement);
    await expect(confirmation.getByText(m.lifecycle_reinstate())).toBeVisible();
    await expect(confirmation.getByText(m.lifecycle_reinstate_effect())).toBeVisible();
  },
};
export const RecordedRequest: Story = {
  args: {
    io: {
      read: fn(async (): Promise<Page> => ({ status: 'missing' })).mockResolvedValueOnce({ status: 'unavailable' }),
      change: fn(async (_intent: Intent): Promise<Outcome> => ({
        status: 'recorded',
        receiptId,
        current: { ...ready, currentState: 'suspended', offered: [] },
        effects: {
          state: 'pending',
          sessionRevocation: 'unknown',
          sessionRevocationAuthorization: 'recorded',
          accountAgentSynchronization: 'unknown',
          operator: 'pending',
          inspectedPages: 1,
          terminalSubjects: 0,
        },
      })),
    },
  },
  play: async ({ canvasElement, args }) => {
    const { canvas, confirmation } = await review(canvasElement);
    await userEvent.click(confirmation.getByRole('button', { name: m.lifecycle_confirm() }));
    await expect(await canvas.findByText(m.lifecycle_recorded())).toBeVisible();
    await expect(canvas.getByText(m.lifecycle_pending())).toBeVisible();
    await expect(confirmation.getByRole('heading', { name: m.rwaccountstop_request() })).toBeVisible();
    await expect(canvas.getByText(m.rwaccountstop_suspended())).toBeVisible();
    await expect(canvas.queryByText(m.lifecycle_state_unavailable())).toBeNull();
    await expect(confirmation.getByText(m.lifecycle_locked())).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.lifecycle_confirm() })).toBeNull();
    expect(canvas.queryByRole('button', { name: m.lifecycle_retry_same() })).toBeNull();
    const details = await openResourceDetails(canvasElement, m.lifecycle_operation_details());
    await expect(details.getByText(receiptId)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(canvas.getByRole('button', { name: m.lifecycle_read_current() }));
    await expect(await canvas.findByText(m.lifecycle_unavailable())).toBeVisible();
    expect(canvas.queryByText(m.rwaccountstop_suspended())).toBeNull();
    await expect(canvas.getByText(m.lifecycle_recorded())).toBeVisible();
    await expect(confirmation.getByText('Avery Reader')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.lifecycle_read_current() }));
    await expect(await canvas.findByText(m.lifecycle_missing())).toBeVisible();
    expect(canvas.queryByText(receiptId)).toBeNull();
    expect(canvas.queryByText(m.rwaccountstop_request())).toBeNull();
    expect(args.io.change).toHaveBeenCalledTimes(1);
  },
};
export const UnknownResponse: Story = {
  args: {
    io: {
      read: fn(async (): Promise<Page> => ({
        ...ready,
        account: { ...ready.account, displayName: 'Avery Renamed', handle: 'avery-new' },
      })),
      change: fn(async (_intent: Intent): Promise<Outcome> => ({
        status: 'denied',
        current: { status: 'denied' },
      })).mockResolvedValueOnce({ status: 'uncertain', current: { status: 'unavailable' } }),
    },
  },
  play: async ({ canvasElement, args }) => {
    const { canvas, confirmation } = await review(canvasElement);
    await userEvent.click(confirmation.getByRole('button', { name: m.lifecycle_confirm() }));
    await expect(await canvas.findByText(m.lifecycle_uncertain())).toBeVisible();
    const retry = canvas.getByRole('button', { name: m.lifecycle_retry_same() });
    await expect(retry).toBeDisabled();
    expect(args.io.change).toHaveBeenCalledTimes(1);
    expect(canvas.queryByRole('button', { name: m.lifecycle_review() })).toBeNull();
    expect(canvas.queryByRole('button', { name: m.lifecycle_cancel() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.lifecycle_read_current() }));
    await expect(await canvas.findByText('Avery Renamed')).toBeVisible();
    const status = canvas.getByRole('group', { name: m.rwaccountstop_current() });
    await userEvent.click(canvas.getByRole('button', { name: m.rwaccountstop_current() }));
    await expect(status).toHaveFocus();
    await expect(status).toHaveTextContent(m.rwaccountstop_active());
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.lifecycle_read_current() })).toHaveFocus();
    await expect(canvas.getByText(m.lifecycle_uncertain())).toBeVisible();
    expect(args.io.change).toHaveBeenCalledTimes(1);
    await expect(confirmation.getByText('Avery Reader')).toBeVisible();
    await expect(confirmation.getByText('@avery')).toBeVisible();
    expect(confirmation.queryByText('Avery Renamed')).toBeNull();
    await expect(retry).toBeEnabled();
    expect(args.io.read).toHaveBeenCalledTimes(1);
    await userEvent.click(retry);
    await waitFor(() => expect(args.io.change).toHaveBeenCalledTimes(2));
    const calls = (args.io.change as ReturnType<typeof fn>).mock.calls;
    expect(calls[1]![0]).toBe(calls[0]![0]);
    expect(calls[0]![0]).toMatchObject({ accountId: ready.account.id, action: 'suspend', reason: privateReason });
    // A later denial withdraws the private review without settling the original lost response.
    await expect(await canvas.findByText(m.lifecycle_denied())).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.lifecycle_review() })).toBeNull();
    expect(canvas.queryByRole('button', { name: m.lifecycle_cancel() })).toBeNull();
    expect(canvas.queryByText('Avery Reader')).toBeNull();
    expect(canvas.queryByText('Avery Renamed')).toBeNull();
    expect(canvas.queryByText(ready.account.id)).toBeNull();
    expect(canvas.queryByRole('button', { name: m.lifecycle_retry_same() })).toBeNull();
    expect(canvas.queryByText(m.rwaccountstop_request())).toBeNull();
    expect(canvas.queryByText(m.lifecycle_not_applied())).toBeNull();
    expect(args.io.change).toHaveBeenCalledTimes(2);
  },
};
export const RequestNotApplied: Story = {
  args: {
    io: {
      read: fn(async (): Promise<Page> => ready),
      change: fn(async (_intent: Intent): Promise<Outcome> => ({ status: 'conflict', current: ready })),
    },
  },
  play: async ({ canvasElement }) => {
    const { canvas, confirmation } = await review(canvasElement);
    await userEvent.click(confirmation.getByRole('button', { name: m.lifecycle_confirm() }));
    await expect(await canvas.findByRole('heading', { name: m.lifecycle_not_applied() })).toBeVisible();
    await expect(canvas.getByText(m.lifecycle_conflict())).toBeVisible();
    await expect(canvas.getByLabelText(m.lifecycle_reason())).toHaveValue(privateReason);
    await expect(canvas.getByRole('button', { name: m.lifecycle_review() })).toBeEnabled();
    expect(canvas.queryByRole('region', { name: m.lifecycle_confirmation() })).toBeNull();
  },
};
export const PendingEffects: Story = {
  args: {
    io: {
      read: fn(async (): Promise<Page> => ready),
      change: fn(async (_intent: Intent): Promise<Outcome> => ({ status: 'pending', current: ready })),
    },
  },
  play: async ({ canvasElement }) => {
    const { canvas, confirmation } = await review(canvasElement);
    await userEvent.click(confirmation.getByRole('button', { name: m.lifecycle_confirm() }));
    await expect(await canvas.findByText(m.lifecycle_pending())).toBeVisible();
    await expect(confirmation.getByText(m.lifecycle_locked())).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.lifecycle_retry_same() })).toBeNull();
  },
};
export const HandleOnly: Story = { args: { initial: { ...ready, account: { ...ready.account, displayName: null } } } };
export const NameUnavailable: Story = {
  args: { initial: { ...ready, account: { ...ready.account, displayName: null, handle: null } } },
};
export const NoAdvertisedAction: Story = {
  args: { initial: { ...ready, currentState: 'pending', offered: [] } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.rwaccountstop_pending())).toBeVisible();
    await expect(canvas.getByText(m.lifecycle_capability_unavailable())).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.lifecycle_review() })).toBeNull();
    expect(canvas.queryByRole('button', { name: m.lifecycle_confirm() })).toBeNull();
    expect(args.io.change).not.toHaveBeenCalled();
  },
};
export const MissingTarget: Story = { args: { initial: { status: 'missing' } } };
export const DeniedTarget: Story = { args: { initial: { status: 'denied' } } };
export const Unavailable: Story = { args: { initial: { status: 'unavailable' } } };
