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
      'knowledge_document.lifecycle',
      'knowledge_document.revise',
    ],
    docs: {
      description: {
        component:
          'Synthetic owner notebook. Choose a local example folder or ZIP. Include North/Index.md, South/Index.md and Start.md linking to both. In Lost reply the second creation succeeds but returns an error. Download the record before saving and after retry. Close, choose the folder again and check the earlier record. In Changed notebook save four root files, then choose Check again to see an edit, a move and a trashed page. Check the edited page and open the current note. Edited again and Shared after check change the destination during that last action. In Local folder, change one line of North/Index.md after saving and check the completed record. Compare the original and local file. Second edit changes the notebook Index when opening it after comparison. Shared on return grants access after the initial check.',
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
export const EditedAgain = example('edited-again');
export const SharedAfterCheck = example('shared-after-check');
export const ManyMatches: Story = {
  ...example('namesakes'),
  parameters: {
    docs: {
      description: {
        story:
          'This synthetic notebook already has 128 pages named Index. Import a sample Index.md with one line of text. Download the transfer record before creating the page. Close the dialog, choose the same folder again and check that record. The check finds the saved page after all 128 earlier namesakes. Pause mid-scan and continue in place or leave it running.',
      },
    },
  },
};

export const ExportPages = example('export');
export const FormattedExport = example('formatted-export');
export const RemovedAfterReview = example('removed');
export const RevisedAfterReview = example('revised');
export const SharedDuringExport = example('granted');
export const PartialExport = example('partial');
export const SecondEdit = example('second-edit');
export const SharedOnReturn = example('shared-return');
