import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../../kernel/fake/knowledge-memos';
import { prepareNotebookDirectory } from '../../../kernel/fake/knowledge-notebook-directory';
import { PageStory } from '../../page';

const admitted = [
  'knowledge_memo.list',
  'knowledge_memo.read',
  'knowledge_memo.create',
  'knowledge_memo.revise',
  'knowledge_memo.history',
  'knowledge_memo.trash',
  'knowledge_memo.restore',
];
const meta = {
  title: 'Content/Knowledge/Memos',
  id: 'pages-knowledge-memos',
  parameters: {
    layout: 'fullscreen',
    admitted,
    docs: {
      description: { component: 'The installed Knowledge entry with a synthetic account and in-memory private memos.' },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function screen(scenario: Parameters<typeof prepareMemos>[0], path = '/knowledge') {
  const prepare = () => {
    const requests = prepareStoryServerRequests();
    const directory = prepareNotebookDirectory();
    const memos = prepareMemos(scenario);
    return () => {
      memos();
      directory();
      requests();
    };
  };
  return () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path={path}
      prepareFixture={prepare}
    />
  );
}
export const Recent: Story = {
  parameters: { admitted: [...admitted, 'knowledge_notebook.owned_list', 'knowledge_notebook.outline'] },
  render: screen('recent'),
};
export const LostResponse: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Save a first memo. The first response is lost after storage. Retry the same command, then retry the failed read to find one saved memo.',
      },
    },
  },
  render: screen('lost', '/knowledge/new'),
};
export const ConcurrentEdit: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Open a memo and save a change. Another device writes first. Compare its version with the local draft.',
      },
    },
  },
  render: screen('conflict'),
};
export const TimelineUnavailable: Story = { render: screen('list-failed') };
