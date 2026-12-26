import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { mountedReplyEditor } from '../../community/threads/reply-editor-interaction';
import { prepareReplyVisit } from '../../support/linked-replies';
import {
  interfaceRealmAddress,
  interfaceRealmTitle,
  interfaceThreadTitle,
  participationAccountId,
  realmProfilePost,
  prepareRealmParticipationFixture,
} from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Realms/Membership/Join a public Realm',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function visit(join: 'delayed' | 'lost') {
  return () => {
    const releaseReplies = prepareReplyVisit(
      { id: participationAccountId, displayName: 'Ellis Chen', handle: null, avatar: null },
      [realmProfilePost.thread.id],
    );
    const releaseParticipation = prepareRealmParticipationFixture(false, 'allowed', false, join);
    return () => {
      releaseParticipation();
      releaseReplies();
    };
  };
}

const delayed = visit('delayed');
const lost = visit('lost');

function Home({ prepareFixture = delayed }: { prepareFixture?: typeof delayed }) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={participationAccountId}
      path={`/realms/by-address/${interfaceRealmAddress}`}
      prepareFixture={prepareFixture}
    />
  );
}

async function sendJoin(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = within(context.canvasElement);
  const join = await view.findByRole('button', { name: m.realm_join() });
  join.focus();
  await userEvent.keyboard('{Enter}');
  return view;
}

async function pending(context: { canvasElement: HTMLElement }) {
  const view = await sendJoin(context);
  await expect(await view.findByText(m.realm_membership_join_accepted())).toBeVisible();
  const check = view.getByRole('button', { name: m.realm_membership_retry() });
  await expect(check).toBeEnabled();
  await expect(view.queryByText(m.realm_membership_command_retry())).toBeNull();
  await expect(view.queryByText(m.realm_membership_command_discard())).toBeNull();
  await expect(view.queryByText(m.gapwelcome_title())).toBeNull();
  return { check, view };
}

export const AwaitingMembership: Story = {
  render: () => <Home />,
  play: async (context) => {
    await pending(context);
  },
};

export const CheckAndReply: Story = {
  tags: ['interaction'],
  render: () => <Home />,
  play: async (context) => {
    const { check, view } = await pending(context);
    check.focus();
    await userEvent.keyboard('{Enter}');
    const guide = (await view.findByText(m.gapwelcome_title())).closest('details')!;
    await expect(guide).toHaveAttribute('open');
    await waitFor(() => expect(view.getByRole('region', { name: m.realm_membership_label() })).toHaveFocus());
    await userEvent.click(within(guide).getByText(interfaceThreadTitle));
    await userEvent.click(await view.findByRole('button', { name: m.thread_reply_placeholder() }));
    const reply = 'Which translation would you recommend for our next reading?';
    await userEvent.type(await mountedReplyEditor(view), reply);
    const send = view.getByRole('button', { name: m.thread_write_send() });
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(send);
    await expect(await view.findByText(reply, { selector: '[id^=post-] p' })).toBeVisible();
    const header = context.canvasElement.querySelector<HTMLElement>('[data-slot="conversation-header"]')!;
    await userEvent.click(within(header).getByRole('link', { name: interfaceRealmTitle }));
    await expect(await view.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    await expect(view.getByText(m.gapwelcome_title()).closest('details')).not.toHaveAttribute('open');
  },
};

export const MissingAcknowledgement: Story = {
  render: () => <Home prepareFixture={lost} />,
  play: async (context) => {
    const view = await sendJoin(context);
    await expect(await view.findByRole('button', { name: m.realm_membership_command_retry() })).toBeEnabled();
    await expect(view.getByText(m.realm_membership_command_discard())).toBeVisible();
    await expect(view.queryByText(m.realm_membership_retry())).toBeNull();
    await expect(view.queryByText(m.gapwelcome_title())).toBeNull();
  },
};
