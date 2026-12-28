import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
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
    docs: { description: { component: 'Search private memos in a synthetic account.' } },
  },
} satisfies Meta;
export default meta;

function prepare(mode: 'find' | 'checklists' | 'unchecked') {
  const requests = prepareStoryServerRequests();
  const memos = prepareMemos(mode);
  return () => {
    memos();
    requests();
  };
}

const prepareFieldNotes = () => prepare('find');
const prepareChecklists = () => prepare('checklists');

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
      prepareFixture={prepareFieldNotes}
    />
  ),
};

export const TaskMatches: StoryObj<typeof meta> = {
  parameters: {
    docs: {
      description: {
        story:
          'Select unmatched and save both files. Clear the review, close the dialog and search for “call Robin” with unfinished tasks. Show both matches. The boots are still wet, but only the ferry crew needs to call. Jump to their unfinished task, open it, check it and save. Review the completed list.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path="/knowledge"
      prepareFixture={prepareChecklists}
    />
  ),
  play: async ({ canvas, canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await canvas.findByText(m.notes_transfer_title());
    const more = canvas.queryByRole('button', { name: m.knowledge_navigation_more() });
    if (more) await userEvent.click(more);
    await userEvent.click(await canvas.findByRole('button', { name: m.notes_transfer_title() }));
    await userEvent.click(await screen.findByText(m.notes_transfer_import()));
    await userEvent.upload(await screen.findByLabelText(m.notes_import_choose(), { selector: 'input' }), [
      new File(['River crew\n\n- [x] Call Robin\n- [ ] Wash boots'], 'River.md'),
      new File(
        [
          'Ferry crew · Call Robin after the crossing.\n\n- [x] Call Robin before leaving\n- [x] Return the keys\n  - [ ] Call **Robin** after docking',
        ],
        'Ferry.md',
      ),
    ]);
    await screen.findByText(m.notes_import_totals({ total: 2, saved: 0 }));
  },
};

const prepareUnchecked = () => prepare('unchecked');

export const Unchecked: StoryObj<typeof meta> = {
  parameters: {
    docs: {
      description: {
        story:
          'Open 26 December 2026 in Journal. Review week and choose North bank and Estuary. Review tasks, open the second Dawn ferry call, check it, save and return. Try the same review from Tasks with no search text. Mooring changes on opening, Packing needs a retry and a second page, and Rookery contains a spoiler.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path="/knowledge"
      prepareFixture={prepareUnchecked}
    />
  ),
};
