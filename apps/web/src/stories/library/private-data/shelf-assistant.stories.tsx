import type { EntryAnnotationCorrectionPage, EntryAnnotationCorrectionSelection, PersonalEntry } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState, type ComponentProps } from 'react';
import { PriorityDialog } from '../../../library/selected-entry-correction/assistant';
import { intended } from '../../../library/selected-entry-correction/contract';
import { SelectedCorrection } from '../../../library/selected-entry-correction/controller';
import { PatternStory } from '../../page';

const meta = {
  title: 'Library/Private Data/Shelf assistant',
  id: 'patterns-library-shelf-assistant',
  parameters: { layout: 'padded' },
} satisfies Meta;
export default meta;

type Visit = NonNullable<ComponentProps<typeof PriorityDialog>['visit']>;
const titles = ['Kokoro', 'I Am a Cat', 'The Tale of Genji', 'Norwegian Wood', 'The Little Prince', 'Kokoro'];
const targets = titles.map((title, index) => {
  const subjectId = 'book-' + index;
  const edition = index === 0 ? '2018 edition' : index === 5 ? 'Illustrated edition' : '';
  return {
    title,
    entry: { subjectId, revision: index + 1, incarnationId: 'entry-' + index, changeKey: '', removeKey: '' },
    cursor: index < 4 ? null : 'following',
    inventory: {
      subjectId,
      title,
      type: 'bf:Instance',
      edition,
      status: 'planned',
      added: '',
      finished: '',
      lastActivity: '',
    },
  };
});

// Retain the native controller and human confirmation. Only its bounded reads and receipts run in memory.
type Scenario = 'normal' | 'changed' | 'interrupted';

function fixture(entries: Map<string, PersonalEntry>, refreshEntries: () => Promise<void>, scenario: Scenario): Visit {
  let reads = 0;
  return {
    source: {
      viewer: 'story-reader',
      current: () => true,
      address: { type: null, state: 'planned', locale: 'en', orderBy: 'createdAt', direction: 'desc' },
      targets,
    },
    current: () => true,
    lease: { current: false, listeners: new Set() },
    refreshEntries,
    check: async ({ targets: checked }) =>
      scenario === 'changed' && ++reads > 1 && checked.includes(targets[0]!) ? [targets[0]!.entry.subjectId] : [],
    prepare: async (_, current, refresh) => {
      let selected: EntryAnnotationCorrectionSelection[] = [];
      const saved = new Set<string>();
      let cancelled = false;
      let interrupted = scenario === 'interrupted';
      const page = (number: number): EntryAnnotationCorrectionPage => ({
        reviewId: 'example',
        epoch: 'example',
        state: cancelled ? 'cancelled' : saved.size === selected.length ? 'confirmed' : 'open',
        createdAt: '2026-10-27T10:00:00Z',
        expiresAt: '2026-10-27T10:15:00Z',
        total: selected.length,
        page: number,
        pageCount: Math.ceil(selected.length / 4),
        nextPage: selected.length > (number + 1) * 4 ? number + 1 : null,
        items: selected.slice(number * 4, number * 4 + 4).map(({ note, priority, ...item }) => ({
          selected: item,
          eligibility: 'ready',
          current: entries.get(item.subjectId)!,
          operation: { note, priority },
          outcome: saved.has(item.subjectId) ? 'accepted' : 'not-started',
        })),
      });
      return new SelectedCorrection(
        {
          send: async (command) => {
            if (command.kind === 'cancel') {
              cancelled = true;
              return {
                kind: 'ready',
                value: { reviewId: 'example', epoch: 'example', state: 'cancelled', expiresAt: page(0).expiresAt },
              };
            }
            if (command.kind === 'create') {
              selected = command.items;
              return { kind: 'ready', value: page(0) };
            }
            if (interrupted) {
              // The first confirmation never reaches the server. Only an explicit retry may send it again.
              interrupted = false;
              throw new TypeError('Connection interrupted');
            }
            const row = selected[command.body.position]!;
            const previous = entries.get(row.subjectId)!;
            saved.add(row.subjectId);
            entries.set(row.subjectId, {
              ...previous,
              annotationRevision: previous.annotationRevision + 1,
              priority: intended(previous.priority, row.priority),
              note: intended(previous.note, row.note),
            });
            return { kind: 'ready', value: page(Math.floor(command.body.position / 4)) };
          },
          read: async (_, number) => ({ kind: 'ready', value: page(number) }),
          personal: async (subjectId) => ({ kind: 'ready', entry: entries.get(subjectId)! }),
        },
        current,
        refresh,
      );
    },
  };
}

function Shelf({ scenario = 'normal' }: { scenario?: Scenario }) {
  const [entries] = useState(
    () =>
      new Map<string, PersonalEntry>(
        targets.map(({ entry }) => [
          entry.subjectId,
          {
            subjectId: entry.subjectId,
            priority: 18,
            note: 'Bring to the next club meeting.',
            annotationRevision: 1,
            annotationUpdatedAt: null,
            sourceObservations: [],
          },
        ]),
      ),
  );
  const [visit, setVisit] = useState<Visit | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <main className="mx-auto max-w-xl space-y-4">
      <h1 className="font-semibold">Planned reading</h1>
      <p>Six checked titles from two pages. Changes stay in this example.</p>
      <ol className="divide-y">
        {targets.map(({ title, entry, inventory }) => (
          <li key={entry.subjectId} className="flex items-start justify-between gap-2 py-2">
            <span>
              {title} {inventory.edition}
            </span>
            <span>Priority {entries.get(entry.subjectId)?.priority}</span>
          </li>
        ))}
      </ol>
      <Button ref={opener} onClick={() => setVisit(fixture(entries, async () => {}, scenario))}>
        Suggest priorities
      </Button>
      <PriorityDialog visit={visit} close={() => setVisit(null)} finalFocus={() => opener.current ?? false} />
    </main>
  );
}

export const SelectedPriorities: StoryObj<typeof meta> = {
  render: () => (
    <PatternStory visitor="Signed In" path="/library?state=planned">
      <Shelf />
    </PatternStory>
  ),
};
export const ChangedEdition: StoryObj<typeof meta> = {
  render: () => (
    <PatternStory visitor="Signed In" path="/library?state=planned">
      <Shelf scenario="changed" />
    </PatternStory>
  ),
};
export const InterruptedConfirmation: StoryObj<typeof meta> = {
  render: () => (
    <PatternStory visitor="Signed In" path="/library?state=planned">
      <Shelf scenario="interrupted" />
    </PatternStory>
  ),
};
