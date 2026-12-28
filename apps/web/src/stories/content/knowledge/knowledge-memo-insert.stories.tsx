import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  knowledgeCreateSubject,
  prepareKnowledgeCreateFixture,
  prepareSavedMemoPage,
  savedMemoPath,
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

function screen(shared: boolean, lost = false, fromMemo = false, first?: 'draft' | 'grant' | 'page' | 'first-save') {
  const prepare = () => {
    const requests = prepareStoryServerRequests();
    const directory = prepareNotebookDirectory({ shared });
    const memos = prepareMemos(
      first === 'first-save' ? 'lost' : first === 'page' ? 'first-page' : fromMemo || first ? 'passage' : 'recent',
    );
    const writing = prepareKnowledgeCreateFixture(true, knowledgeCreateSubject.id, lost, first === 'grant');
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
export const FirstPage: Story = {
  parameters: {
    admitted: [...admitted, 'knowledge_memo.create', 'knowledge_memo.revise', 'knowledge_notebook.metadata'],
    docs: {
      description: {
        story:
          'Choose New private note before selecting a Subject. Add an opening sentence, then add the return journey and empty platform memos. Review their order and move the empty platform first. Save in a new notebook for The Little Prince. The third memo contains concealed text.',
      },
    },
  },
  render: screen(false, false, true, 'page'),
};
export const FirstSave: Story = {
  parameters: {
    admitted: [...admitted, 'knowledge_memo.create', 'knowledge_memo.revise', 'knowledge_notebook.metadata'],
    docs: {
      description: {
        story:
          'Start a New private note in empty Notes. Write a title and a checklist. Save as private memo before choosing a notebook. The reply is lost after storage. Retry this save, open in Notes and retry the first failed read.',
      },
    },
  },
  render: screen(false, false, true, 'first-save'),
};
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
          'Open the second identical memo and choose Write in a notebook. Review this memo, add it and continue writing. Choose a notebook, then find The Little Prince or inspect an existing notebook.',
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

export const FirstPassage: Story = {
  parameters: {
    admitted: [...admitted, 'knowledge_notebook.metadata'],
    docs: {
      description: {
        story:
          'Create a notebook. Type a sentence or choose Scene, select words in the editor, then add a passage from the second matching memo. Undo and redo before saving. For a Markdown start, confirm the location after importing.',
      },
    },
  },
  render: screen(false, false, false, 'draft'),
};

export const SharedAfterAppend: Story = {
  parameters: {
    admitted: [...admitted, 'knowledge_notebook.metadata'],
    docs: {
      description: {
        story:
          'Write a sentence and add one passage. A grant arrives between review and first save. Even after undo the guarded save must report the sharing conflict and keep the draft.',
      },
    },
  },
  render: screen(false, false, false, 'grant'),
};

function saved(mode: Parameters<typeof prepareSavedMemoPage>[0]): Story {
  const prepare = () => {
    const requests = prepareStoryServerRequests();
    const memos = prepareMemos('append');
    const writing = prepareSavedMemoPage(mode);
    return () => {
      writing();
      memos();
      requests();
    };
  };
  return {
    parameters: { admitted: [...admitted, 'knowledge_document.revise', 'knowledge_notebook.metadata'] },
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={knowledgeCreateAccount}
        credentialMode="session"
        path={savedMemoPath}
        prepareFixture={prepare}
      />
    ),
  };
}

export const Tuesday: Story = saved('write');
export const GrantDuringRevision: Story = saved('grant');
export const SharedBeforeAppend: Story = saved('shared');
export const LostRevision: Story = saved('lost');
export const RevisedElsewhere: Story = saved('changed');
