import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { PatternStory } from '../../../page';
import { ReadingReview } from '../../../../library/activity/reading-finish/review';
import type { ReadingPort } from '../../../../library/activity/reading-finish/port';
import type { ProgressSessionCore } from '../../../../library/activity/progress/progress-reads';

const meta = {
  title: 'Library/Progress/Finish a book',
  id: 'library-progress-finish-a-book',
  excludeStories: ['readingFixture'],
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path={`/library/progress?subjectId=${subjectId}`}>
        <Story />
      </PatternStory>
    ),
  ],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000042';
const versionSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000043';
const label = 'The Atlas of Borrowed Days';
const allowed = { allowed: true, reason: null };
const subject = { id: subjectId, type: 'schema:Book', types: ['schema:Book'], label, cover: null };
function session(n: number): ProgressSessionCore {
  return {
    id: '0192f3a0-6c1e-7b2a-9d4e-0000000000' + String(n).padStart(2, '0'),
    subjectId,
    subject,
    versionSubjectId,
    versionSubject: {
      id: versionSubjectId,
      type: 'bf:Instance',
      types: ['bf:Instance'],
      label: 'Illustrated edition · 2018',
      cover: null,
    },
    mode: 'scalar_amount',
    unit: 'page',
    unitLabel: 'pages',
    state: 'active',
    revision: 4,
    amount: String(221 - n),
    total: '240',
    completedUnitCount: 0,
    locator: null,
    position: null,
    startedAt: new Date(Date.UTC(2026, 10, 30 - n, 10)).toISOString(),
    completedAt: null,
    allowedActions: { open: allowed, complete: allowed, edit: allowed, abandon: allowed },
  };
}

export function readingFixture(mode: 'repeat' | 'past' | 'uncertain' | 'shelf'): ReadingPort {
  let retry: string | undefined;
  let finished = false;
  return {
    list: async (cursor) =>
      mode === 'past' || mode === 'shelf'
        ? { sessions: [], next: null }
        : cursor
          ? { sessions: [session(21)], next: null }
          : { sessions: Array.from({ length: 20 }, (_, index) => session(index + 1)), next: 'next' },
    journal: async (sessionId) => ({
      sessionId,
      revision: 2,
      startDate: { year: 2026, month: 3 },
      finishDate: null,
      reflection: 'I kept coming back to the map on the flyleaf.',
      assessment: { units: 0, meaningRevision: 1 },
    }),
    shelf: async () => ({
      entry: { subjectId, revision: 6, state: 'in_progress', audience: 'private' },
      entryStateLabel: 'Reading',
      stateOptions: [
        { id: 'in_progress', label: { text: 'Reading', lang: 'en' } },
        { id: 'completed', label: { text: 'Finished', lang: 'en' } },
      ],
    }),
    finish: async (input) => {
      const sessionId = input.existing?.sessionId ?? session(22).id;
      if (mode === 'shelf' && finished) return { kind: 'changed', step: 'complete', sessionId };
      finished = true;
      if (mode === 'uncertain' && !retry) {
        retry = JSON.stringify(input);
        return { kind: 'uncertain', step: 'journal', sessionId };
      }
      if (retry && retry !== JSON.stringify(input)) return { kind: 'changed', step: 'journal', sessionId };
      return { kind: 'verified', step: 'verify', sessionId, count: '18' };
    },
    change: async (input) => {
      if (mode === 'shelf') {
        if (!retry) {
          retry = JSON.stringify(input);
          return 'uncertain';
        }
        if (retry !== JSON.stringify(input)) return 'changed';
      }
      return { subjectId, revision: 7, state: input.state!, audience: input.audience! };
    },
  };
}

function ReadingExample({ mode }: { mode: Parameters<typeof readingFixture>[0] }) {
  const [port] = useState(() => readingFixture(mode));
  const [open, setOpen] = useState(true);
  const control = useRef<HTMLButtonElement>(null);
  return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-semibold">{label}</h1>
      <Button type="button" ref={control} onClick={() => setOpen(true)}>
        {m.reading_finish_action()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => control.current ?? false}
        title={m.reading_finish_action()}
        description={label}
        closeLabel={m.library_entry_reading_close()}
      >
        <ReadingReview
          subjectId={subjectId}
          port={port}
          current={() => true}
          canCreate
          canChangeShelf
          defaultAudience="private"
          onResult={() => {}}
        />
      </ResponsiveDialog>
    </main>
  );
}
export const Repeat: Story = { render: () => <ReadingExample mode="repeat" /> };
export const Past: Story = { render: () => <ReadingExample mode="past" /> };
export const LostReply: Story = { render: () => <ReadingExample mode="uncertain" /> };
export const InterruptedShelf: Story = { render: () => <ReadingExample mode="shelf" /> };
