import { useMemo, type ComponentProps } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Library } from '../../library';
import { studioAccessDeclined } from '../../studio';
import { ConnectStory } from '../connect-story';
import { useRecord } from '../record';
import { archiveBranches, notebook } from './records';
import { createConversations } from './runtime';

type Screen =
  | 'saved'
  | 'large'
  | 'import'
  | 'branches'
  | 'alternates'
  | 'takeout'
  | 'anonymize'
  | 'research'
  | 'preview'
  | 'compare'
  | 'context'
  | 'studio'
  | 'retry';

interface Props {
  screen: Screen;
  workspace: boolean;
  googleDocs: boolean;
  denyStudioOnce: boolean;
}

function visit(
  screen: Screen,
  { tides, schedule, privateNote, guide }: ReturnType<typeof notebook>,
): ComponentProps<typeof Library>['initialVisit'] {
  const anonymous = {
    title: 'Conversation',
    anonymous: true,
    replacements: [
      { find: 'Mina Park', replace: 'the interviewer' },
      { find: 'mina@example.org', replace: '[email removed]' },
    ],
  };
  switch (screen) {
    case 'alternates':
      return { type: 'review', item: archiveBranches() };
    case 'branches':
      return { type: 'review', item: tides };
    case 'anonymize':
      return { type: 'review', item: privateNote, start: { options: anonymous } };
    case 'research':
      return { type: 'review', item: guide, start: { preview: {} } };
    case 'preview':
      return { type: 'review', item: tides, start: { preview: {} } };
    case 'compare':
      return { type: 'compare', items: [tides, schedule] };
    case 'context':
      return { type: 'review', item: tides, start: { preview: { panel: 'context' } } };
    case 'studio':
    case 'retry':
      return {
        type: 'review',
        item: privateNote,
        start: {
          options: anonymous,
          preview: { panel: 'studio', error: screen === 'retry' ? studioAccessDeclined : undefined },
        },
      };
  }
}

function ConversationStory({ screen, workspace, googleDocs, denyStudioOnce }: Props) {
  const record = useRecord();
  const records = useMemo(notebook, []);
  const conversations = useMemo(
    () =>
      createConversations(record, {
        records,
        device: screen === 'large' ? 'large' : screen === 'import' ? 'empty' : undefined,
        openTakeout: screen === 'takeout',
        googleDocs,
        denyStudioOnce,
      }),
    [record, records, screen, googleDocs, denyStudioOnce],
  );
  return (
    <ConnectStory
      key={[screen, googleDocs, denyStudioOnce].join('-')}
      workspace={workspace}
      conversations={conversations}
      library={{ initialVisit: visit(screen, records) }}
    />
  );
}

const meta = {
  title: 'Connect/Conversations',
  component: ConversationStory,
  args: { workspace: true, googleDocs: false, denyStudioOnce: false },
  argTypes: {
    screen: { table: { disable: true } },
    workspace: { control: 'boolean', name: 'Open in a workspace tab' },
    googleDocs: { control: 'boolean', name: 'Enable Google Docs export' },
    denyStudioOnce: { control: 'boolean', name: 'Decline the next Studio request' },
  },
  parameters: {
    docs: {
      description: {
        component:
          'A fictional harbour archive on one device. Choosing or dropping files opens sample exports. Saved conversations, downloads, clipboard operations and handoffs stay in the story.',
      },
    },
  },
} satisfies Meta<typeof ConversationStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SavedWorkspace: Story = { args: { screen: 'saved' } };

/** Fifty-one records. A selection can span two full pages and the last saved activity. */
export const LargeLibrary: Story = { args: { screen: 'large' } };

/** Choose files for three temporary conversations and a damaged file. Choose them again to inspect duplicates. */
export const FirstImport: Story = { args: { screen: 'import', workspace: false } };

