import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { addressedRealmQuery } from '../../../community/realm-queries';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  interfaceRealmTitle,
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

const coordinates = '?view=home#main-content';
const namedPath = visit.path + coordinates;
const idPath = `/realms/${interfaceRealmId}${coordinates}`;
const guest = { visitor: 'Signed Out' } as const;
const reassigned = () =>
  prepareRealmHomeRecovery({ title: interfaceRealmTitle, failNext: null, address: 'reassigned' });
const closed = () => prepareRealmHomeRecovery({ title, failNext: null, address: 'closed' });

function conflictingAddress(reader: typeof guest | typeof visit): Story {
  return {
    render: () => <PageStory {...reader} path={idPath} prepareFixture={reassigned} onReady={observe} />,
    play: async ({ canvas }) => {
      const main = within(await canvas.findByRole('main'));
      const member = reader.visitor === 'Signed In';
      await expect(await main.findByRole('button', { name: member ? m.realm_joined() : m.realm_join() })).toBeVisible();
      const group = within(main.getByRole('region', { name: interfaceRealmTitle }));
      await expect(group.getByText(m.realm_place_id({ id: interfaceRealmId }))).toBeVisible();
      await expect(main.queryByText(`r/${interfaceRealmAddress}`)).toBeNull();
      await expect(main.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
      await expect(active?.router.state.location.publicHref).toBe(`/${getLocale()}${idPath}`);
      if (member)
        await expect(group.getByRole('link', { name: m.board_start_thread() })).toHaveAttribute(
          'href',
          expect.stringContaining(`/discussions/new/${interfaceRealmId}`),
        );
    },
  };
}

export const ConflictingAddress = conflictingAddress(guest);
export const MemberConflictingAddress = conflictingAddress(visit);

function platformClosed(reader: typeof guest | typeof visit): Story {
  return {
    render: () => <PageStory {...reader} path={namedPath} prepareFixture={closed} onReady={observe} />,
    play: async ({ canvas }) => {
      const main = within(await canvas.findByRole('main'));
      await expect(await main.findByRole('heading', { name: m.platform_closed_heading() })).toBeVisible();
      await expect(main.queryByRole('button', { name: m.status_retry() })).toBeNull();
      await expect(main.queryByRole('heading', { name: m.not_found_heading() })).toBeNull();
      await expect(main.queryByText(title)).toBeNull();
      await expect(main.queryByText(`r/${interfaceRealmAddress}`)).toBeNull();
      await expect(main.queryByRole('link', { name: interfaceThreadTitle })).toBeNull();
      await expect(active?.router.state.location.publicHref).toBe(`/${getLocale()}${namedPath}`);
    },
  };
}

export const PlatformClosed = platformClosed(guest);
export const SignedInPlatformClosed = platformClosed(visit);

export const RetryGuestHome: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory {...guest} path={namedPath} prepareFixture={home} onReady={observe} />,
  play: async ({ canvas }) => {
    const retry = await canvas.findByRole('button', { name: m.status_retry() });
    await expect(retry).toBeEnabled();
    await expect(canvas.queryByText(title)).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.realm_membership_retry() })).toBeNull();
    retry.focus();
    await userEvent.keyboard('{Enter}');
    const group = within(await canvas.findByRole('region', { name: title }));
    await expect(group.getByText(`r/${interfaceRealmAddress}`)).toBeVisible();
    await expect(group.getByRole('button', { name: m.realm_join() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    await expect(active?.router.state.location.publicHref).toBe(`/${getLocale()}${namedPath}`);
  },
};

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
