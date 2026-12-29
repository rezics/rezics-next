import { expect, waitFor } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ConnectStory } from '../connect-story';
import { useRecord } from '../record';
import { createTab } from './tab';
import {
  weeklyHighlights,
  seminar,
  courseSets,
  interruptedReading,
  searchCopies,
  searchSets,
  wiki,
  annotated,
  highlighted,
  fieldJournal,
  readLater,
  sets,
  interrupted,
} from './fixtures';
import { correctedCopies } from './corrected';
import { createCapture } from './runtime';
import { createConversations } from '../conversations/runtime';

const views = [
  'saved',
  'corrected',
  'annotation',
  'article',
  'empty',
  'subjects',
  'survey',
  'journal',
  'later',
  'resume',
  'highlights',
  'weekly',
  'course',
  'find',
  'tab',
  'interrupted',
] as const;

const sampleClips = new Map<string, typeof readLater>([
  ['corrected', correctedCopies],
  ['empty', []],
  ['journal', fieldJournal],
  ['survey', fieldJournal.filter((clip) => clip.id.startsWith('north-pier-'))],
  ['later', readLater],
  ['resume', interruptedReading],
  ['highlights', highlighted],
  ['weekly', weeklyHighlights],
  ['course', seminar],
  ['find', searchCopies],
]);

function Clipper({ view }: { view: (typeof views)[number] }) {
  const record = useRecord();
  const [services] = useState(() =>
    createCapture(record, {
      clips: sampleClips.get(view),
      tab: view === 'resume' ? createTab({ ...wiki, passage: 'Water levels vary from port to port.' }) : undefined,
      sets:
        view === 'course'
          ? courseSets
          : view === 'find'
            ? searchSets
            : view === 'empty' || view === 'corrected'
              ? []
              : view === 'interrupted'
                ? interrupted
                : sets,
      failReadOnce: view === 'interrupted',
    }),
  );
  const [conversations] = useState(() => {
    const device = createConversations(record, { device: view === 'survey' ? 'survey' : undefined });
    if (view === 'interrupted')
      device.copy = async () => {
        throw Error('Clipboard unavailable.');
      };
    return device;
  });
  const initialAction = view === 'survey' ? 'subjects' : view === 'article' || view === 'subjects' ? view : 'saved';
  return (
    <ConnectStory
      section="clip"
      clipLibrary={view === 'tab'}
      conversations={conversations}
      captureServices={services}
      capture={{ initialAction, initialClip: view === 'annotation' ? annotated : undefined }}
    />
  );
}

const meta = {
  title: 'Connect/Web clipper',
  component: Clipper,
  args: { view: 'saved' },
  render: (args) => <Clipper key={args.view} {...args} />,
  argTypes: {
    view: { control: 'select', options: views },
  },
  parameters: {
    docs: {
      description: {
        component:
          'This fictional device holds a passage, a game citation and field notes. Changes stay in this example. Use Website integration for the paired page, text selection and template picker.',
      },
    },
  },
} satisfies Meta<typeof Clipper>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SavedResearch: Story = { name: 'Saved research' };
export const CorrectedPage: Story = {
  args: { view: 'corrected' },
  parameters: {
    docs: {
      description: {
        story:
          'Open the June Harbor survey. Compare copies and choose the marked May copy on page two. Check the evening occurrence, the revised ferry time and the missing signal.',
      },
    },
  },
};
export const FindText: Story = {
  args: { view: 'find' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose Find text and look for “bell reached”. Compare both Channel logs. Narrow to Jetty survey. On match 2, choose Highlight match, resume and discard the earlier draft, then save this match. Compare the overlap on match 3. Try “keeper” in My notes.',
      },
    },
  },
};
export const ReadLater: Story = {
  args: { view: 'later' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose Read later → In progress. Resume the sound walk, mark it read and return. Undo, then use Unread and Single part to compare two copies and reach the next page.',
      },
    },
  },
};
export const InterruptedReading: Story = {
  args: { view: 'resume' },
  parameters: {
    docs: {
      description: {
        story:
          'In Read later, reopen the last repeated line of the sound walk. Finish the draft on the earlier take and jump back to Saved place. Try Find passage on the Wikipedia copy of Tides after the source changed.',
      },
    },
  },
};
export const ReadSet: Story = {
  args: { view: 'course' },
  parameters: {
    docs: {
      description: {
        story:
          'Open Sound seminar under Research sets. Read from clip 2, turn to part 2 and save your place. Compare July with April. Return to the set and resume. Spring seminar has a missing clip at the saved place.',
      },
    },
  },
};
export const ReadingNote: Story = {
  args: { view: 'weekly' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose Highlights. Check all three Channel log passages, go to the next page and check the evening recording. In Reading note, include the last signal’s note and move it up twice. Compare Reading order and Undo with the Markdown preview.',
      },
    },
  },
};
export const Highlights: Story = {
  args: { view: 'highlights' },
  parameters: {
    docs: {
      description: {
        story:
          'Search Highlights for “evening”. Compare the last two identical lines in the recording, mark the earlier one and review a copy without the private note.',
      },
    },
  },
};
export const LibraryTab: Story = { args: { view: 'tab' } };
export const InterruptedReview: Story = {
  args: { view: 'interrupted' },
  parameters: {
    docs: {
      description: {
        story:
          'Open Pier survey in Research sets. Retry the failed read, remove the missing entry and try copying without clipboard access.',
      },
    },
  },
};
export const PrivateAnnotation: Story = { args: { view: 'annotation' } };

