import { visitedPageName } from '../../support/visited-page-name';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useMemo, useState } from 'react';
import { createKernelClient } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { RealmMembersPage, type MembersCaller } from '../../../community/members/page';
import type { MemberPageRead, RealmMembersSource } from '../../../community/members/source';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';
import { AppShell } from '../../../shell/shell';
import { requestRealmMemberAddition } from '../../../community/realm-page-model';
import { Button } from '@rezics/ui/shadcn/button';

const realmId = '01a1a000-0000-7000-8000-000000000021';
const rows = ['01a1a000-0000-7000-8000-000000000031', '01a1a000-0000-7000-8000-000000000032'].map(
  (accountId, index) => ({
    kind: 'disclosed' as const,
    identity: { accountId, reference: `account-0${index + 1}`, label: index === 0 ? 'Alex Chen' : 'María López' },
    membershipInterval: index === 0 ? 'producer-interval-one' : 'producer-interval-two',
    membership: 'current' as const,
  }),
);
const namesakes = rows.map((row, index) => {
  const accountId = '01a1a000-0000-7000-8' + (index === 0 ? 'a' : 'b') + '00-000000000031';
  return { ...row, identity: { accountId, reference: accountId, label: 'Alex Chen', accountKind: 'actor' as const } };
});
function fixture(
  state:
    | 'ready'
    | 'long'
    | 'sparse'
    | 'denied'
    | 'selected-unavailable'
    | 'selected-denied'
    | 'removal'
    | 'pending'
    | 'addition-rejected'
    | 'addition-unknown'
    | 'addition-pending',
  members = rows,
): RealmMembersSource {
  const roster =
    state === 'long'
      ? rows.map((row, index) => ({
          ...row,
          identity: { ...row.identity, label: index === 0 ? 'TranslationWorkshop共同読書会'.repeat(9) : 'Account' },
        }))
      : members;
  const page: MemberPageRead =
    state === 'denied'
      ? { kind: 'denied' }
      : {
          kind: 'ready',
          page: {
            realm: { id: realmId, label: 'Readers Across Languages' },
            authority: 'illustrative-current-authority',
            rows: state === 'sparse' ? [] : state === 'long' ? [...roster, { kind: 'concealed' }] : roster,
            next: state === 'sparse' ? 'opaque-next' : null,
          },
        };
  return {
    pageBound: 20,
    findAccountId: async (handle) => (handle === 'alex' ? roster[0]!.identity.accountId : null),
    readPage: async (address) =>
      address.cursor === null
        ? page
        : {
            kind: 'ready',
            page: {
              realm: { id: realmId, label: 'Readers Across Languages' },
              authority: 'illustrative-current-authority',
              rows,
              next: null,
            },
          },
    readSelected: async (address) =>
      state === 'selected-unavailable'
        ? { kind: 'unavailable' }
        : state === 'selected-denied'
          ? { kind: 'denied' }
          : {
              kind: 'ready',
              ...address,
              identity: roster.find((row) => row.identity.accountId === address.accountId)?.identity ?? {
                accountId: address.accountId,
                reference: 'selected-account-reference',
                label: 'Alex Chen',
              },
              membershipInterval:
                address.membershipInterval ??
                roster.find((row) => row.identity.accountId === address.accountId)?.membershipInterval ??
                null,
              membershipEpisode:
                address.membershipInterval ??
                roster.find((row) => row.identity.accountId === address.accountId)?.membershipInterval ??
                'selected-absence-episode',
              membership: state === 'pending' ? 'pending' : state.startsWith('addition-') ? 'none' : 'current',
              advice: state.startsWith('addition-')
                ? { add: 'available', ban: 'unavailable', unban: 'unavailable' }
                : state === 'removal'
                  ? { add: 'unavailable', ban: 'unavailable', unban: 'unavailable', remove: 'available' }
                  : { add: 'unavailable', ban: 'available', unban: 'unavailable' },
            },
    ...(state === 'removal' ? { removeMember: async () => ({ kind: 'unknown' as const }) } : {}),
    ...(state.startsWith('addition-')
      ? {
          addMember: (intent) => {
            const response =
              state === 'addition-unknown' ? 'unknown' : state === 'addition-rejected' ? 'rejected' : 'accepted';
            const client = createKernelClient('https://kernel.story.invalid', {
              fetch: Object.assign(
                async () => {
                  if (response === 'unknown') throw new Error('Story response unavailable');
                  if (response === 'rejected')
                    return Response.json(
                      {
                        type: 'https://rezics.com/problems/forbidden',
                        title: 'Forbidden',
                        status: 403,
                        code: 'forbidden',
                        retryable: false,
                        effect_status: 'not_applied',
                        request_id: 'story-command',
                      },
                      { status: 403 },
                    );
                  return Response.json({ workflowId: 'story-workflow' }, { status: 202 });
                },
                { preconnect() {} },
              ),
            });
            return requestRealmMemberAddition(
              client,
              new Request('https://site.story.invalid/action', {
                method: 'POST',
                headers: { authorization: 'Bearer story-manager' },
              }),
              {},
              {
                realmId: intent.realmId,
                accountId: intent.accountId,
                idempotencyKey: intent.idempotencyKey,
              },
            );
          },
        }
      : {}),
  };
}
const ready = fixture('ready');
const rosterPages = [
  ['Alex Chen', 'María López'],
  ['Hana Mori', 'Rémi Marchand'],
  ['Jamie Wu', 'Asha Singh'],
].map((labels, index) =>
  rows.map((row, position) => ({
    ...row,
    membershipInterval: `membership-${index}-${position}`,
    identity: {
      accountId: row.identity.accountId.slice(0, -2) + String(31 + index * 2 + position),
      reference: `account-0${index * 2 + position + 1}`,
      label: labels[position]!,
    },
  })),
);
const threeWindows: RealmMembersSource = {
  ...ready,
  readPage: async ({ cursor }) => {
    const current = await ready.readPage({ realmId, cursor });
    if (current.kind !== 'ready') return current;
    const index = cursor === null ? 0 : cursor === 'window-2' ? 1 : 2;
    return {
      ...current,
      page: { ...current.page, rows: rosterPages[index]!, next: index < 2 ? `window-${index + 2}` : null },
    };
  },
  readSelected: async (address) => {
    const selected = await ready.readSelected(address);
    const row = rosterPages.flat().find((member) => member.identity.accountId === address.accountId);
    return selected.kind === 'ready' && row ? { ...selected, identity: row.identity } : selected;
  },
};
const meta = {
  title: 'Realms/Membership/Manage Members',
  id: 'patterns-community-realm-members-management',
  component: RealmMembersPage,
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path={`/realms/${realmId}/members`}>
        <AppShell>
          <Story />
        </AppShell>
      </PatternStory>
    ),
  ],
  args: { realmId, source: ready },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Deterministic source fixtures exercise the consumer. The production route uses the session-scoped native source; generated declarations and native/browser acceptance remain integration-owned.',
      },
    },
  },
} satisfies Meta<typeof RealmMembersPage>;
export default meta;
type Story = StoryObj<typeof meta>;
const inspect = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  await userEvent.click((await canvas.findAllByRole('button', { name: /account-01/ }))[0]!);
  await expect(await canvas.findByRole('heading', { name: m.realm_members_inspection() })).toHaveFocus();
};
const inspectEnteredAccount = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  await userEvent.type(
    await canvas.findByLabelText(m.realm_bans_inspect_account()),
    '0192f3a0-6c1e-7b2a-9d4e-000000000301',
  );
  await userEvent.click(canvas.getByRole('button', { name: m.realm_members_lookup_account() }));
};
const candidates = namesakes.map(({ identity }, index) => ({
  ...identity,
  reference: index ? 'chennotes' : 'chenbooks',
}));
const empty = fixture('addition-pending', []);
const byProfile: RealmMembersSource = {
  ...empty,
  findAccountId: async (handle) => candidates.find((account) => account.reference === handle)?.accountId ?? null,
  readSelected: async (address) => {
    const read = await empty.readSelected(address);
    const identity = candidates.find((account) => account.accountId === address.accountId);
    return read.kind === 'ready' && identity ? { ...read, identity } : { kind: 'concealed' };
  },
};
export const LookupByProfile: Story = {
  args: { source: byProfile },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lookup = async (text: string) => {
      await userEvent.type(await canvas.findByLabelText(m.realm_bans_inspect_account()), text);
      await userEvent.keyboard('{Enter}');
      await expect(await canvas.findByRole('heading', { name: m.realm_members_inspection() })).toHaveFocus();
      await expect(await canvas.findByText('Alex Chen')).toBeVisible();
      await userEvent.click(canvas.getByRole('button', { name: m.realm_members_add_member() }));
      await expect(canvas.getByRole('button', { name: m.realm_members_add_confirm() })).toHaveFocus();
      return canvas.getByRole('group', { name: m.realm_members_add_member() });
    };
    await expect(await lookup('@chenbooks')).toHaveTextContent('@chenbooks');
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('button', { name: m.realm_members_add_member() })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByLabelText(m.realm_bans_inspect_account())).toHaveFocus();
    await expect(await lookup('/@chennotes')).toHaveTextContent('@chennotes');
    await expect(canvas.queryByText('@chenbooks')).toBeNull();
  },
};
export const Ready: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('link', { name: `${m.rw_realm_manage()} · ${m.rw_realm_community()}` }),
    ).toHaveAttribute('href', expect.stringContaining(`/realms/${realmId}/manage?section=community`));
    await userEvent.click(canvas.getByRole('button', { name: m.rm_window_refresh_page() }));
    await inspect(canvasElement);
    await expect(canvas.getByText('account-01', { exact: true })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_members_back() }));
    await expect(canvas.getByRole('button', { name: /account-01/ })).toHaveFocus();
  },
};
export const LongAndPrivateNames: Story = { args: { source: fixture('long') } };
export const Sparse: Story = {
  args: { source: fixture('sparse') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: /account-02/ })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
  },
};
export const ThreeWindowReturn: Story = {
  args: { source: threeWindows },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    const inspectHana = await canvas.findByRole('button', { name: /account-03/ });
    await userEvent.click(inspectHana);
    await expect(await canvas.findByText('Hana Mori')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('button', { name: /account-03/ })).toHaveFocus();
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    await userEvent.click(canvas.getByRole('button', { name: m.rm_window_refresh_page() }));
    await expect(canvas.getByRole('button', { name: visitedPageName('previous') })).toBeVisible();
    await expect(canvas.getByRole('button', { name: visitedPageName('first') })).toBeVisible();
    expect(canvas.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('previous') }));
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('previous') }));
    await expect(canvas.getByRole('button', { name: visitedPageName('next') })).toBeVisible();
    expect(canvas.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('next') }));
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('first') }));
    expect(canvas.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
    expect(canvas.queryByRole('button', { name: visitedPageName('first') })).toBeNull();
  },
};
export const Denied: Story = {
  args: { source: fixture('denied') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.realm_members_denied())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: `${m.rw_realm_manage()} · ${m.rw_realm_community()}` })).toBeNull();
    await expect(canvas.queryByRole('textbox', { name: m.realm_bans_inspect_account() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.realm_claim_status_back() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/realms/${realmId}`),
    );
  },
};
export const NamesakeRemoval: Story = {
  args: { source: fixture('removal', namesakes) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const ids = namesakes.map((member) => member.identity.accountId);
    const cue = shortenIdentifier(ids[1]!, ids);
    const row = (await canvas.findByText(cue)).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: m.realm_members_inspect_account({ account: cue }) }));
    await expect(await canvas.findByRole('heading', { name: m.realm_members_inspection() })).toHaveFocus();
    await expect(await canvas.findByText(cue)).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_remove() }));
    await expect(canvas.getByRole('group', { name: m.realm_members_remove() })).toHaveTextContent(cue);
  },
};
export const RemovalReview: Story = {
  args: { source: fixture('removal') },
  play: async ({ canvasElement }) => {
    await inspect(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_remove() }));
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('button', { name: m.realm_members_remove() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('group', { name: m.realm_members_remove() })).toHaveTextContent('Alex Chen');
  },
};
export const SelectedUnavailable: Story = {
  args: { source: fixture('selected-unavailable') },
  play: async ({ canvasElement }) => {
    await inspect(canvasElement);
    await expect(await within(canvasElement).findByText(m.realm_members_selected_unavailable())).toBeVisible();
  },
};
export const PendingMembership: Story = {
  args: { source: fixture('pending') },
  play: async ({ canvasElement }) => {
    await inspect(canvasElement);
    await expect(await within(canvasElement).findByText(m.realm_members_pending())).toBeVisible();
  },
};
export const AdditionRejected: Story = {
  args: { source: fixture('addition-rejected') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await inspectEnteredAccount(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_add_member() }));
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('button', { name: m.realm_members_add_member() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(canvas.getByRole('button', { name: m.realm_members_add_confirm() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.realm_members_add_rejected());
  },
};
function AdditionStandingVisit() {
  const source = useMemo<RealmMembersSource>(() => {
    const current = fixture('addition-unknown');
    let submitted = false;
    return {
      ...current,
      addMember: (intent) => {
        submitted = true;
        return current.addMember!(intent);
      },
      readSelected: async (address) => {
        const read = await current.readSelected(address);
        if (!submitted || read.kind !== 'ready') return read;
        return {
          ...read,
          membership: 'current',
          membershipInterval: 'added-episode',
          membershipEpisode: 'added-episode',
          advice: { ...read.advice, add: 'unavailable' },
        };
      },
    };
  }, []);
  return <RealmMembersPage realmId={realmId} source={source} />;
}

export const AdditionUnknown: Story = {
  render: () => <AdditionStandingVisit />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await inspectEnteredAccount(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_add_member() }));
    await userEvent.click(canvas.getByRole('button', { name: m.realm_members_add_confirm() }));
    await expect(await canvas.findByText(m.realm_members_unknown_command())).toBeVisible();
    await expect(await canvas.findByText(m.my_realms_standing_label())).toBeVisible();
    await expect(await canvas.findByText(m.realm_members_current())).toBeVisible();
    await expect(canvas.queryByText(m.realm_members_nonmember())).toBeNull();
    await expect(canvas.getByText(m.realm_members_unknown_command())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.realm_members_retry_command() })).toBeVisible();
  },
};
export const AdditionAcceptedPending: Story = {
  args: { source: fixture('addition-pending') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await inspectEnteredAccount(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_add_member() }));
    await userEvent.click(canvas.getByRole('button', { name: m.realm_members_add_confirm() }));
    await expect(await canvas.findByText(m.realm_members_add_pending())).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: m.realm_members_check_status() })).toBeNull();
    await expect(await canvas.findByText('selected-account-reference')).toBeVisible();
    await expect(canvas.queryByText(m.realm_members_nonmember())).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_members_back() }));
    await expect(canvas.getByText(m.realm_members_add_pending())).toBeVisible();
    await inspectEnteredAccount(canvasElement);
    await expect(await canvas.findByText('selected-account-reference')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_members_add_member() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.realm_members_check_status() })).toBeEnabled();
  },
};
function RevokedVisit() {
  const [current, setCurrent] = useState(true);
  const caller = useMemo<MembersCaller>(() => ({ current: () => current }), [current]);
  const late = useMemo(() => Promise.withResolvers<void>(), []);
  const source = useMemo<RealmMembersSource>(() => {
    let opened = false;
    return {
      ...empty,
      readSelected: async (address) => {
        const read = await empty.readSelected(address);
        if (opened) await late.promise;
        opened = true;
        return read;
      },
    };
  }, [late]);
  useEffect(() => {
    if (!current) late.resolve();
  }, [current, late]);
  return (
    <div className="space-y-6">
      <Button type="button" variant="outline" size="sm" onClick={() => setCurrent(false)}>
        Revoke illustrative authority
      </Button>
      <RealmMembersPage realmId={realmId} source={source} caller={caller} />
    </div>
  );
}
export const RevokedWhileOpen: Story = {
  render: () => <RevokedVisit />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await inspectEnteredAccount(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_add_member() }));
    await expect(canvas.getByRole('button', { name: m.realm_members_add_confirm() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(m.realm_members_loading())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Revoke illustrative authority' }));
    await expect(await canvas.findByText(m.realm_members_retired())).toBeVisible();
    await expect(canvas.queryByText('selected-account-reference')).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.realm_members_add_confirm() })).toBeNull();
  },
};

export const SelectedDenied: Story = {
  args: { source: fixture('selected-denied') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click((await canvas.findAllByRole('button', { name: /account-01/ }))[0]!);
    await expect(await canvas.findByText(m.realm_members_denied())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: `${m.rw_realm_manage()} · ${m.rw_realm_community()}` })).toBeNull();
    await expect(canvas.queryByText('account-01', { exact: true })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.realm_members_add_member() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.realm_members_back() })).toBeNull();
  },
};

function AdditionReadback({ revoked = false }: { revoked?: boolean }) {
  const source = useMemo<RealmMembersSource>(() => {
    let reviewed = false;
    let accepted = false;
    let preparing = true;
    let unavailable = true;
    return {
      ...empty,
      readSelected: async (address) => {
        if (reviewed && revoked) return { kind: 'denied' };
        reviewed = true;
        const read = await empty.readSelected(address);
        if (!accepted || read.kind !== 'ready') return read;
        if (preparing) {
          preparing = false;
          return { kind: 'preparing' };
        }
        if (unavailable) {
          unavailable = false;
          return { kind: 'unavailable' };
        }
        return {
          ...read,
          membership: 'current',
          membershipInterval: 'new-interval',
          membershipEpisode: 'new-interval',
          advice: { ...read.advice, add: 'unavailable' },
        };
      },
      addMember: async (intent) => {
        const receipt = await empty.addMember!(intent);
        accepted = receipt.kind === 'accepted';
        return receipt;
      },
    };
  }, [revoked]);
  return <RealmMembersPage realmId={realmId} source={source} />;
}
export const RevokedAtConfirmation: Story = {
  render: () => <AdditionReadback revoked />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await inspectEnteredAccount(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_add_member() }));
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(m.realm_members_denied())).toBeVisible();
    await expect(canvas.queryByText('selected-account-reference')).toBeNull();
    await expect(canvas.queryByText(m.realm_members_add_pending())).toBeNull();
  },
};
export const AcceptedAdditionWithUnavailableReadback: Story = {
  render: () => <AdditionReadback />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await inspectEnteredAccount(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_add_member() }));
    const review = canvas.getByRole('group', { name: m.realm_members_add_member() });
    await expect(within(review).getByRole('button', { name: m.realm_review_details_heading() })).toBeVisible();
    await expect(review).toHaveTextContent('selected-account-reference');
    await userEvent.click(within(review).getByRole('button', { name: m.realm_members_add_confirm() }));
    await expect(await canvas.findByText(m.realm_members_add_read_failed(), {}, { timeout: 5_000 })).toBeVisible();
    await expect(canvas.queryByText('selected-account-reference')).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.realm_members_add_member() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_members_check_status() }));
    await expect(await canvas.findByText(m.realm_members_current())).toBeVisible();
    await expect(canvas.queryByText(m.realm_members_add_pending())).toBeNull();
    await expect(canvas.getByRole('heading', { name: m.realm_members_inspection() })).toHaveFocus();
  },
};

function RemovalRecoveryVisit() {
  const source = useMemo<RealmMembersSource>(() => {
    const current = fixture('removal', rows.slice(0, 1));
    let retryKey: string | undefined;
    let removed = false;
    return {
      ...current,
      readPage: (address) => (removed ? empty : current).readPage(address),
      readSelected: (address) => (removed ? empty : current).readSelected(address),
      removeMember: async ({ accountId, realmId, episode, idempotencyKey }) => {
        if (!retryKey) {
          retryKey = idempotencyKey;
          return { kind: 'unknown' };
        }
        if (retryKey !== idempotencyKey) return { kind: 'changed' };
        removed = true;
        return { kind: 'accepted', receipt: { accountId, realmId, episode, workflowId: 'removal-workflow' } };
      },
    };
  }, []);
  return <RealmMembersPage realmId={realmId} source={source} />;
}

export const RemovalRecovery: Story = {
  render: () => <RemovalRecoveryVisit />,
  play: async ({ canvasElement }) => {
    await inspect(canvasElement);
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_remove() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_members_remove() }));
    const retry = await canvas.findByRole('button', { name: m.realm_members_retry_command() });
    await expect(await canvas.findByText(m.my_realms_standing_label())).toBeVisible();
    await expect(await canvas.findByText(m.realm_members_current())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_members_back() }));
    await expect(await page.findByText(m.access_leave_pending())).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: m.thread_authoring_stay() }));
    await expect(retry).toBeVisible();
    await userEvent.click(retry);
    await expect(await canvas.findByText(m.realm_members_remove_pending())).toBeVisible();
    const ended = await canvas.findByText(m.realm_members_remove_ended(), {}, { timeout: 5_000 });
    await expect(ended.closest('[role="status"]')).toHaveFocus();
    await expect(canvas.queryByText('account-01')).toBeNull();
  },
};
