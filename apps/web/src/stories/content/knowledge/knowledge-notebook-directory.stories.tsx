import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { notebookDirectoryExample, prepareNotebookDirectory } from '../../../kernel/fake/knowledge-notebook-directory';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Notebook Directory',
  id: 'pages-knowledge-notebook-directory',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepare() {
  const releaseRequests = prepareStoryServerRequests();
  const releaseDirectory = prepareNotebookDirectory();
  return () => {
    releaseDirectory();
    releaseRequests();
  };
}

export const OpenNotebookAndRetry: Story = {
  parameters: {
    admitted: ['knowledge_notebook.owned_list', 'knowledge_notebook.outline'],
    docs: {
      description: {
        story:
          'Open the owned notebook from the installed Knowledge directory. The first outline read fails. Choose Retry this page to read the same outline and reveal its document link. This story uses a synthetic signed-in account.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path="/knowledge"
      prepareFixture={prepare}
    />
  ),
  play: async ({ canvas }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByRole('heading', { level: 1, name: m.knowledge_navigation_heading() })).toBeVisible();
    const { notebook } = notebookDirectoryExample;
    const link = await main.findByRole('link', {
      name: `${m.knowledge_navigation_open_notebook()}: ${notebook.title}`,
    });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/knowledge/notebooks/${notebook.notebookId}`);
  },
};
