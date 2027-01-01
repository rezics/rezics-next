import type { Meta, StoryObj } from '@storybook/react-vite';
import { within } from 'storybook/test';
import {
  stormScenes,
  stormChapter,
  stormHarbor,
  stormSource,
  stormOption,
  stormPaths,
  type StormScene,
} from '@rezics/narrata/storm-ledger';
import type { AtlasDetail } from '@rezics/document/atlas';
import { AtlasSourcePreview } from '../atlas/sources';
import { AtlasReleasePreview } from '../atlas/release';
import { drawings } from '../stories/community/authoring/lantern-atlas';
import { getLocale, type Locale } from '../paraglide/runtime';
import { StormLedgerPreview } from './storm-ledger-preview';
import { openIllustratedStory } from './storm-ledger-reader-fixture';
import { GamebookSession } from './session';
import { withTrial } from './trial';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + (9000 + n).toString(16).padStart(12, '0');
const occurrence = (scene: StormScene) => id(stormScenes.indexOf(scene));
const atlas = { id: id(101), revision: 1 };

function harbor(locale: Locale) {
  const original = drawings[0]!;
  const { map, draft } = stormHarbor(locale.startsWith('zh') ? 'zh-Hans' : 'en', occurrence('quay'));
  const drawing = { ...original, map: { ...original.map, ...map } };
  const detail: AtlasDetail = {
    ...atlas,
    ...draft(drawing.source),
    latest: 1,
    published: 1,
    ownerId: id(102),
    realmId: null,
    version: 1,
    source: null,
    editable: false,
    retired: false,
    visibility: 'public',
    history: [],
    nextHistory: null,
    updatedAt: '2026-12-26T20:00:00Z',
  };
  return { drawing, detail };
}

type Scenario = 'account' | 'trial' | 'handoff' | 'queued' | 'bookmarks' | 'revised';
const load = (scenario: Scenario) => async (locale: Locale) => {
  const book = await openIllustratedStory(locale, (language) =>
    stormScenes.map((scene) => ({
      ...stormChapter(scene, { language, occurrence, atlas, edition: scenario === 'revised' ? 2 : 1 }),
      source: stormScenes.indexOf(stormSource(scene)),
    })),
  );
  if (scenario === 'account' || scenario === 'revised') return book;
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
  const guest = withTrial(book.source, book.scope, undefined, storage);
  if (scenario === 'trial') return { ...book, source: guest };
  if (scenario === 'queued') {
    const first = new GamebookSession(book.scope, guest);
    await first.open();
    await first.rename(0, locale.startsWith('zh') ? '灯塔来信' : 'Letter from the lighthouse');
    first.dispose();
    withTrial(book.source, book.scope, 'pilot', storage);
    const second = new GamebookSession(book.scope, withTrial(book.source, book.scope, undefined, storage));
    await second.open();
    await second.rename(0, locale.startsWith('zh') ? '海图上的记号' : 'Mark on the sea chart');
    second.dispose();
    return { ...book, source: withTrial(book.source, book.scope, 'pilot', storage) };
  }
  if (scenario === 'bookmarks') {
    for (const [source, name] of [
      [guest, locale.startsWith('zh') ? '雨衣上的号码' : 'The number on the coat'],
      [book.source, locale.startsWith('zh') ? '失踪的乘客' : 'A missing passenger'],
    ] as const) {
      const session = new GamebookSession(book.scope, source);
      await session.open();
      if (!(await session.rename(0, name))) throw new Error('Could not name the opening');
      session.dispose();
    }
    return { ...book, source: withTrial(book.source, book.scope, 'pilot', storage) };
  }
  // Sign-in has already succeeded. The two independent histories are real interpreter inputs.
  for (const [source, path] of [
    [guest, stormPaths.arrival],
    [book.source, stormPaths.shelter],
  ] as const) {
    const session = new GamebookSession(book.scope, source);
    await session.open();
    for (const selection of path)
      if (!(await session.choose(selection.map(stormOption)))) throw new Error('Invalid pilot path');
    session.dispose();
  }
  return { ...book, source: withTrial(book.source, book.scope, 'pilot', storage) };
};

function Pilot({ scenario }: { scenario: Scenario }) {
  const { drawing, detail } = harbor(getLocale());
  return (
    <AtlasSourcePreview value={[drawing]}>
      <AtlasReleasePreview value={[detail]}>
        <StormLedgerPreview load={load(scenario)} />
      </AtlasReleasePreview>
    </AtlasSourcePreview>
  );
}
const meta = {
  title: 'Book/Reader/The Storm Ledger',
  component: Pilot,
  parameters: { layout: 'fullscreen' },
  play: async ({ canvasElement, args }) => {
    const book = within(canvasElement);
    await book.findByRole('heading', { level: 1 }, { timeout: 20_000 });
    if (args.scenario === 'handoff' || args.scenario === 'bookmarks')
      await book.findByRole('complementary', {}, { timeout: 20_000 });
  },
} satisfies Meta<typeof Pilot>;
export default meta;
type Story = StoryObj<typeof meta>;
export const FirstEdition: Story = { args: { scenario: 'account' } };
export const Trial: Story = { args: { scenario: 'trial' } };
export const SignedInWithTwoPaths: Story = { args: { scenario: 'handoff' } };
export const QueuedTrials: Story = { args: { scenario: 'queued' } };
export const TwoOpeningBookmarks: Story = { args: { scenario: 'bookmarks' } };
export const CorrectedEdition: Story = { args: { scenario: 'revised' } };
