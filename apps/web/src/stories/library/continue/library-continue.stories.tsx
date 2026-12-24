import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { chapterReaderId, prepareLibraryChapter } from '../../../kernel/fake/library-checkpoint-story';
import { prepareIndependentSession } from '../../../kernel/fake/library-continue';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Library/Continue/Continue Page',
  id: 'pages-library-continue',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Reading: Story = {
  name: 'Saved chapter and independent progress',
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library/continue"
      prepareFixture={() => {
        const closeChapter = prepareLibraryChapter();
        const closeSession = prepareIndependentSession();
        return () => {
          closeChapter();
          closeSession();
        };
      }}
    />
  ),
};

export const Unavailable: Story = {
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: () => <PageStory visitor="Signed In" path="/library/continue" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.library_continue() })).toBeVisible();
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_continue_unavailable());
    await expect(canvas.queryByText(m.library_continue_empty())).toBeNull();
    const retry = { name: m.library_follow_retry() };
    canvas.getByRole('button', retry).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('button', retry)).toHaveFocus();
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_continue_unavailable());
  },
};
