import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { folderNotebook, prepareFolderExample } from '../../../kernel/fake/knowledge-folder';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Markdown folder',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'knowledge_notebook.outline',
      'knowledge_notebook.metadata',
      'knowledge_document.create',
      'knowledge_document.private_read',
      'knowledge_document.own_export',
      'knowledge_notebook.collaboration',
      'knowledge_document.lifecycle',
      'knowledge_document.revise',
    ],
    docs: {
      description: {
        component:
          'Synthetic owner notebook. Choose a local example folder or ZIP. Include North/Index.md, South/Index.md and Start.md linking to both. In Lost reply the second creation succeeds but returns an error. Download the record before saving and after retry. Close, choose the folder again and check the earlier record. In Changed notebook save four root files, then review remaining files to see an edit, a move and a trashed page.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function example(scenario: Parameters<typeof prepareFolderExample>[0]): Story {
  function prepare() {
    const release = prepareStoryServerRequests();
    const clear = prepareFolderExample(scenario);
    return () => {
      clear();
      release();
    };
  }
  return {
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={knowledgeCreateAccount}
        credentialMode="session"
        path={`/knowledge/notebooks/${folderNotebook}`}
        prepareFixture={prepare}
      />
    ),
  };
}
export const LocalFolder = example('normal');
export const LostReply = example('lost');
export const AlreadyShared = example('shared');
export const ChangedNotebook = example('changes');

export const ExportPages = example('export');
export const RemovedAfterReview = example('removed');
export const RevisedAfterReview = example('revised');
export const SharedDuringExport = example('granted');
export const PartialExport = example('partial');