export const ReviewAnotherClip: Story = {
  tags: ['!dev'],
  args: { view: 'annotation' },
  play: async ({ canvas, userEvent }) => {
    const review = async () => userEvent.click(await canvas.findByText(/^Copy for Notes/));
    const notebook = () => canvas.getByRole('link', { name: 'New notebook note' });
    const annotation = () => canvas.getByRole('checkbox', { name: /Include my annotation/ });
    const destination = import.meta.env.REZICS_WEB_ORIGIN + '/en/knowledge/new';
    await review();
    await expect(notebook()).toHaveAttribute('href', destination + '?subjectId=' + annotated.subjectId);
    await userEvent.click(annotation());
    await userEvent.click(canvas.getByRole('button', { name: 'Copy Markdown' }));
    await canvas.findByText('Markdown copied.');
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss preview action' }));

    await userEvent.click(canvas.getByRole('button', { name: 'Saved clips' }));
    await userEvent.click(await canvas.findByRole('button', { name: /Two ports.*Ferry times/ }));
    await review();
    await expect(canvas.getByRole('link', { name: 'New private memo' })).toHaveAttribute('href', destination);
    await expect(notebook()).toHaveAttribute('href', destination + '?destination=notebook');
    await expect(annotation()).not.toBeChecked();
    await expect(canvas.queryByText('Markdown copied.')).not.toBeInTheDocument();
    const preview = canvas.getByRole('textbox', { name: 'Markdown preview' }) as HTMLTextAreaElement;
    await expect(preview.value).not.toMatch(/harbor-club|My note/);
    await userEvent.click(canvas.getByRole('checkbox', { name: /source URL/ }));
    await expect(preview.value).toContain('reader=harbor-club');
  },
};

