import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../../kernel/fake/knowledge-memos';
import { prepareNotebookDirectory } from '../../../kernel/fake/knowledge-notebook-directory';
import { sessionQueryKey } from '../../../session/browser-state';
import { viewerExposureQuery } from '../../../kernel/viewer-exposure';
import { browserObservation } from '../../../reader/lifetime/index';
import { PageStory, type PageStoryContext } from '../../page';

const admitted = [
  'knowledge_memo.list',
  'knowledge_memo.search',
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
export const Visitor: Story = {
  parameters: {
    admitted: [],
    docs: {
      description: {
        story:
          'Write a note before signing in. Review a formatted or plain text file. Try it in Recent, then revise the visitor note and check the warning when leaving.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge" />,
};

function screen(
  scenario: Parameters<typeof prepareMemos>[0],
  path = '/knowledge',
  onReady?: (context: PageStoryContext) => () => void,
) {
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
      {...(onReady ? { onReady } : {})}
    />
  );
}
export const SameTitle: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open Survey 1152. Find memos for the atlas ending in 1111. Open Survey 1151 to see the corrected title. The next page reaches Survey 126. Return to the list and reopen Survey 1152. Find memos for 2222 and try the next page after that link is withdrawn.',
      },
    },
  },
  render: screen('topics'),
};

export const Recent: Story = {
  parameters: {
    admitted: [
      ...admitted,
      'knowledge_memo.views',
      'knowledge_memo.replace_views',
      'knowledge_notebook.owned_list',
      'knowledge_notebook.outline',
      'knowledge_document.private_read',
      'knowledge_document.create',
    ],
  },
  render: screen('recent'),
};
export const SavedTimelines: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Open Morning calls to find unfinished tasks from North bank and Team A together. Narrow the search to Robin, save the result, then switch to Estuary log and back. Use Saved views to rename, reorder or remove a shortcut.',
      },
    },
  },
  render: screen('rounds'),
};
export const ViewFiltersChanged: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: { story: 'Rename Morning calls. Another device changed its filters and added Evening rounds.' },
    },
  },
  render: screen('views-changed'),
};
export const ViewRenamedElsewhere: Story = {
  parameters: Recent.parameters,
  render: screen('views-renamed'),
};
export const ViewReplyLost: Story = {
  parameters: Recent.parameters,
  render: screen('views-lost'),
};
export const ViewSaveUnconfirmed: Story = {
  parameters: Recent.parameters,
  render: screen('views-unknown'),
};
export const ViewCheckInterrupted: Story = {
  parameters: Recent.parameters,
  render: screen('views-interrupted'),
};

export const TaskInbox: Story = {
  parameters: Recent.parameters,
  render: screen('rounds', '/knowledge?view=tasks'),
};
export const Checklists: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Compare two North bank reports with identical words. Save the unchecked child under Count the nests. Filter unfinished tasks by Estuary to reach the South bank after 128 plain notes. The Workshop example contains only text.',
      },
    },
  },
  render: screen('checklists'),
};
export const DailyRounds: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Reuse North bank via Templates → My templates. Select Dawn ferry and both Call Robin tasks. Check the second child in the new draft and save. Reopen both reports. Pick Mooring in Templates to meet a changed source on delivery. Rookery contains a hidden task.',
      },
    },
  },
  render: screen('rounds'),
};
export const Relations: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          "Open Reader's correction. Compare the two Weekend survey reports and link the second, about the willow. Follow the link, return through the incoming reference and unlink it. Archive index has an unavailable sketch and twenty trashed drafts ahead of the ranger's reply. Restore the sketch in Trash to see it again.",
      },
    },
  },
  render: screen('relations'),
};
export const RelationRetry: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          "Link Reader's correction to the south bank report. The first link is saved but its reply is lost. Retry the same action and check both directions for a single reference.",
      },
    },
  },
  render: screen('relation-retry'),
};
export const RelationChanged: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          "Link Reader's correction to the second Weekend survey. Another device corrects the nest count before the link can be saved. Read the last paragraph again before deciding whether to link it.",
      },
    },
  },
  render: screen('relation-changed'),
};
export const TagFinder: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open Filters and type Har. Retry page two of the tags. Choose Harbor 港口, compare its two older captures and remove only that filter. In a draft, open Tags and type ＨＡＲ to reuse the same label. Harbor retired belongs to Trash.',
      },
    },
  },
  render: screen('tags'),
};
export const WithoutSearch: Story = {
  parameters: { admitted: admitted.filter((name) => name !== 'knowledge_memo.search') },
  render: screen('recent'),
};
// Visit the workspace starts and use Back to return to the same filtered directory.
export const FromProducts: Story = {
  parameters: { ...Recent.parameters },
  render: screen('forms', '/products'),
};
export const JournalStart: Story = {
  parameters: { ...Recent.parameters },
  render: screen('daily', '/knowledge?view=journal'),
};
export const JournalWithoutSearch: Story = {
  parameters: { ...WithoutSearch.parameters },
  render: screen('daily', '/knowledge?view=journal'),
};
export const JournalSignIn: Story = {
  parameters: { admitted: [] },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=journal" />,
};
export const TemplatesStart: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Start Meeting decisions with its checklist, type over the first blank and save. Check off an action in My tasks. Open the saved memo again.',
      },
    },
  },
  render: screen('recent', '/knowledge?view=templates'),
};
export const VisitorTemplates: Story = {
  parameters: { admitted: [] },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=templates" />,
};
export const TemplatesFromFile: Story = {
  parameters: { admitted: ['knowledge_memo.create'] },
  render: screen('forms', '/knowledge?view=templates'),
};
export const Daily: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Open Journal. Earlier entries reaches a day with 21 memos, then an imported memo a year earlier. Copy its writing to a new memo and save today.',
      },
    },
  },
  render: screen('daily'),
};
export const Templates: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Open Templates → My templates. Retry the first River log, which changes at confirmation. The second has concealed text. On page two compare both field reports, choose Turbidity and one tag, then fill the first blank and save. Reopen the same source by ID or load the downloaded prompts.',
      },
    },
  },
  render: screen('forms'),
};
export const Calendar: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Open Journal and Month. Retry the interrupted calendar. Skip back through November 2026 to October 2025 without leaving Month. Choose October 16. Another device adds a third memo. Reopen Month and check that the count catches up without refreshing the list. Close Month and open Review week. On November 1, search this day for lighthouse beyond the first 128 entries.',
      },
    },
  },
  render: screen('calendar'),
};
export const WeeklyReview: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Open Journal on November 1, 2026. Review the week. Select the first memo and the imported one on page two. Retry an interrupted read and check the changed first memo before starting a draft.',
      },
    },
  },
  render: screen('week'),
};
export const WeekPassages: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'Review the week ending November 1, 2026. Choose the first ten memos. Omit a tide reading and private reminders, keep the crew list, then open the editor. The north shift changes on the second read. The archive exceeds the draft limit. Closed survey is concealed. Access withdrawn ends the session.',
      },
    },
  },
  render: screen('week-carry'),
};
export const PauseDraft: Story = {
  parameters: {
    ...Recent.parameters,
    docs: {
      description: {
        story:
          'The first save is refused. Set aside the draft, edit the pilot memo, switch drafts, finish the first and return to the edit. The first switchman read fails. Open the rose memo to lose access.',
      },
    },
  },
  render: screen('pause'),
};
export const BlockedDrafts: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Set aside a pinned draft, then save another. The save and first retry lose their responses. Add more text. Review each copy separately, retry the same action, retry the read and save the later typing.',
      },
    },
  },
  render: screen('offline', '/knowledge/new'),
};

