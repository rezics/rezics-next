import { bundledSurfaces, type WorkbenchSurface } from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LauncherApp } from '../../renderer/main';
import { presetFixture } from './presets.fixture';
import { libraryFor, journalsFor } from '../../renderer/stories/library';
import { withDesktop } from '../../renderer/stories/desktop';

const readingView: WorkbenchSurface = {
  id: 'example.reader/checkpoint',
  extension: 'example.reader',
  game: 'rezics.visual-novel',
  slot: 'overview',
  mode: 'replace',
  title: 'Reading and saves',
  blocks: [
    { kind: 'widget', id: 'visual-novel.progress' },
    { kind: 'open', slot: 'saves' },
  ],
};

const meta = {
  title: 'Visual novels/Edition',
  component: LauncherApp,
  args: { development: false },
  beforeEach: withDesktop('returning', () => ({
    workbenchContext: async (id) => ({
      libraries: [],
      commands: [],
      views: [],
      games: [],
      loaders: [],
      surfaces: id === 'game-night-train' ? [...bundledSurfaces, readingView] : bundledSurfaces,
    }),
  })),
  parameters: {
    docs: {
      description: {
        component:
          'Switch Overview view to Reading and saves. The example extension changes navigation while the desktop fixture keeps the same private journal.',
      },
    },
  },
} satisfies Meta<typeof LauncherApp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReadingAndSaves: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^Night Train/ }))[0]!);
    await expect(await canvas.findByRole('region', { name: 'Reading progress' })).toHaveTextContent('1/3 routes');
  },
};

export const SwitchEdition: Story = {
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('button', { name: /Change setup · Coastal edition/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Switch to direct' }));
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Use direct launch' }));
    await expect(await canvas.findByRole('button', { name: 'Change setup · Direct launch' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Select preset' }));
  },
};

export const MissingTranslation: Story = {
  beforeEach: withDesktop('returning', () => presetFixture(true)),
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    const { canvas } = context;
    await expect(await canvas.findByRole('button', { name: /Review Coastal edition/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeDisabled();
  },
};

export const RetrySetup: Story = {
  beforeEach: withDesktop('returning', () => {
    const api = presetFixture();
    let first = true;
    return {
      ...api,
      async readVisualNovelPresets(id) {
        if (first) {
          first = false;
          throw new Error('The preset file is temporarily unavailable.');
        }
        return api.readVisualNovelPresets(id);
      },
    };
  }),
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('button', { name: 'Review Launch presets' }));
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeDisabled();
  },
};

export const ReturnToTwoEditions: Story = {
  beforeEach: withDesktop('copies', () => {
    const collection = libraryFor('copies');
    const second = collection.instances.find((game) => game.id === 'game-night-train-archive')!;
    second.installSource = { platform: 'steam' };
    collection.lastPlayed['game-night-train'] = Date.UTC(2026, 4, 13, 11, 0);
    const journals = journalsFor(collection, false);
    const ready = journals.updateVisualNovelJournal(
      second.id,
      {
        status: 'reading',
        rating: null,
        notes: 'Station platform',
        routes: [
          { name: 'Station', completed: true },
          { name: 'Ticket office', completed: true },
        ],
      },
      '1',
    );
    return {
      ...journals,
      async readGameLibrary() {
        await ready;
        return structuredClone(collection);
      },
      async readSnapshotHistory(id) {
        const label =
          id === second.id ? 'Platform · Steam' : id === 'game-night-train' ? 'Harbor · Standalone' : undefined;
        return {
          issues: [],
          snapshots: label
            ? [{ id: 'checkpoint', createdAt: '2026-05-12T10:00:00Z', label, files: 3, bytes: 500 }]
            : [],
        };
      },
    };
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Collections' }));
    await userEvent.click(await canvas.findByRole('button', { name: /^Visual novels collection/ }));
    await expect(await canvas.findByRole('button', { name: 'Reading 2' })).toBeVisible();
    await expect(await canvas.findByRole('button', { name: /^Continue Night Train · Steam/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Completed 1' }));
    await expect(canvas.queryAllByRole('button', { name: /^Continue Night Train/ })).toHaveLength(0);
    await userEvent.click(canvas.getByRole('button', { name: 'Clear filters' }));
    await expect(await canvas.findByRole('button', { name: /^Continue Night Train · Standalone/ })).toBeVisible();
  },
};