/** The side panel and workspace import the same file. Discarding a temporary copy must leave the saved one. */
export const SharedDevice: Story = {
  args: { screen: 'import', workspace: false },
  play: async ({ canvas, userEvent }) => {
    const click = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    const chooseLedger = async () => {
      await userEvent.click(
        await canvas.findByRole('checkbox', { name: /^Select Reading the ferry dispatch ledger.*Temporary/ }),
      );
      await click('Manage');
    };
    await click('Choose files');
    await chooseLedger();
    await click('Open saved conversations in a new tab');
    await click('Choose files');
    await chooseLedger();
    await click('Keep 1 locally');
    await canvas.findByRole('button', { name: /Reading the ferry dispatch ledger.*Saved/ });
    await click('Back to side panel');
    await click('Remove');
    await click('Discard temporary');
    await waitFor(() =>
      expect(canvas.queryByRole('button', { name: /Reading the ferry dispatch ledger/ })).not.toBeInTheDocument(),
    );
    await click('Refresh locally saved items');
    await expect(await canvas.findByRole('button', { name: /Reading the ferry dispatch ledger.*Saved/ })).toBeVisible();
  },
};

/** The last two answers share a parent. Only the clock drift branch has an original image to bundle. */
export const ChatGptBranches: Story = { name: 'ChatGPT branches', args: { screen: 'branches' } };

// The source marks the first answer current. Only the final sibling mentions voices beyond its short label.
export const LateBranch: Story = {
  args: { screen: 'alternates' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole('combobox', { name: 'Include' }));
    await userEvent.click(await body.findByRole('option', { name: 'Branch through message' }));
    await userEvent.click(canvas.getByRole('button', { name: /^Message/ }));
    await userEvent.type(await body.findByRole('searchbox', { name: 'Find a message' }), 'voices');
    await userEvent.click(body.getByRole('button', { name: /^#10 · ChatGPT/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Preview 2 messages' }));
    const excerpt = await canvas.findAllByRole('article');
    await expect(excerpt).toHaveLength(2);
    await expect(excerpt[1]!).toHaveTextContent(/#10 · ChatGPT · Parent #1.*Mark the voices on the master reel/);
  },
};

/** A Google Takeout activity with no chat link or recorded response. */
export const IncompleteGemini: Story = { args: { screen: 'takeout' } };

/** The name and email in the question need literal replacements in addition to anonymous speaker labels. */
export const AnonymizeParticipants: Story = { args: { screen: 'anonymize' } };

/** Inspect the reading guide’s table, quotation, code, list and formula in the reviewed JSON. */
export const LongResearch: Story = { name: 'Long formatted research', args: { screen: 'research', googleDocs: true } };

export const ReviewCopy: Story = { args: { screen: 'preview' } };
export const CompareAnswers: Story = { args: { screen: 'compare' } };

/** Opening a review must keep the chosen response and the assessment available for revision. */
export const ComparisonReturn: Story = {
  args: { screen: 'compare' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const note = 'Check the clock against the recording.';
    await userEvent.click(canvas.getByRole('combobox', { name: 'Message 1' }));
    await userEvent.click(await body.findByRole('option', { name: /^#4 · ChatGPT/ }));
    await userEvent.type(canvas.getByRole('textbox', { name: 'Review' }), note);
    await userEvent.click(canvas.getByRole('button', { name: 'Review as a new conversation' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Comparison' }));
    await expect(canvas.getByRole('combobox', { name: 'Message 1' })).toHaveTextContent(/^#4 · ChatGPT/);
    await expect(canvas.getByRole('textbox', { name: 'Review' })).toHaveValue(note);
    await expect(canvas.getByRole('button', { name: 'Review as a new conversation' })).toHaveFocus();
  },
};
export const ContinueInAnotherAi: Story = { name: 'Continue in another AI', args: { screen: 'context' } };

/** Send the reviewed copy. The Studio permission control can also decline the first attempt. */
export const StudioHandoff: Story = { args: { screen: 'studio' } };

/** The first site access request was declined. Send the same JSON again to complete the handoff. */
export const StudioRetry: Story = { args: { screen: 'retry' } };