function changeReader({ queryClient, router }: PageStoryContext) {
  // Simulate another tab replacing the account while a private review is on screen.
  const switchAccount = (event: KeyboardEvent) => {
    if (!event.altKey || !event.shiftKey || event.code !== 'KeyU') return;
    event.preventDefault();
    const subject = '0192f3a0-6c1e-7b2a-9d4e-000000000182';
    setStoryRequestContext({ visitor: 'Signed In', accountId: subject, url: router.state.location.publicHref });
    queryClient.setQueryData(sessionQueryKey, { state: 'signed-in', subject, csrfToken: crypto.randomUUID() });
    const reader = browserObservation(queryClient).getSnapshot();
    if (reader.state === 'signed-in' && reader.observation.subject === subject)
      queryClient.setQueryData(viewerExposureQuery(reader.observation).queryKey, { subject, admitted: [] });
  };
  window.addEventListener('keydown', switchAccount, true);
  return () => window.removeEventListener('keydown', switchAccount, true);
}

export const CaptureOnly: Story = {
  parameters: {
    admitted: ['knowledge_memo.create'],
    docs: {
      description: {
        story:
          'Set a draft aside and save a second one with capture-only access. While the editor is locked, view a copy. Press Alt+Shift+U during review to change to a different member without Notes access.',
      },
    },
  },
  render: screen('offline', '/knowledge/new', changeReader),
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
export const TaskDuet: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open Estuary survey. Check Call Robin under North bank, add the North tag and save. Another device checks the same words under South bank, adds South and pins the memo first. Review both calls before saving again.',
      },
    },
  },
  render: screen('task-duet'),
};
export const TaskRewritten: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Check Call Robin under North bank and save. Another device changes that task to Call Morgan and checks the South bank call. Compare the names before deciding which work is complete.',
      },
    },
  },
  render: screen('task-rewritten'),
};
export const TaskTags: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Add the North tag to Estuary survey without checking either task. Another device adds South first. Review the tags and open Saved revisions to see the unchanged writing.',
      },
    },
  },
  render: screen('task-tags'),
};
export const TaskRetry: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Check Call Robin under North bank, add North and save. Another device completes the South bank call first. When you save again, it reopens that task and adds Follow-up. Review the latest state before the third save.',
      },
    },
  },
  render: screen('task-retry'),
};
export const TimelineUnavailable: Story = { render: screen('list-failed') };

export const Archive: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Search for postscript. Choose Show match to read beyond the excerpt, or filter by Sketches or October 2025. Open the imported memo to compare the original date with its later arrival and saved revision.',
      },
    },
  },
  render: screen('archive'),
};

export const RemovedElsewhere: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Edit a memo that another device just moved to Trash. Keep the writing as a new draft, review and save.',
      },
    },
  },
  render: screen('removed'),
};
