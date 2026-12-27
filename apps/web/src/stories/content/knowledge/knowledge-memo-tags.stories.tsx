import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../../kernel/fake/knowledge-memos';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Tag selected memos',
  id: 'pages-knowledge-memo-tags',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'knowledge_memo.list',
      'knowledge_memo.search',
      'knowledge_memo.read',
      'knowledge_memo.revise',
      'knowledge_memo.create',
    ],
    docs: { description: { component: 'Organize 100 private volunteer logs in a synthetic account.' } },
  },
} satisfies Meta;
export default meta;

function prepare() {
  const requests = prepareStoryServerRequests();
  const memos = prepareMemos('tag-batch');
  return () => {
    memos();
    requests();
  };
}

export const VolunteerLogs: StoryObj<typeof meta> = {
  parameters: {
    docs: {
      description: {
        story:
          'Tag memos on both pages. Replace trip/2025 with fieldwork. Logs 1–4 show an import, overlap, different year and full set. Log 5 changes remotely, 7 is refused once and 8 loses its first reply. Resolve each, show the new tag and reopen a memo.',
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
