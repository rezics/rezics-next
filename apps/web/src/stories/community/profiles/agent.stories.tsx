import type { Meta, StoryObj } from '@storybook/react-vite';
import agentPageRecording from '../../../kernel/recorded/agent-page.json';
import { expect, within } from 'storybook/test';
import { conversationAuthor, discussionReaderId } from '../../../kernel/fake/board-conversation';
import { prepareReplyVisit } from '../../support/linked-replies';
import { communityAuthor } from '../../../kernel/fake/subject-community';
import threadRecording from '../../../kernel/recorded/thread.json';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Community/Profiles/Agent',
  id: 'pages-community-agent',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** A novelist verified as a catalogue person: the account presents itself, the graph supplies works and roles. */
export const VerifiedPerson: Story = {
  name: 'Verified person',
  play: pageReady,
  render: () => <PageStory visitor="Signed Out" path={`/@${agentPageRecording.handle}`} />,
};
export const VerifiedPersonSignedIn: Story = {
  name: 'Verified person, signed in',
  play: pageReady,
  render: () => <PageStory visitor="Signed In" path={`/@${agentPageRecording.handle}`} />,
};
/** Automated software with its operator linked from the account's public identity. */
export const Automated: Story = {
  name: 'Automated agent',
  play: pageReady,
  render: () => <PageStory visitor="Signed Out" path="/@helper" />,
};

async function readerReady({ canvasElement }: { canvasElement: HTMLElement }) {
  const page = within(canvasElement);
  await expect(await page.findByRole('heading', { level: 1, name: communityAuthor.displayName })).toBeVisible();
  await expect(page.getByText(`@${communityAuthor.handle}`)).toBeVisible();
  await expect(canvasElement.querySelector(`main a[href*="/threads/${threadRecording.thread.id}/"]`)).toBeVisible();
}

/** An unlinked account with its published replies in the recorded conversation. */
export const Reader: Story = {
  name: 'Reader',
  play: readerReady,
  render: () => <PageStory visitor="Signed Out" path={`/@${communityAuthor.handle}`} />,
};
const prepareReader = () => prepareReplyVisit({ id: discussionReaderId, ...conversationAuthor(discussionReaderId) });
export const ReaderSignedIn: Story = {
  name: 'Reader, signed in',
  play: readerReady,
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={discussionReaderId}
      credentialMode="session"
      prepareFixture={prepareReader}
      path={`/@${communityAuthor.handle}`}
    />
  ),
};
