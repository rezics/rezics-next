import type { Meta, StoryObj } from '@storybook/react-vite';
import { within } from 'storybook/test';
import { choiceMemoryKey } from '@rezics/narrata';
import {
  stormScenes,
  stormChapter,
  stormSource,
  stormOption,
  stormPaths,
  type StormScene,
} from '@rezics/narrata/storm-ledger';
import type { AtlasDetail } from '@rezics/document/atlas';
import { AtlasSourcePreview } from '../atlas/sources';
import { AtlasReleasePreview } from '../atlas/embed';
import { drawings } from '../stories/community/authoring/lantern-atlas';
import { getLocale, type Locale } from '../paraglide/runtime';
import { StormLedgerPreview } from './storm-ledger-preview';
import { openIllustratedStory } from './storm-ledger-reader-fixture';
import { GamebookSession } from './session';
import { withTrial } from './trial';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + (9000 + n).toString(16).padStart(12, '0');
const occurrence = (scene: StormScene) => id(stormScenes.indexOf(scene));
const atlas = { id: id(101), revision: 1 };
const lamp = choiceMemoryKey(occurrence('quay'), stormOption(1));
const rail = choiceMemoryKey(occurrence('quay'), stormOption(2));

function harbor(locale: Locale) {
  const t = (en: string, zh: string) => (locale.startsWith('zh') ? zh : en);
  const original = drawings[0]!;
  const title = t('Night crossing', '夜渡航线');
  const drawing = {
    ...original,
    map: {
      ...original.map,
      title,
      layers: [{ key: 'stops', label: t('Landmarks', '地标'), color: '#0369a1', icon: 'pin' as const, spoiler: false }],
      markers: [
        {
          key: 'desk',
          layer: 'stops',
          shape: 'point' as const,
          points: [{ x: 6190, y: 5063 }],
          label: t('Signal desk', '信号台'),
        },
        {
          key: 'lamp',
          layer: 'stops',
          shape: 'point' as const,
          points: [{ x: 4810, y: 7450 }],
          label: t('The returning light', '回航的灯火'),
        },
        {
          key: 'rail',
          layer: 'stops',
          shape: 'point' as const,
          points: [{ x: 2672, y: 5350 }],
          label: t('Sunken rail switch', '水下道岔'),
        },
      ],
    },
  };
  const detail: AtlasDetail = {
    ...atlas,
    latest: 1,
    published: 1,
    ownerId: id(102),
    realmId: null,
    title,
    description: '',
    version: 1,
    source: null,
    editable: false,
    retired: false,
    visibility: 'public',
    subjectIds: [],
    history: [],
    nextHistory: null,
    updatedAt: '2026-12-26T20:00:00Z',
    definition: {
      format: 1,
      calendar: t('Minutes to midnight', '零点前'),
      start: -5,
      end: 0,
      initial: -3,
      branches: [],
      sheets: [
        {
          key: 'bay',
          title,
          source: drawing.source,
          bindings: [
            { marker: 'lamp', choice: lamp },
            { marker: 'rail', choice: rail },
          ],
        },
      ],
      events: [
        {
          key: 'lantern',
          at: null,
          title: t('The ferryman signals from the water', '船夫从水面发来信号'),
          sheet: 'bay',
          marker: 'lamp',
          choice: lamp,
        },
        {
          key: 'switch',
          at: null,
          title: t('A glint among the sleepers', '枕木间的一点光'),
          sheet: 'bay',
          marker: 'rail',
          choice: rail,
        },
      ],
    },
  };
  return { drawing, detail };
}

type Scenario = 'account' | 'trial' | 'handoff' | 'revised';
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
    if (args.scenario === 'handoff') await book.findByRole('complementary', {}, { timeout: 20_000 });
  },
} satisfies Meta<typeof Pilot>;
export default meta;
type Story = StoryObj<typeof meta>;
export const FirstEdition: Story = { args: { scenario: 'account' } };
export const Trial: Story = { args: { scenario: 'trial' } };
export const SignedInWithTwoPaths: Story = { args: { scenario: 'handoff' } };
export const CorrectedEdition: Story = { args: { scenario: 'revised' } };
