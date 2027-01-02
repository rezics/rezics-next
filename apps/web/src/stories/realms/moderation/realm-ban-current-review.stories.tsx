import { visitedPageName } from '../../support/visited-page-name';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { RealmBansControl } from '../../../community/realm-bans-control';
import type { BanReadState, BanWriteInput, BanWriteResult, InstalledRealmBanPage } from '../../../community/realm-bans';
import { PatternStory } from '../../page';
import { AppShell } from '../../../shell/shell';
import { communityCurrentClaimStory } from '../claims/community-current-claim';

const realmId = '01a17a3b-70ea-712a-9ff7-81fc6a9381b6';
const accountId = '01a17a3b-70ea-712a-9ff7-81fc6a9381b7';
const moderatorId = '01a17a3b-70ea-712a-9ff7-81fc6a9381b8';
const identity = (id: string, handle: string): InstalledRealmBanPage['items'][number]['account'] => ({
  state: 'available',
  accountId: id,
  displayName: handle,
  handle,
  label: handle,
  destination: `/@${handle}`,
});
const episode = (id: string, erased = false): InstalledRealmBanPage['items'][number] => ({
  accountId: id,
  actor: erased ? null : moderatorId,
  reason: 'Exact selected episode',
  at: '2026-11-02T14:05:00Z',
  expiresAt: erased ? null : '2026-11-06T14:05:00.000Z',
  account: erased ? { state: 'concealed', accountId: id, label: 'Account', destination: null } : identity(id, 'river'),
  moderator: erased ? null : identity(moderatorId, 'moderator'),
  unban: {
    state: 'permitted',
    realmId,
    accountId: id,
    episode: id === accountId ? '01a17a3b-70ea-712a-9ff7-81fc6a938103' : '01a17a3b-70ea-712a-9ff7-81fc6a938104',
    observedAt: '2026-11-02T14:05:00Z',
    membershipRestored: false,
  },
  removal: { state: 'unavailable' },
});
const page: BanReadState = {
  state: 'ready',
  page: {
    items: [episode(accountId), episode('01a17a3b-70ea-712a-9ff7-81fc6a9381b9', true)],
    next: null,
    context: { state: 'available', realmTitle: 'Reading Realm' },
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
    selected: { state: 'not-requested' },
  },
};

const read = async () => page;
const write = async () => ({ ok: false as const, reason: 'unavailable' as const });
const meta = {
  title: 'Realms/Moderation/Banned Account Identity',
  id: 'patterns-community-realm-bans-current-identity-fallback',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        story:
          'Composed current bans disclose supported identities and destinations while retaining concealed and erased rows. Native advice is an observation; commands reauthorize.',
      },
    },
  },
  beforeEach: communityCurrentClaimStory,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const ErasedModeratorKeepsBanVisible: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmBansControl
          realmId={realmId}
          initial={{ ...page, page: { ...page.page, next: 'native-opaque-next' } }}
          ready
          read={windowRead}
          write={write}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('next') }));
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_refresh() }));
    await expect(canvas.getByRole('button', { name: visitedPageName('previous') })).toBeEnabled();
    await expect(canvas.getAllByText('Later window episode')[0]!).toBeVisible();
  },
};

export const UnavailableInspection: Story = {
  ...ErasedModeratorKeepsBanVisible,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(m.realm_bans_inspect_heading(), { selector: 'summary' }));
    await userEvent.type(
      canvas.getByRole('textbox', { name: m.realm_bans_inspect_account() }),
      '01a17a3b-70ea-712a-9ff7-81fc6a938199',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_inspect_action() }));
    await expect(await canvas.findByText(m.realm_bans_inspect_unavailable())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.realm_bans_inspect_retry() })).toBeEnabled();
  },
};

export const DeniedInspection: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmBansControl
          realmId={realmId}
          initial={page}
          ready
          read={read}
          write={write}
          inspect={async () => ({ state: 'forbidden' })}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(m.realm_bans_inspect_heading(), { selector: 'summary' }));
    await userEvent.type(
      canvas.getByRole('textbox', { name: m.realm_bans_inspect_account() }),
      '01a17a3b-70ea-712a-9ff7-81fc6a938199',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_inspect_action() }));
    await expect(canvas.getByText(m.realm_bans_forbidden())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.realm_bans_inspect_retry() })).toBeEnabled();
  },
};

/** Composed observations use the installed client shape; transport verification remains separate. */
export const CurrentSelectedEpisode: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmBansControl
          realmId={realmId}
          initial={page}
          ready
          read={read}
          write={write}
          inspect={async (input) => ({
            state: 'current',
            input,
            ban: episode(input.accountId),
          })}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(m.realm_bans_inspect_heading(), { selector: 'summary' }));
    await userEvent.type(
      canvas.getByRole('textbox', { name: m.realm_bans_inspect_account() }),
      '01a17a3b-70ea-712a-9ff7-81fc6a938199',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_inspect_action() }));
  },
};

export const SelectedAccountAbsent: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmBansControl
          realmId={realmId}
          initial={page}
          ready
          read={read}
          write={write}
          inspect={async (input) => ({ state: 'absent', input })}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(m.realm_bans_inspect_heading(), { selector: 'summary' }));
    await userEvent.type(
      canvas.getByRole('textbox', { name: m.realm_bans_inspect_account() }),
      '01a17a3b-70ea-712a-9ff7-81fc6a938199',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_inspect_action() }));
  },
};

export const SelectedEpisodeUnbanReview: Story = {
  ...CurrentSelectedEpisode,
  play: async (context) => {
    await CurrentSelectedEpisode.play!(context);
    const canvas = within(context.canvasElement);
    const actions = canvas.getAllByRole('button', { name: m.realm_bans_unban() });
    await userEvent.click(actions[0]!);
    await expect(canvas.getByRole('group', { name: m.realm_bans_unban_confirm() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.realm_bans_confirm() })).toBeEnabled();
  },
};