export const ArticlePreview: Story = {
  name: 'Preview an article clip',
  args: { view: 'article' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Article / }));
    await canvas.findByRole('button', { name: 'Save on device' });
  },
};
export const RelatedOnThisDevice: Story = {
  args: { view: 'subjects' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Subject search' }), 'Tides');
    await userEvent.click(canvas.getByRole('button', { name: 'Search this device' }));
    await canvas.findByRole('button', { name: /^Listening to the breakwater/ });
  },
};
/** Chats and clips use separate continuations. Changing lists must preserve the other page. */
export const RelatedSurvey: Story = {
  args: { view: 'survey' },
  play: async ({ canvas, userEvent }) => {
    const title = /Old ferry steps · horn at 10:12/;
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Subject search' }), 'Coast survey');
    await userEvent.click(canvas.getByRole('button', { name: 'Search this device' }));
    const clips = await canvas.findByRole('button', { name: 'Saved clips and notes' });
    await userEvent.click(canvas.getByRole('button', { name: 'Next conversations' }));
    await canvas.findByRole('link', { name: title });
    await userEvent.click(clips);
    const logs = await canvas.findAllByRole('button', { name: /^North pier tide log/ });
    await userEvent.click(logs[0]!);
    await userEvent.click(logs[1]!);
    const sources = canvas.getAllByRole('link', { name: /Coast survey ↗/ });
    await expect(sources[0]).toHaveAttribute('href', 'https://survey.example/north-pier/21');
    await expect(sources[1]).toHaveAttribute('href', 'https://survey.example/north-pier/20');
    await userEvent.click(logs[0]!);
    await expect(canvas.getByRole('link', { name: /Coast survey ↗/ })).toBe(sources[1]);
    await userEvent.click(canvas.getByRole('button', { name: 'Next clips and notes' }));
    await userEvent.click(await canvas.findByRole('button', { name: /^North pier tide log/ }));
    await expect(await canvas.findByRole('link', { name: /Coast survey ↗/ })).toHaveAttribute(
      'href',
      'https://survey.example/north-pier/1',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Saved conversations' }));
    await userEvent.click(canvas.getByRole('link', { name: title }));
    await canvas.findByRole('heading', { name: title });
  },
};
export const FirstVisit: Story = { args: { view: 'empty' } };

export const ReturnToSearch: Story = {
  args: { view: 'journal' },
  play: async ({ canvas, userEvent }) => {
    const search = canvas.getByRole('searchbox', { name: 'Search saved clips' });
    await userEvent.type(search, 'Field notes');
    const next = await canvas.findByRole('button', { name: 'Next' });
    await waitFor(() => expect(next).toBeEnabled());
    await userEvent.click(next);
    await userEvent.click(await canvas.findByRole('button', { name: /Two ports/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Saved clips' }));
    const entry = await canvas.findByRole('button', { name: /Two ports/ });
    await expect(entry).toHaveFocus();
    await expect(canvas.getByRole('searchbox', { name: 'Search saved clips' })).toHaveValue('Field notes');
    await expect(canvas.queryByText('Tides on Steam')).not.toBeInTheDocument();
    await expect(canvas.getByText('Page 2')).toBeVisible();
  },
};

// The same quotation from two sites must keep the right disclosure choices after reordering.
export const ReviewAcrossFilters: Story = {
  tags: ['!dev'],
  play: async ({ canvas, userEvent }) => {
    const search = canvas.getByRole('searchbox', { name: 'Search saved clips' });
    await userEvent.click(await canvas.findByRole('checkbox', { name: /Select Tides · en.wikipedia/ }));
    await userEvent.type(search, 'survey.example');
    await canvas.findByText('1 selected elsewhere');
    await userEvent.click(canvas.getByRole('checkbox', { name: /Select Tides · survey/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Review' }));
    const preview = (await canvas.findByRole('textbox', { name: 'Markdown preview' })) as HTMLTextAreaElement;
    await expect(preview.value).toContain('Wikipedia contributors');
    await expect(preview.value).toContain('Mina Park');
    await expect(preview.value).not.toMatch(/harbor-club|field-trip|My note|Tides on Steam/);
    await userEvent.click(canvas.getAllByRole('checkbox', { name: /Include my annotation/ })[1]!);
    await userEvent.click(canvas.getByRole('button', { name: 'Move clip 2 up' }));
    await expect(preview.value.indexOf('return ferry')).toBeLessThan(preview.value.indexOf('Wikipedia contributors'));
    await expect(preview.value).toContain('return ferry');
    await expect(preview.value).not.toMatch(/harbor clocks|harbor-club/);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove clip 1 from selection' }));
    await expect(preview.value).not.toMatch(/Mina Park|return ferry/);
    await expect(canvas.getByRole('link', { name: 'New notebook note' })).toHaveAttribute(
      'href',
      import.meta.env.REZICS_WEB_ORIGIN + '/en/knowledge/new?subjectId=' + annotated.subjectId,
    );
  },
};
