import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  knowledgeCreateSubject,
  prepareKnowledgeCreateFixture,
} from '../../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../../kernel/fake/knowledge-memos';
import { notebookDirectoryExample, prepareNotebookDirectory } from '../../../kernel/fake/knowledge-notebook-directory';
import { PageStory } from '../../page';

const admitted = [...knowledgeCreateAdmission, 'knowledge_memo.list', 'knowledge_memo.read', 'knowledge_memo.search'];
const meta = {
  title: 'Content/Knowledge/Write from a memo',
  id: 'pages-knowledge-memo-insert',
  parameters: {
    layout: 'fullscreen',
    admitted,
    docs: {
      description: {
        component:
          'Create a notebook note from a passage of a saved memo using the installed editor and an in-memory account.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function screen(shared: boolean, lost = false, fromMemo = false) {
  const prepare = () => {
    const requests = prepareStoryServerRequests();
    const directory = prepareNotebookDirectory({ shared });
    const memos = prepareMemos(fromMemo ? 'passage' : 'recent');
    const writing = prepareKnowledgeCreateFixture(true, knowledgeCreateSubject.id, lost);
    return () => {
      writing();
      memos();
      directory();
      requests();
    };
  };
  const path = shared
    ? `/knowledge/new?rootNotebookId=${notebookDirectoryExample.notebook.notebookId}`
    : `/knowledge/new?subjectId=${knowledgeCreateSubject.id}`;
  return () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path={fromMemo ? '/knowledge' : path}
      prepareFixture={prepare}
    />
  );
}

export const NewNotebook: Story = { render: screen(false) };
export const FromSavedMemo: Story = {
  parameters: {
    admitted: [
      ...admitted,
      'knowledge_memo.create',
      'knowledge_memo.revise',
      'knowledge_notebook.owned_list',
      'knowledge_notebook.outline',
      'knowledge_notebook.metadata',
    ],
    docs: {
      description: {
        story:
          'Open the second identical memo and choose Write in a notebook. Find The Little Prince and choose a new notebook or inspect the existing shared one. On a fresh visit the rose changes and the switchman disappears when inserting.',
      },
    },
  },
  render: screen(true, false, true),
};
export const SharedBeforeSave: Story = {
  parameters: {
    admitted: [
      ...admitted,
      'knowledge_notebook.owned_list',
      'knowledge_notebook.outline',
      'knowledge_notebook.metadata',
    ],
    docs: {
      description: {
        story:
          'Insert a passage and save. Another session shared the destination. Change location, create a new notebook and confirm it to save the same draft.',
      },
    },
  },
  render: screen(true),
};
export const LostResponse: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The first document save succeeds but its response is lost. Retry the exact write and open the saved text.',
      },
    },
  },
  render: screen(false, true),
};
