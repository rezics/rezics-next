import {
  assessReadingChoice,
  type ChoiceBook,
  type ReadingChoicePage,
  type ReadingSelection,
} from '@rezics/client/reading-choice';
import type { ReadingSignals } from '@rezics/operations/reading-signals';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { HostedTransport } from '../../ai/hosted-access';
import { useHostedFixture } from '../../ai/hosted-fixture';
import { bookId } from '../../kernel/fixtures/book-showcase';
import { discoveryArtwork } from '../../kernel/fixtures/manga-anime-discovery-artwork';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PatternStory } from '../../stories/page';
import { choiceCopy } from './copy';
import type { ChoicePort } from './port';
import { BookChoice } from './view';

const meta = {
  title: 'Books/Pick a book',
  id: 'books-choice',
  parameters: {
    docs: {
      description: {
        component: 'Simulated shelf, catalogue, interrupted scan and queue confirmations. No live model or account.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const titles = [
  '河畔的修理铺',
  '慢船到春天',
  '候鸟来信',
  '在星期三见面',
  '白昼旅行社',
  '夏日书信',
  '慢船到春天',
  '海风面包店',
];
const images = [3, 8, 10, 9, 4, 6, 5, 2];
const viewer = bookId(31);

function candidate(n: number, personal: boolean): ChoiceBook {
  const title = titles[n]!;
  const owned = personal && n > 1;
  return {
    title,
    subjectId: bookId(60 + n),
    type: n === 0 ? 'schema:Book' : 'bf:Instance',
    workId: bookId(n === 0 ? 60 : n === 6 ? 81 : 80 + n),
    workTitle: title,
    cover: discoveryArtwork('0193c100-0001-7000-8000-' + String(images[n]).padStart(12, '0'), '#8d9088'),
    languages: n === 3 ? null : ['zh-Hans'],
    characterCount: n === 4 ? 200001 : n === 7 ? 200000 : 114300 + n * 1569,
    owned: personal ? owned : null,
    purchased: personal ? (n === 5 ? null : n >= 6) : null,
    planned: personal ? n % 2 === 1 : null,
    read: personal ? n === 0 : null,
    started: personal ? n === 0 : null,
  };
}

function opinions(n: number, subjectId: string): ReadingSignals {
  return {
    subjectId,
    readers: 9,
    moods: [
      { value: 'lighthearted', count: 7 },
      { value: 'funny', count: 4 },
    ],
    pace: [{ value: 'steady', count: 5 }],
    focus: [{ value: 'character', count: 3 }],
    difficulty: [],
    dnfReason: [],
    warnings: n === 2 ? [{ warning: 'tragedy', intensity: 'moderate', count: 1 }] : [],
    creator: n === 2 || n === 7 ? { warnings: [] } : null,
    noWarnings: n === 3 ? 0 : 6,
  };
}

function windowOf({ cursor, source, plan, includeLibrary }: ReadingSelection): ReadingChoicePage {
  const at = Number(cursor ?? 0);
  const page: ReadingChoicePage = {
    examinedSubjects: [],
    matches: [],
    uncertain: [],
    rejected: 0,
    exclusions: {},
    next: at < 4 ? String(at + 1) : null,
    unavailable: 0,
  };
  for (const n of [[], [0, 1], [2, 3, 4], [5], [6, 7]][at] ?? []) {
    const book = candidate(n, !!includeLibrary || source.kind !== 'catalogue');
    if ((source.kind === 'owned' && !book.owned) || (source.kind === 'planned' && !book.planned)) continue;
    page.examinedSubjects.push(book.subjectId);
    const { evidence, rejected } = assessReadingChoice(book, opinions(n, book.subjectId), plan);
    if (rejected.length) {
      page.rejected++;
      for (const key of rejected) page.exclusions[key] = (page.exclusions[key] ?? 0) + 1;
    } else if (evidence.missing.length) page.uncertain.push(evidence);
    else page.matches.push(evidence);
  }
  return page;
}

function fixture(guest: boolean, interrupt: boolean): ChoicePort {
  let failed = false;
  let prior: string | undefined;
  let revision = 3;
  return {
    viewer: guest ? null : viewer,
    capabilities: { catalogue: true, lists: false, progress: !guest, shelf: !guest, overlay: !guest },
    current: () => true,
    async load(selection, signal) {
      signal.throwIfAborted();
      if (interrupt && !failed && selection.cursor === '2') {
        failed = true;
        return { kind: 'unavailable' };
      }
      return { kind: 'page', page: windowOf(selection) };
    },
    ...(!guest && {
      taste: async (year: number) => ({
        year,
        basedOn: 19,
        moodAnswers: 18,
        paceAnswers: 11,
        moods: ['lighthearted' as const],
        pace: 'steady' as const,
      }),
      readQueue: async () => revision,
      add: async (change: Parameters<NonNullable<ChoicePort['add']>>[0]) => {
        if (interrupt && !prior) {
          prior = change.idempotencyKey;
          return 'unknown';
        }
        if ((prior && change.idempotencyKey !== prior) || change.revision !== revision) return 'changed';
        revision++;
        prior = undefined;
        return 'saved';
      },
    }),
  };
}

function Example({ guest = false, interrupt = false }: { guest?: boolean; interrupt?: boolean }) {
  const [port] = useState(() => fixture(guest, interrupt));
  const copy = choiceCopy[getLocale()];
  return (
    <PatternStory visitor={guest ? 'Signed Out' : 'Signed In'} accountId={viewer}>
      <Dialog defaultOpen>
        <DialogTrigger render={<Button type="button" />}>{m.book_pick()}</DialogTrigger>
        <DialogContent className="max-h-[92dvh] min-w-0 gap-3 overflow-y-auto sm:max-w-2xl">
          <DialogTitle className="ui-overlay-heading pe-8">{m.book_pick()}</DialogTitle>
          <BookChoice port={port} start={guest ? 'catalogue' : 'shelf'} draft={guest ? '' : copy.example} />
        </DialogContent>
      </Dialog>
    </PatternStory>
  );
}

function Comparison({ scenario = 'answer' }: { scenario?: 'answer' | 'waiting' | 'lost' }) {
  const request = useHostedFixture('answer');
  const compare = useHostedFixture(scenario);
  return (
    <HostedTransport
      value={(command, signal) =>
        command.kind !== 'access' && command.task.purpose === 'book_shortlist'
          ? compare(command, signal)
          : request(command, signal)
      }
    >
      <Example />
    </HostedTransport>
  );
}

export const PlatformComparison: Story = { render: () => <Comparison /> };
export const PendingComparison: Story = { render: () => <Comparison scenario="waiting" /> };
export const InterruptedComparison: Story = { render: () => <Comparison scenario="lost" /> };

export const MyShelf: Story = { render: () => <Example /> };
export const Guest: Story = { render: () => <Example guest /> };
export const Interrupted: Story = { render: () => <Example interrupt /> };
