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

function prepare(paged = false) {
  const releaseRequests = prepareStoryServerRequests();
  const releaseDirectory = prepareNotebookDirectory({ paged });
  return () => {
    releaseDirectory();
    releaseRequests();
  };
}

const prepareShelf = () => prepare(true);

export const LaterNotebooks: Story = {
  name: 'Return to a journal on the next page',
  parameters: {
    admitted: ['knowledge_notebook.owned_list', 'knowledge_notebook.outline', 'knowledge_notebook.metadata'],
    docs: {
      description: {
        story:
          'Filter by The Little Prince or start from all notebooks. Choose page 2, compare the three Reading journals and open one. Your notebooks returns to the chosen journal on the same page.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path="/knowledge?view=notebooks"
      prepareFixture={prepareShelf}
    />
  ),
};

export const OpenNotebookAndRetry: Story = {
  parameters: {
    admitted: ['knowledge_notebook.owned_list', 'knowledge_notebook.outline'],
    docs: {
      description: {
        story:
          'Open the notebook from Your notebooks in Notes. The first outline read fails. Choose Retry this page to read the same outline and reveal its document link. This story uses a synthetic signed-in account.',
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
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByRole('heading', { level: 1, name: m.rw_knowledge_notebooks() })).toBeVisible();
    const { notebook, placement } = notebookDirectoryExample;
    await expect(await main.findByRole('combobox', { name: m.rw_knowledge_filter() })).toBeVisible();
    await expect(main.queryByRole('link', { name: m.knowledge_private_create_kind() })).toBeNull();
    const link = await main.findByRole('link', {
      name: `${m.knowledge_navigation_open_notebook()}: ${notebook.title}`,
    });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/knowledge/notebooks/${notebook.notebookId}`);
    await userEvent.click(link);
    const outline = within(await canvas.findByRole('main'));
    await userEvent.click(await outline.findByRole('button', { name: m.knowledge_navigation_retry() }));
    await expect(
      await outline.findByRole('link', {
        name: `${m.knowledge_navigation_open_document()}: ${placement.title}`,
      }),
    ).toHaveAttribute(
      'href',
      `/${getLocale()}/knowledge/notebooks/${notebook.notebookId}/documents/${placement.documentId}`,
    );
    await expect(outline.queryByText(m.rw_knowledge_manage())).toBeNull();
    await userEvent.click(outline.getByRole('link', { name: m.rw_knowledge_notebooks() }));
    await expect(
      await canvas.findByRole('link', {
        name: `${m.knowledge_navigation_open_notebook()}: ${notebook.title}`,
      }),
    ).toBeVisible();
  },
};
