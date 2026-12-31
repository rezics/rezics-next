import { visitedPageName } from '../../support/visited-page-name';
import { expect, screen, waitFor, within } from 'storybook/test';
import { getLocale } from '../../../paraglide/runtime.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { exampleAccountId } from '../../../kernel/fake/settings-account';
import { conversationDiscussion, discussionReaderId } from '../../../kernel/fake/board-conversation';
import { m } from '../../../paraglide/messages.js';
import { PageStory, type PageStoryContext } from '../../page';
import { sessionQuery } from '../../../session/query';
import { pairingPath, publishingFixture, reference } from './publishing-fixture';
import { referenceText } from '../../../accounts/publishing/contract';

const meta = {
  title: 'Account/Settings/Publishing access',
  id: 'pages-account-settings-publishing',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function settings(path = '/settings#publishing', viewer = exampleAccountId, large = false, software = 'native') {
  return (
    <PageStory
      prepareSessionOnEntry
      accountId={viewer}
      visitor="Signed In"
      credentialMode="session"
      prepareFixture={() => publishingFixture({ large, software })}
      path={path}
    />
  );
}

export const Owner: Story = {
  render: () => settings(),
  play: async ({ canvas }) => {
    await canvas.findAllByRole('button', { name: m.access_revoke() });
  },
};

function revokeExample(mode: 'stale' | 'unavailable' | 'lost' | 'replacement'): Story {
  let visit: PageStoryContext | undefined;
  let holdRefresh: Promise<void> | undefined;
  return {
    render: () => (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        accountId={exampleAccountId}
        path="/settings#publishing"
        onReady={(context) => {
          visit = context;
          return () => {
            visit = undefined;
            holdRefresh = undefined;
          };
        }}
        prepareFixture={() =>
          publishingFixture({
            revocation: {
              loseResponse: mode === 'lost',
              readback: async () => {
                await holdRefresh;
                return mode === 'unavailable' || mode === 'stale' ? mode : 'ready';
              },
            },
          })
        }
      />
    ),
    play: async ({ canvas, userEvent }) => {
      const grants = within(await canvas.findByRole('region', { name: m.publishing_heading() }));
      const [first] = await grants.findAllByRole('button', { name: m.access_revoke() });
      await userEvent.click(first!);
      const dialog = within(await screen.findByRole('alertdialog'));
      await waitFor(() => expect(dialog.getByText('@haruka')).toBeVisible());
      const read = Promise.withResolvers<void>();
      if (mode === 'replacement' || mode === 'unavailable') holdRefresh = read.promise;
      await userEvent.click(dialog.getByRole('button', { name: m.access_revoke() }));
      if (mode === 'lost') {
        await grants.findByText(m.publishing_revoke_unknown());
        await expect(grants.queryByText(m.publishing_revoked())).toBeNull();
        await userEvent.click(grants.getByRole('button', { name: m.access_retry_operation() }));
      }
      const receipt = (await grants.findByText(m.publishing_revoked())).closest('[role="status"]')!;
      await expect(receipt).toHaveTextContent('@haruka');
      await expect(receipt).toHaveTextContent(m.publishing_start());
      const refresh = grants.getByRole('button', { name: m.managed_refresh() });
      if (mode === 'unavailable' || mode === 'replacement') {
        await grants.findByText(m.access_loading());
        await expect(refresh).toBeDisabled();
        if (mode === 'replacement') {
          visit!.queryClient.setQueryData(sessionQuery.queryKey, {
            state: 'signed-in',
            subject: discussionReaderId,
            csrfToken: 'replacement-story-session',
          });
          await waitFor(() => expect(receipt).not.toBeInTheDocument());
          read.resolve();
          await expect(canvas.queryByText('@haruka')).toBeNull();
          return;
        }
        read.resolve();
        await grants.findByText(m.publishing_list_unavailable());
        await expect(receipt).toBeVisible();
        await userEvent.click(refresh);
      }
      await waitFor(() => expect(refresh).toBeEnabled());
      const remaining = grants.getByRole('button', { name: m.access_revoke() }).closest('li')!;
      await expect(remaining).toHaveTextContent('@haruka');
      await expect(remaining).toHaveTextContent(m.publishing_thread());
      await expect(remaining).toHaveTextContent(m.access_active());
      if (mode === 'stale') {
        // Dismiss the receipt. The stale copy of this grant must still be historical.
        await userEvent.click(grants.getByRole('button', { name: m.publishing_use() }));
        await userEvent.click(grants.getByRole('button', { name: m.action_cancel() }));
        await expect(grants.getByText(m.publishing_revoked()).closest('li')).toHaveTextContent(m.publishing_start());
        await expect(grants.getAllByRole('button', { name: m.access_revoke() })).toHaveLength(1);
      }
    },
  };
}

export const SeparateGrant = revokeExample('stale');
export const FailedRefresh = revokeExample('unavailable');
export const UnconfirmedRevoke = revokeExample('lost');
export const ChangedOwner = revokeExample('replacement');
export const Telegram: Story = {
  name: 'Connect from a private Telegram chat',
  render: () => settings(pairingPath),
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: m.publishing_review() });
  },
};
export const VerifiedSoftware: Story = {
  name: 'Review a verified software identity',
  render: () => settings(pairingPath, exampleAccountId, false, 'verified'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('checkbox', { name: m.publishing_reply() }));
    await userEvent.click(canvas.getByRole('button', { name: m.publishing_review() }));
    await canvas.findByRole('link', { name: /Harbour Library notices/ });
  },
};
export const NoSoftwareEntry: Story = {
  name: 'Review bot without a software entry',
  render: () => settings(pairingPath, exampleAccountId, false, 'absent'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('checkbox', { name: m.publishing_reply() }));
    await userEvent.click(canvas.getByRole('button', { name: m.publishing_review() }));
    await canvas.findByRole('button', { name: m.publishing_confirm() });
  },
};
export const LongList: Story = {
  name: 'Access across two pages',
  render: () => settings(undefined, exampleAccountId, true),
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: visitedPageName('next') });
  },
};
export const Recipient: Story = {
  name: 'Check an invitation',
  render: () => settings(undefined, discussionReaderId),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: m.publishing_use() }));
    await userEvent.type(await canvas.findByLabelText(m.publishing_invitation()), referenceText(reference));
    await userEvent.click(canvas.getByRole('button', { name: m.publishing_check() }));
    await canvas.findByRole('button', { name: m.publishing_save() });
  },
};

export const ReviewDiscussion: Story = {
  render: () => settings(),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: m.publishing_give() }));
    const recipient = await canvas.findByRole('textbox', { name: m.publishing_recipient() });
    await userEvent.type(recipient, 'https://foreign.example/@haruka');
    await userEvent.click(canvas.getByRole('combobox', { name: m.composition_destination_heading() }));
    await userEvent.click(await screen.findByRole('option', { name: m.publishing_thread() }));
    const destination = await canvas.findByRole('textbox', { name: m.publishing_thread_input() });
    const href = '/' + getLocale() + '/threads/' + conversationDiscussion.id;
    await userEvent.type(destination, href);
    await userEvent.click(canvas.getByRole('button', { name: m.publishing_review() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.access_lookup_failed());
    await userEvent.clear(recipient);
    await userEvent.type(recipient, '/' + getLocale() + '/@haruka');
    await userEvent.click(canvas.getByRole('button', { name: m.publishing_review() }));
    await canvas.findByRole('button', { name: m.publishing_confirm() });
    await expect(canvas.getByText('Haruka Aizawa')).toBeVisible();
    await expect(canvas.getByRole('link', { name: conversationDiscussion.title! })).toBeVisible();
  },
};
