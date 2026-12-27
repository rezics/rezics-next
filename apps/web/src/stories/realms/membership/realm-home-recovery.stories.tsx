import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { addressedRealmQuery } from '../../../community/realm-queries';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  interfaceThreadTitle,
  participationAccountId,
  prepareRealmHomeRecovery,
} from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Realms/Membership/Reading during an outage',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const title = 'Readers Across Languages · Comparing translations of The Little Prince';
const visit = {
  visitor: 'Signed In',
  accountId: participationAccountId,
  path: `/realms/by-address/${interfaceRealmAddress}`,
  prepareSessionOnEntry: true,
} as const;
const personal = () => prepareRealmHomeRecovery({ title, failNext: 'personal' });
const home = () => prepareRealmHomeRecovery({ title, failNext: 'public' });

async function unavailable(canvasElement: HTMLElement) {
  const main = within(await within(canvasElement).findByRole('main'));
  const retry = await main.findByRole('button', { name: m.realm_membership_retry() });
  await expect(main.getByText(m.realm_membership_unavailable())).toBeVisible();
  const group = within(await main.findByRole('region', { name: title }));
  await expect(retry).toBeEnabled();
  await expect(group.getByRole('button', { name: m.realm_membership_retry() })).toBe(retry);
  await expect(group.getByText(`r/${interfaceRealmAddress}`)).toBeVisible();
  await expect(main.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
  await expect(main.queryByRole('link', { name: m.favorites_save() })).toBeNull();
  await expect(main.queryByRole('button', { name: m.realm_join() })).toBeNull();
  await expect(main.queryByRole('button', { name: m.realm_joined() })).toBeNull();
  await expect(main.queryByRole('link', { name: m.board_start_thread() })).toBeNull();
  await expect(main.queryByRole('link', { name: m.my_realms_contributions() })).toBeNull();
  return retry;
}

export const MembershipUnavailable: Story = {
  render: () => <PageStory {...visit} prepareFixture={personal} />,
  play: async ({ canvasElement }) => {
    await unavailable(canvasElement);
  },
};

export const HomeUnavailable: Story = {
  render: () => <PageStory {...visit} prepareFixture={home} />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: m.status_retry() })).toBeVisible();
    await expect(canvas.queryByText(title)).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.realm_membership_retry() })).toBeNull();
  },
};

const refresh: Parameters<typeof prepareRealmHomeRecovery>[0] = { title, failNext: null };
function member() {
  refresh.failNext = null;
  return prepareRealmHomeRecovery(refresh);
}

let active: PageStoryContext | undefined;
function observe(context: PageStoryContext) {
  active = context;
  return () => {
    if (active === context) active = undefined;
  };
}

export const CheckMembership: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory {...visit} prepareFixture={member} onReady={observe} />,
  play: async ({ canvasElement, canvas }) => {
    await canvas.findByRole('button', { name: m.realm_joined() });
    if (!active) throw new Error('Missing member visit');
    // A failed refresh must revoke the previous action set, even with cached member data.
    refresh.failNext = 'personal';
    const { queryKey } = addressedRealmQuery(interfaceRealmAddress, getLocale(), 'session');
    await active.queryClient.refetchQueries({ queryKey, exact: true });
    const retry = await unavailable(canvasElement);
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('button', { name: m.realm_joined() });
    const group = within(canvas.getByRole('region', { name: title }));
    await waitFor(() => expect(group.getByRole('region', { name: m.realm_membership_label() })).toHaveFocus());
    await expect(group.getByRole('button', { name: m.realm_joined() })).toBeVisible();
    await expect(group.getByRole('link', { name: m.board_start_thread() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/discussions/new/${interfaceRealmId}`),
    );
    await expect(group.getByRole('link', { name: m.my_realms_contributions() })).toHaveAttribute(
      'href',
      expect.stringContaining(`realm=${interfaceRealmId}`),
    );
  },
};
