import type { Meta, StoryObj } from '@storybook/react-vite';
import { exampleAccountId } from '../../../kernel/fake/settings-account';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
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
    await canvas.findByRole('button', { name: m.access_next_page() });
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
