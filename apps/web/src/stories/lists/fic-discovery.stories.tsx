import type { FicItem } from '@rezics/operations/fic';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState, type ComponentProps } from 'react';
import { action } from 'storybook/actions';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { prepareFicShelf } from '../../kernel/fake/fic';
import { prepareGameShowcase } from '../../kernel/fake/game-showcase';
import { visualNovel } from '../../kernel/fixtures/game-showcase';
import { peopleReadingIds } from '../../kernel/fake/people-reading';
import accounts from '../../kernel/recorded/accounts.json';
import { FicDiscovery, FicYear } from '../../library/fic/discovery';
import { discoveryNames, ficEntry } from '../../library/fic/discovery/entry';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { PageStory, PatternStory } from '../page';

type Shelf = ComponentProps<typeof FicDiscovery>['shelf'];
const id = (n: number) => '0193f000-0000-7000-8000-' + String(n).padStart(12, '0');
const year = new Date().getFullYear();
const date = (month: number, y = year) => String(y) + '-' + String(month).padStart(2, '0') + '-03';
const finish = (month: number, y = year) => ({
  status: 'finished' as const,
  startedAt: date(month, y),
  finishedAt: date(month, y),
});
const character = peopleReadingIds.character;
const root: FicItem = {
  id: id(1),
  revision: 1,
  label: 'A borrowed umbrella',
  author: 'Rowan',
  version: 'Original',
  fandom: 'Letters from the harbour',
  characters: ['Rowan', 'Lin', 'Sora'],
  relationship: 'Lin & Rowan',
  language: 'en',
  tags: ['Reconciliation', 'Rain'],
  completion: 'complete',
  warnings: [],
  words: 1650,
  fandomId: visualNovel.id,
  characterIds: [character],
  canon: { unit: 'chapter', version: 'Book 1', chapter: 8 },
  waiting: { unit: 'chapter', version: 'Book 1', chapter: 8 },
  reason: 'One umbrella and no speeches.',
  note: 'Private edits for the next visit.',
  postIds: [id(70)],
  readings: [finish(8, year - 1), finish(2), finish(4)],
  createdAt: '2025-01-03T00:00:00.000Z',
  updatedAt: '2025-01-04T00:00:00.000Z',
};
const { warnings: _warnings, ...withoutWarnings } = root;
const page: FicItem[] = [
  root,
  { ...withoutWarnings, characterIds: [], id: id(2), label: 'One more stop', author: 'Mira', readings: [finish(2)] },
  {
    ...root,
    characterIds: [],
    id: id(3),
    label: 'Seaward',
    relationship: 'Rowan / Lin',
    author: 'Orla',
    warnings: ['Loss'],
    readings: [{ status: 'finished', startedAt: date(2) }],
  },
  {
    ...root,
    characterIds: [],
    id: id(4),
    label: 'The night boat',
    relationship: 'Lin / Rowan',
    author: 'Orla',
    words: 9400,
    readings: [finish(2), finish(3)],
  },
  {
    ...root,
    id: id(5),
    label: 'Hidden until chapter nine',
    waiting: { unit: 'chapter', version: 'Book 1', chapter: 9 },
    readings: [],
  },
  ...[
    'Low tide',
    'Ticket booth',
    'Sea glass',
    'Sunrise',
    'Quiet waters',
    'After the bell',
    'North of here',
    'Open house',
    'On the rocks',
    'Snow in March',
    'Old maps',
    'Last orders',
    'Ferry',
    'Drydock',
    'Landing',
  ].map((label, index) => ({
    ...root,
    characterIds: [],
    id: id(6 + index),
    label,
    relationship: 'Lin / Rowan',
    author: 'Rowan',
    completion: 'ongoing' as const,
    tags: ['Coastal life'],
    postIds: [],
    readings: [finish((index % 10) + 1)],
  })),
];
const later = {
  ...root,
  id: id(21),
  label: 'After the tide',
  author: 'Pavel',
  tags: ['One last crossing'],
  readings: [finish(5)],
};
function fixture(interrupt: boolean, long: boolean): Shelf {
  let pending = interrupt;
  return {
    kind: 'account',
    isCurrent: () => true,
    async list({ cursor }) {
      if (!cursor) return { items: page, next: long ? '0' : 'inlet' };
      if (long && /^\d+$/.test(cursor)) {
        const index = Number(cursor);
        const items = page.map((item, i) => ({
          ...item,
          id: id(100 + 20 * index + i),
          readings: [finish((index % 12) + 1)],
        }));
        return { items, next: index < 23 ? String(index + 1) : 'inlet' };
      }
      if (cursor === 'inlet') return { items: [], next: 'outlet' };
      if (pending) {
        pending = false;
        throw new Error('Interrupted continuation');
      }
      return { items: [later], next: null };
    },
    async get(key) {
      const row = [...page, later].find((item) => item.id === key);
      if (!row) throw new Error('No such fixture entry');
      return row;
    },
    async commit() {
      throw new Error('Read-only discovery fixture');
    },
  };
}

function Visit({
  review = false,
  interrupt = false,
  long = false,
}: {
  review?: boolean;
  interrupt?: boolean;
  long?: boolean;
}) {
  const [item, open] = useState<FicItem>();
  const shelf = useMemo(() => fixture(interrupt, long), [interrupt, long]);
  const locale = getLocale();
  const copy = discoveryNames[locale];
  return (
    <PatternStory>
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">{review ? copy.year : copy.find}</h1>
        {review ? (
          <FicYear locale={locale} shelf={shelf} onOpen={open} />
        ) : (
          <FicDiscovery locale={locale} shelf={shelf} onOpen={open} onAdd={action('Keep one for later')} />
        )}
        {item && (
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) open(undefined);
            }}
          >
            <DialogContent showCloseButton={false}>
              <DialogTitle>{item.label}</DialogTitle>
              <p>{item.reason}</p>
              <DialogClose render={<Button type="button" className="ui-control" />}>
                {m.library_selection_review_close()}
              </DialogClose>
            </DialogContent>
          </Dialog>
        )}
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Lists/Fic/Discovery and year',
  id: 'lists-fic-discovery',
  component: Visit,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Private shelf fixture with opposite pairings, friendship, an unspecified warning list, a covered title, and an empty middle page. The year includes earlier readings of one entry. Opening a result shows its saved reason. Editing belongs to the full Fic visit.',
      },
    },
  },
} satisfies Meta<typeof Visit>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Search: Story = {};
function prepareOrigin() {
  const release = prepareStoryServerRequests();
  const game = prepareGameShowcase('rich');
  const close = prepareFicShelf(page);
  return () => {
    close();
    game();
    release();
  };
}

function linkedVisit(origin: { subject: string } | { character: string }) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      prepareFixture={prepareOrigin}
      path={ficEntry(getLocale(), origin)!}
    />
  );
}

// All 20 entries name Sora. Only two link the public character, and one is waiting for chapter nine.
export const FromCharacter: Story = { render: () => linkedVisit({ character }) };
export const FromWork: Story = { render: () => linkedVisit({ subject: visualNovel.id }) };
export const Year: Story = { args: { review: true } };
export const InterruptedYear: Story = { args: { review: true, interrupt: true } };
export const LongYear: Story = { args: { review: true, long: true } };
