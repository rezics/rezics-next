import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../../kernel/fake/knowledge-memos';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Memo search',
  id: 'pages-knowledge-memo-find',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'knowledge_memo.list',
      'knowledge_memo.search',
      'knowledge_memo.read',
      'knowledge_memo.revise',
      'knowledge_memo.create',
    ],
    docs: { description: { component: 'Search 1,154 private field notes in a synthetic account.' } },
  },
} satisfies Meta;
export default meta;

function prepare() {
  const requests = prepareStoryServerRequests();
  const memos = prepareMemos('find');
  return () => {
    memos();
    requests();
  };
}

export const FieldNotes: StoryObj<typeof meta> = {
  parameters: {
    docs: {
      description: {
        story:
          'Filter by Estuary and search for kingfisher. Pause and continue, retry after 256, then continue past 1,024. Compare both passages. Open the second match to edit and save. Opening the first preview reveals a concurrent change. Try an absent phrase to finish without hits. For three hits in each of the two older memos, search for “ti” in a fresh visit. Advance to “tide chart” in both previews. To check repeated lines, save a memo with three separate lines reading “Ring the bell.” under Dawn, Noon and Dusk. Search for “ring the bell”, show the match and step to Dusk. Open the excerpt to select only that occurrence. Search for “Dusk Ring” to inspect a phrase across two paragraphs.',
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
};
