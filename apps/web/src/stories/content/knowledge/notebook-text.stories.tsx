import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { directoryExample } from '../../../kernel/fake/knowledge-directory-search';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Notebook text',
  id: 'pages-knowledge-notebook-text',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'knowledge_notebook.owned_list',
      'knowledge_notebook.outline',
      'knowledge_notebook.search',
      'knowledge_document.private_read',
      'knowledge_document.revise',
      'knowledge_document.lifecycle',
    ],
    docs: {
      description: {
        component:
          'Find “brass key” from Your notebooks. Skip the archive or finish it. Pass the winter rounds, open Summer rounds in the second Night watch, edit and save the instruction. Return to the same results, then continue past an empty page to the museum. The signed-in account is synthetic.',
      },
    },
  },
} satisfies Meta;
export default meta;

function view(scenario: Parameters<typeof directoryExample>[0]): StoryObj<typeof meta> {
  function mount() {
    const release = prepareStoryServerRequests();
    const clear = directoryExample(scenario);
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
        path="/knowledge?view=notebooks"
        prepareFixture={mount}
      />
    ),
  };
}
export const NightWatch = view('regular');
export const Interrupted = view('retry');
export const ChangedOnOpen = view('changed');
export const NoLongerAvailable = view('denied');
export const PauseArchive = view('slow');
