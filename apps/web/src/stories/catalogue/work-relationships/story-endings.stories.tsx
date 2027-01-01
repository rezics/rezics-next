import { journal, scope, setSyncEnabled } from '@rezics/account-sync/core';
import { prepareSyncEntries } from '../../../kernel/fake/account-sync';
import { waitFor } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { comparisonHref } from '../../../features/catalogue/subject-comparison/address';
import {
  emptyPath,
  newEdition,
  newShelf,
  type Guide,
} from '../../../features/catalogue/subject-comparison/endings/model';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { game, gameSparse, visualNovel } from '../../../kernel/fixtures/game-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const coast: Guide = {
  release: 'Switch · 1.1 · original story',
  finished: 'yes',
  exhaustive: false,
  paths: [
    {
      branch: 'Night ferry',
      ending: 'Three lights',
      prerequisites: 'Keep the spare oil when you leave the lamp room.',
      choices: 'Ask the keeper about the song.\nWait for both passengers.\nLight the third lamp.',
      source: 'North Quay readers · Mira’s notes on the final crossing, page 4',
      facts: { together: 'yes', mutual: 'yes', single: 'no', rivalry: 'disputed', others: 'unknown', open: 'no' },
    },
  ],
};

const letters: Guide = {
  release: 'PC · original cut',
  finished: 'yes',
  exhaustive: true,
  paths: [
    {
      ...emptyPath(),
      branch: 'By post',
      ending: 'Last letter',
      source: 'North Quay readers · postal route, final choice and epilogue',
      choices: 'Seal the letter.\nMeet the courier.',
      facts: { ...emptyPath().facts, together: 'no', mutual: 'yes', single: 'no' },
    },
    {
      ...emptyPath(),
      branch: 'By boat',
      ending: 'First crossing',
      source: 'North Quay readers · boat route, last scene',
      choices: 'Break the seal.\nBoard the ferry.',
      facts: { ...emptyPath().facts, together: 'yes', mutual: 'no', single: 'no' },
    },
  ],
};

function fixture(owner = 'guest', conflict = false) {
  const cleanup = prepareGameShowcase('rich');
  const key = 'rezics.endings.v1:' + owner;
  const before = localStorage.getItem(key);
  const shelf = newShelf();
  shelf.rule.needs.mutual = 'require';
  shelf.titles = [
    {
      id: visualNovel.id,
      position: 0,
      active: 0,
      editions: [conflict ? { ...newEdition(letters), done: [1, 0] } : newEdition(letters)],
    },
    {
      id: game.id,
      position: 1,
      active: 0,
      editions: [
        { ...newEdition(coast), done: [1] },
        newEdition({ ...coast, release: 'PC · expanded cut', finished: 'unknown' }),
      ],
    },
    { id: gameSparse.id, position: 2, active: 0, editions: [] },
  ];
  localStorage.setItem(key, JSON.stringify(shelf));
  return () => {
    if (before === null) localStorage.removeItem(key);
    else localStorage.setItem(key, before);
    cleanup();
  };
}

function accountFixture() {
  return fixture(catalogueContributor);
}

const player = '019ab13c-520b-7b4e-a045-d352b233f218';
async function competingRoutes() {
  const clean = fixture(player, true);
  const key = scope({ owner: player, area: 'ending-guides' });
  const signal = new AbortController().signal;
  const { stamp } = await journal(key, signal);
  await journal(key, signal, { stamp, rows: new Map() });
  setSyncEnabled(key, true);
  const id = visualNovel.id;
  const remote = { id, active: 0, editions: [{ ...newEdition(letters), path: 1, done: [0, 1] }], position: 0 };
  const clear = prepareSyncEntries(player, 'ending-guides', [{ id, value: JSON.stringify(remote), revision: 1 }]);
  return () => {
    clear();
    clean();
  };
}

function Visit({
  story = 'find',
  signedIn = false,
  conflict = false,
}: {
  story?: 'find' | 'routes';
  signedIn?: boolean;
  conflict?: boolean;
}) {
  return (
    <PageStory
      visitor={signedIn ? 'Signed In' : 'Signed Out'}
      credentialMode={signedIn ? 'session' : 'anonymous'}
      accountId={conflict ? player : signedIn ? catalogueContributor : undefined}
      previewNewTabs
      prepareFixture={conflict ? competingRoutes : signedIn ? accountFixture : fixture}
      audienceFixture="game"
      ratingsFixture="subject-ratings-empty"
      path={comparisonHref(getLocale(), { story })}
    />
  );
}

const meta = {
  title: 'Catalogue/Work Relationships/Story endings',
  id: 'catalogue-story-endings',
  component: Visit,
  parameters: { layout: 'fullscreen' },
  play: async ({ canvasElement }) => {
    await waitFor(
      () => {
        if (!canvasElement.querySelector('a[href*="' + game.id + '"]')) throw new Error('Waiting for the public title');
      },
      { timeout: 12000 },
    );
  },
} satisfies Meta<typeof Visit>;
export default meta;
type Story = StoryObj<typeof meta>;

// No ending satisfies both requirements in Letters. The second work has one known match and incomplete coverage.
export const Shortlist: Story = {};
export const SavedAccount: Story = { args: { signedIn: true } };
export const DifferentRoutes: Story = {
  args: { signedIn: true, story: 'routes', conflict: true },
  parameters: { admitted: ['application_data'] },
};
export const Walkthrough: Story = { args: { story: 'routes' } };
export const FirstVisit: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      credentialMode="anonymous"
      prepareFixture={() => prepareGameShowcase('rich')}
      audienceFixture="game"
      path={comparisonHref(getLocale(), { story: 'routes', left: game.id })}
    />
  ),
};