const windowRead = async (cursor?: string): Promise<BanReadState> => ({
  ...page,
  page: {
    ...page.page,
    next: cursor ? null : 'native-opaque-next',
    items: page.page.items.map((ban) => ({ ...ban, reason: cursor ? 'Later window episode' : 'First window episode' })),
  },
});

function IndependentUnbanRecovery() {
  const boundary = useMemo(() => {
    let original: BanWriteInput | null = null;
    let applied = false;
    return {
      read: async (_cursor?: string, selected?: string): Promise<BanReadState> => {
        if (applied) return { state: 'unavailable' };
        if (!selected) return page;
        return {
          state: 'ready',
          page: {
            ...page.page,
            items: page.page.items.filter((item) => item.accountId !== selected),
            selected: { state: 'absent', accountId: selected, account: identity(selected, 'river') },
          },
        };
      },
      write: async (input: BanWriteInput): Promise<BanWriteResult> => {
        if (!original) {
          original = input;
          return { ok: false, reason: 'unavailable' };
        }
        if (JSON.stringify(original) !== JSON.stringify(input)) throw new Error('The uncertain command changed');
        applied = true;
        return { ok: true, action: 'unban', accountId: input.accountId };
      },
    };
  }, []);
  return (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmBansControl realmId={realmId} initial={page} ready {...boundary} />
      </AppShell>
    </PatternStory>
  );
}
export const UncertainUnbanThenUnavailableList: Story = {
  render: () => <IndependentUnbanRecovery />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole('list', { name: m.realm_bans_current() });
    await userEvent.click(within(list).getAllByRole('button', { name: m.realm_bans_unban() })[0]!);
    const review = canvas.getByRole('group', { name: m.realm_bans_unban_confirm() });
    await userEvent.click(within(review).getByRole('button', { name: m.realm_bans_confirm() }));
    await expect(canvas.getByRole('button', { name: m.realm_bans_refresh() })).toBeDisabled();
    await expect(await canvas.findByText(m.my_realms_standing_label())).toBeVisible();
    await expect(canvas.getByText(m.realm_bans_inspect_absent())).toBeVisible();
    await expect(canvas.getByText(m.realm_bans_write_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('status', { name: m.realm_bans_details_lifted_heading() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_bans_retry() }));
    await expect(await canvas.findByRole('status', { name: m.realm_bans_details_lifted_heading() })).toBeVisible();
    await expect(await canvas.findByRole('button', { name: m.realm_bans_read_retry() })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: m.realm_bans_retry() })).toBeNull();
  },
};

export const SparseBanWindow: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmBansControl
          realmId={realmId}
          initial={{ ...page, page: { ...page.page, items: [], next: 'opaque-sparse-window' } }}
          ready
          read={read}
          write={write}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('list', { name: m.realm_bans_current() })).toBeVisible();
    await expect(canvas.queryByText(m.realm_bans_empty())).toBeNull();
    await expect(canvas.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
    await expect(canvas.queryByText(m.realm_bans_history_discarded())).toBeNull();
  },
};

export const LiftedBanReadback: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmBansControl
          realmId={realmId}
          ready
          initial={page}
          read={async (_, checked) =>
            checked === accountId
              ? {
                  state: 'ready',
                  page: {
                    ...page.page,
                    items: page.page.items.slice(1),
                    selected: { state: 'absent', accountId, account: identity(accountId, 'river') },
                  },
                }
              : { state: 'unavailable' }
          }
          write={async (input) => ({ ok: true, action: 'unban', accountId: input.accountId })}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole('list', { name: m.realm_bans_current() });
    await userEvent.click(within(list).getAllByRole('button', { name: m.realm_bans_unban() })[0]!);
    const review = canvas.getByRole('group', { name: m.realm_bans_unban_confirm() });
    await userEvent.click(within(review).getByRole('button', { name: m.realm_bans_confirm() }));
    const receipt = within(await canvas.findByRole('status', { name: m.realm_bans_details_lifted_heading() }));
    await expect(await receipt.findByText(m.realm_bans_inspect_absent())).toBeVisible();
    await expect(
      canvas.getByText(m.realm_bans_inspect_heading(), { selector: 'summary' }).parentElement,
    ).not.toHaveAttribute('open');
  },
};

export const ChangedBan: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmBansControl
          realmId={realmId}
          ready
          initial={page}
          read={async (_, checked) => {
            if (checked !== accountId) return { state: 'unavailable' };
            const ban = { ...episode(accountId), reason: 'Replacement episode' };
            return { state: 'ready', page: { ...page.page, items: [ban], selected: { state: 'current', ban } } };
          }}
          write={async () => ({ ok: false, reason: 'conflict' })}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(m.realm_bans_inspect_heading(), { selector: 'summary' }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.realm_bans_inspect_account() }), '@other-review');
    const list = canvas.getByRole('list', { name: m.realm_bans_current() });
    await userEvent.click(within(list).getAllByRole('button', { name: m.realm_bans_unban() })[0]!);
    const review = canvas.getByRole('group', { name: m.realm_bans_unban_confirm() });
    await userEvent.click(within(review).getByRole('button', { name: m.realm_bans_confirm() }));
    await expect(await canvas.findByText(m.realm_bans_conflict())).toBeVisible();
    await expect(await canvas.findByText('Replacement episode')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_bans_confirm() })).toBeNull();
    await expect(canvas.getByRole('textbox', { name: m.realm_bans_inspect_account() })).toHaveValue('@other-review');
  },
};
