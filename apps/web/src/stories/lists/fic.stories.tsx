import { FIC_READING_LIMIT, type FicDraft, type FicItem, type FicPoint } from '@rezics/operations/fic';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback } from 'react';
import { within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { ficSocial, prepareFicCommunity, savedSuggestion } from '../../kernel/fake/a-fic-community';
import { prepareFicLists } from '../../kernel/fake/a-fic-private-list';
import { prepareFicShelf } from '../../kernel/fake/fic';
import { fileCopy } from '../../library/fic/file-copy';
import { readCopy } from '../../library/fic/read-copy';
import { getLocale } from '../../paraglide/runtime.js';
import { PageStory } from '../page';

type Scenario =
  | 'reader'
  | 'guest'
  | 'empty'
  | 'conflict'
  | 'lost'
  | 'long'
  | 'notes'
  | 'paused'
  | 'pausedLong'
  | 'limit'
  | 'withdrawn'
  | 'transfer'
  | 'both'
  | 'remaining'
  | 'versions';
const point = (chapter: number): FicPoint => ({ version: 'Harbour letters · Book one', unit: 'chapter', chapter });
function records(scenario: Scenario): FicItem[] {
  if (scenario === 'empty') return [];
  if (scenario === 'paused' || scenario === 'pausedLong') return pausedSerials(scenario === 'paused' ? 27 : 527);
  const day = new Date().toISOString().slice(0, 10);
  function record(n: number, draft: FicDraft): FicItem {
    const stamp = day + 'T' + String(10 - n).padStart(2, '0') + ':00:00.000Z';
    return {
      ...draft,
      id: '01a4b700-1000-7000-8000-' + String(30000 - n).padStart(12, '0'),
      createdAt: stamp,
      updatedAt: stamp,
      revision: 1,
    };
  }
  return [
    record(0, {
      label: 'Letters from the harbour',
      author: 'River Lin',
      version: 'English translation',
      fandom: 'Harbour letters',
      readings: [{ status: 'reading', chapter: 4, startedAt: day }],
      chapters: 9,
      words: 12800,
      reason: 'A quiet story about two friends who learn to write to each other again.',
      language: 'English',
      note: 'Come back to the lighthouse scene.',
      characters: ['Lin', 'Shen'],
      relationship: 'Lin & Shen',
      warnings: [],
      completion: 'complete',
      tags: ['friendship', 'letters'],
      source: 'https://stories.example/letters-from-the-harbour',
    }),
    record(1, {
      label: 'A dry place in the rain',
      author: 'June',
      waiting: point(8),
      canon: point(8),
      language: 'English',
      warnings: [],
      words: 4200,
      completion: 'complete',
    }),
    record(2, {
      label: 'The missing lighthouse',
      version: 'Illustrated',
      waiting: point(12),
      canon: point(8),
      tags: ['reunion'],
    }),
    record(3, {
      label: 'A message from the lighthouse',
      waiting: point(8),
      canon: { version: 'Harbour letters · Animation', unit: 'episode', chapter: 8 },
    }),
    record(4, {
      label: 'Under the railway bridge',
      language: 'French',
      relationship: 'Shen / Lin',
      warnings: ['Loss'],
      author: 'F. Lai',
      readings: [
        { startedAt: '2024-12-27', finishedAt: '2024-12-28', status: 'finished', chapter: 5 },
        { startedAt: day, finishedAt: day, status: 'finished', chapter: 5, note: 'Read aloud together.' },
      ],
    }),
    savedSuggestion(7),
  ];
}

function pausedSerials(count: number): FicItem[] {
  const paused = { status: 'paused' as const, startedAt: '2024-02-12', chapter: 91 };
  const paid = { ...paused, note: 'Patreon · volume three · the clock tower before the ferry leaves.' };
  const stopped = { status: 'dropped' as const, startedAt: '2024-03-08', chapter: 2 };
  return Array.from({ length: count }, (_, index): FicItem => {
    const stamp = new Date(Date.UTC(2025, 0, 1, 0, -index)).toISOString();
    const target = index === count - 1;
    const covered = index === 2 || index === 4;
    return {
      id: '01a4b700-1000-7000-8000-' + String(30000 - index).padStart(12, '0'),
      revision: 1,
      createdAt: stamp,
      updatedAt: stamp,
      label: target
        ? 'The crossing at midnight'
        : index === 0
          ? 'Letters from the harbour'
          : 'Harbour tales · ' + index,
      completion: 'ongoing',
      ...(target && { source: 'https://stories.example/the-crossing' }),
      ...(covered && { waiting: point(9) }),
      ...(index === 2 && { canon: point(8) }),
      readings: target || covered ? [paid] : index % 2 ? [paid, stopped] : [paused],
    };
  });
}

function Screen({ scenario }: { scenario: Scenario }) {
  const prepare = useCallback(() => {
    const close = prepareStoryServerRequests();
    const release = prepareFicCommunity(
      scenario === 'both' || scenario === 'remaining' || scenario === 'withdrawn' ? scenario : undefined,
    );
    const lists = prepareFicLists('ready');
    const items = records(scenario);
    if (scenario === 'both' || scenario === 'remaining') {
      items[items.length - 1] = {
        ...savedSuggestion(7),
        label: 'My rainy day read',
        note: 'Save this for the train.',
        postIds: [ficSocial.suggestion, ficSocial.secondSuggestion],
      };
    }
    if (scenario === 'versions') {
      const older = savedSuggestion(7);
      const day = older.createdAt.slice(0, 10);
      items[items.length - 1] = { ...older, version: 'First translation' };
      for (let i = 1; i <= 20; i++)
        items.push({
          ...savedSuggestion(9),
          id: '01a2a600-1000-7000-8000-' + String(i).padStart(12, '0'),
          label: 'Reading copy ' + i,
          version: 'New translation',
          readings: [{ status: 'finished', chapter: 5, startedAt: day, finishedAt: day }],
        });
    }
    if (scenario === 'long' || scenario === 'notes')
      for (let i = 0; i < 21; i++) {
        items.push({
          ...items[0]!,
          id: '01a4a600-1000-7000-8000-' + String(i + 1).padStart(12, '0'),
          label: 'The letters we forgot to send · ' + (i + 1),
          version: 'Translation',
          readings: [],
        });
      }
    if (scenario === 'limit') {
      const readings = Array.from({ length: FIC_READING_LIMIT }, (_, i) => {
        const date = new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10);
        return { startedAt: date, finishedAt: date, status: 'finished' as const };
      });
      items[0]!.readings = [...readings.slice(0, -1), ...items[0]!.readings!];
      items[1]!.readings = readings.slice(0, -1);
      items[4]!.readings = readings;
    }
    if (scenario === 'notes') {
      const note = 'Red scarf by the ticket booth.';
      const first = { status: 'finished' as const, startedAt: '2025-08-08', finishedAt: '2025-08-09', note };
      items[2]!.readings = [first];
      items[3]!.readings = [first];
      items[items.length - 1] = {
        ...items[items.length - 1]!,
        id: '0193f000-0000-7000-8000-000000000021',
        label: 'A ticket for the night train',
        version: 'Second translation',
        source: 'https://stories.example/ticket-for-the-night-train',
        note: 'The ticket booth changes between editions.',
        readings: [
          first,
          { ...first, note: 'Read the last letter again.' },
          { ...first, startedAt: '2026-01-03', finishedAt: '2026-01-04' },
          { status: 'paused', startedAt: '2026-01-05', note: 'After the last ferry.' },
        ],
      };
    }
    const done = prepareFicShelf(items, scenario === 'lost' || scenario === 'conflict' ? scenario : undefined);
    return () => {
      done();
      lists();
      release();
      close();
    };
  }, [scenario]);
  const path = '/collections?view=fic' + (scenario === 'transfer' ? '&task=transfer' : '');
  return scenario === 'guest' ? (
    <PageStory path={path} visitor="Signed Out" prepareFixture={prepare} />
  ) : (
    <PageStory
      path={path}
      visitor="Signed In"
      credentialMode="session"
      accountId={ficSocial.reader}
      prepareFixture={prepare}
    />
  );
}
const meta = {
  title: 'Pages/Lists/Fic/Reading',
  component: Screen,
  parameters: { layout: 'fullscreen' },
  play: async ({ canvasElement, args }) => {
    if (args.scenario === 'guest') return;
    const target =
      args.scenario === 'transfer'
        ? fileCopy[getLocale()].take
        : args.scenario === 'empty'
          ? readCopy[getLocale()].start
          : 'Letters from the harbour';
    await within(canvasElement).findByRole(
      args.scenario === 'transfer' || args.scenario === 'empty' ? 'heading' : 'button',
      { name: target },
      { timeout: 15000 },
    );
  },
} satisfies Meta<typeof Screen>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Today: Story = { args: { scenario: 'reader' } };
export const FirstVisit: Story = { args: { scenario: 'empty' } };
export const InThisBrowser: Story = { args: { scenario: 'guest' } };
export const ReadingAcrossPages: Story = { args: { scenario: 'long' } };
export const PausedSerial: Story = {
  args: { scenario: 'paused' },
  parameters: {
    docs: {
      description: {
        story:
          'In Find fic, search for “Patreon”, then filter by Paused and In progress. Only the 27th version qualifies. Clear Paused to see stories stopped after a matching note.',
      },
    },
  },
};
export const PausedSerialAfterContinuation: Story = { args: { scenario: 'pausedLong' } };
export const RepeatedReadingNotes: Story = {
  args: { scenario: 'notes' },
  parameters: {
    docs: {
      description: {
        story:
          'In Find fic, search for “red scarf”. Check readings #3 and #1 beyond the first page. Try “ticket booth” for a match in both the version and the readings.',
      },
    },
  },
};
export const ReadingLimit: Story = {
  args: { scenario: 'limit' },
  parameters: {
    docs: {
      description: {
        story:
          'On My shelf, start the last reading of “A dry place in the rain”. Correct an earlier reading of “Under the railway bridge” or update the chapter of “Letters from the harbour” at capacity.',
      },
    },
  },
};
export const ChangedInAnotherTab: Story = { args: { scenario: 'conflict' } };
export const SaveInterrupted: Story = { args: { scenario: 'lost' } };
export const AfterLeaving: Story = { args: { scenario: 'withdrawn' } };
export const FromConnect: Story = { args: { scenario: 'transfer' } };
export const TwoGroups: Story = { args: { scenario: 'both' } };
export const OneGroupLeft: Story = { args: { scenario: 'remaining' } };
export const OlderTranslation: Story = { args: { scenario: 'versions' } };
