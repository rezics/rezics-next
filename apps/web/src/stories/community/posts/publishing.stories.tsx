import type { Meta, StoryObj } from '@storybook/react-vite';
import { conversationDiscussion, discussionReaderId } from '../../../kernel/fake/board-conversation';
import { threadHref } from '../../../threads/thread-href';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pagePaths, newThreadReady } from '../../page';
import { publishingFixture } from '../../account/settings/publishing-fixture';

const meta = {
  title: 'Community/Posts/Publishing as another account',
  id: 'pages-community-publishing',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const render = (path: string, repliesOnly = false) => (
  <PageStory
    visitor="Signed In"
    accountId={discussionReaderId}
    credentialMode="session"
    path={path}
    prepareSessionOnEntry
    prepareFixture={() => publishingFixture({ saved: true, repliesOnly })}
  />
);
export const Discussion: Story = { render: () => render(pagePaths['discussion-new']), play: newThreadReady };
export const RepliesOnly: Story = {
  name: 'Invitation limited to replies',
  render: () => render(pagePaths['discussion-new'], true),
  play: newThreadReady,
};
export const Reply: Story = {
  name: 'Retry the original reply',
  render: () => render(threadHref(conversationDiscussion)),
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    await canvas.findAllByText(m.publishing_byline(), { exact: false });
  },
};
