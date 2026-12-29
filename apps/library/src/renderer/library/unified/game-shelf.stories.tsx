import type { Instance } from '@rezics/launcher-contract';
import { isLibraryWrite, type LibraryRef, type LibraryWrite } from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, within } from 'storybook/test';
import { typedShelves, type CloudApi, type SourceChoice } from '../../../shared/library-cloud';
import { LauncherMode } from '../../launcher-mode';
import { withDesktop } from '../../stories/desktop';
import { GameShelf, type GameShelfProps } from './index';

function id(number: number) {
  return '018943aa-abcd-7abc-9abc-' + String(number).padStart(12, '0');
}

const copies: Instance[] = [
  { id: 'orchard', kind: 'local', name: 'Apricot Orchard', installSource: { platform: 'standalone' } },
  { id: 'pilot-gog', kind: 'local', name: 'Harbor Pilot', subjectId: id(1), installSource: { platform: 'gog' } },
  {
    id: 'pilot-steam',
    kind: 'local',
    name: 'Harbor Pilot',
    subjectId: id(1).toUpperCase(),
    installSource: { platform: 'steam' },
  },
  { id: 'train', kind: 'visual-novel', name: 'Night Train', subjectId: id(4), installSource: { platform: 'itch' } },
  { id: 'kite', kind: 'local', name: 'Kite Festival', subjectId: id(6), installSource: { platform: 'epic' } },
];

const titles = [
  { subjectId: id(1), title: 'Harbor Pilot' },
  { subjectId: id(2), title: 'Borrowed Satellites' },
  { subjectId: id(6), title: 'Kite Festival' },
  { subjectId: id(3), title: 'After the Last Bell' },
];
const collection: SourceChoice = {
  title: 'Weekend with friends',
  membership: 'curated',
  source: { kind: 'collection', id: id(21) },
};
const novel = { subjectId: id(4), title: 'Night Train' };
const last = { subjectId: id(99), title: 'Summer Train' };
const first = { entries: titles, metadataUnavailable: false, next: 'more' };
const later = { entries: [novel, last], metadataUnavailable: false, next: null };

function fixture(unavailable: boolean): GameShelfProps['api'] {
  const handlers: CloudApi = {
    async openLibrarySources() {
      return { handle: 'temporary', selected: [], saved: null };
    },
    async closeLibrarySources() {},
    async selectLibrarySources(_, [subject]) {
      const item = typedShelves.find(({ source }) => source.id === subject) ?? collection;
      return { handle: 'selected', selected: [item], saved: null };
    },
    async saveLibrarySources() {
      throw new Error('Temporary selection');
    },
    async readLibrarySource(_, subject, cursor) {
      const choice = typedShelves.find(({ source }) => source.id === subject) ?? collection;
      if (unavailable) return { ...later, entries: [], choice: { ...choice, problem: 'unavailable' } };
      if (choice === collection) return { ...later, choice, entries: [titles[0]!, ...titles] };
      return { ...(cursor || subject === 'visual-novels' ? later : first), choice };
    },
    async listLibraryCollections(_, cursor) {
      return cursor
        ? { status: 'ready', choices: [collection], next: null }
        : { status: 'ready', choices: [], next: 'more' };
    },
    async searchLibraryPlatforms() {
      return { matches: [{ id: id(50), title: 'Steam' }], next: null };
    },
    async readOwnedGames(_, __, cursor) {
      return { status: 'ready', page: cursor ? later : { ...first, entries: [], metadataUnavailable: true } };
    },
  };
  return {
    async searchInstallGames(term, cursor) {
      if (!term.toLowerCase().includes('train')) return { matches: [{ id: id(1), title: 'Harbor Pilot' }], next: null };
      return cursor
        ? { matches: [{ id: id(4), title: 'Night Train', description: 'Visual novel' }], next: null }
        : {
            matches: Array.from({ length: 8 }, (_, index) => ({ id: id(108 + index), title: 'Night Train' })),
            next: 'ninth',
          };
    },
    async runCloudCommand(_, command, args) {
      const fn = handlers[command as keyof CloudApi];
      return Reflect.apply(fn, handlers, args);
    },
  };
}

const archive: Instance[] = [
  ...copies,
  ...Array.from({ length: 25 }, (_, index) => ({
    id: 'trail-' + index,
    kind: 'local' as const,
    name: 'Orchard Trail ' + (index + 1),
  })),
  ...Array.from({ length: 5 }, (_, index) => ({ ...copies[1]!, id: 'harbor-' + index })),
];

function Desktop({
  offline = false,
  unavailable = false,
  large = false,
}: {
  offline?: boolean;
  unavailable?: boolean;
  large?: boolean;
}) {
  const [api] = useState(() => fixture(unavailable));
  const [detail, setDetail] = useState<Instance | LibraryRef>();
  const [saved, setSaved] = useState<LibraryWrite>();
  const content = (
    <main className="content">
      <div hidden={!!detail}>
        <GameShelf
          api={api}
          resources={{
            async save(change) {
              if (!isLibraryWrite(change) || (offline && change.scope !== 'local'))
                throw new Error('Invalid game save.');
              setSaved(change);
              return { id: change.id, revision: 1 };
            },
          }}
          accountId={offline ? null : id(100)}
          active={!detail}
          instances={large ? archive : copies}
          openGame={setDetail}
          openResource={setDetail}
          reloadInstances={() => {}}
        />
      </div>
      {detail && (
        <>
          <Button variant="outline" onClick={() => setDetail(undefined)}>
            Back to games
          </Button>
          <h1>{'name' in detail ? detail.name : 'Resource saved'}</h1>
          <p>{'name' in detail ? detail.id : detail.scope}</p>
          {'resourceId' in detail && saved?.id === detail.resourceId && (
            <p>
              {saved.draft?.name} · {saved.draft?.subjectId}
            </p>
          )}
        </>
      )}
    </main>
  );
  return offline ? (
    <LauncherMode api={window.launcher} development={false}>
      {() => content}
    </LauncherMode>
  ) : (
    content
  );
}

const meta = {
  title: 'Library/Games',
  component: Desktop,
  beforeEach: withDesktop('empty'),
  parameters: {
    docs: { description: { component: 'Simulated account, local games, resource saves and game details.' } },
  },
} satisfies Meta<typeof Desktop>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PrivateLibrary: Story = {};
export const OnThisDevice: Story = { args: { offline: true } };
export const MultipleEditions: Story = { args: { large: true } };
export const SourceUnavailable: Story = { args: { unavailable: true } };
export const SparseInventory: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Games I own' }));
    await userEvent.type(await canvas.findByRole('searchbox', { name: 'Platform name' }), 'Steam{Enter}');
    await userEvent.click(await canvas.findByRole('button', { name: 'Owned on Steam' }));
    await expect(await canvas.findByText(/Some copies could not be classified/)).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: 'Next page' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Open Night Train · itch.io' }));
    await expect(await canvas.findByText('train')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Back to games' }));
    await expect(await canvas.findByText('Summer Train')).toBeVisible();
    await expect(await canvas.findByRole('button', { name: 'First page' })).toBeVisible();
  },
};
export const ChooseCollection: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Collections' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Next Collections page' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'View Weekend with friends' }));
    await expect(await canvas.findByText(/2 entries/)).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: /Open Harbor Pilot/ })).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: 'Save as game · Borrowed Satellites' }));
    const dialog = within(canvasElement.ownerDocument.body);
    await expect(await dialog.findByText(id(2))).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: 'Save to my account' }));
    await expect(await canvas.findByText('personal')).toBeVisible();
  },
};

export const CatalogueWithoutAccount: Story = {
  args: { offline: true },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.type(await canvas.findByRole('searchbox', { name: 'Search games on this device' }), 'Private');
    await userEvent.click(canvas.getByRole('button', { name: 'Browse Catalogue online' }));
    const search = await canvas.findByRole('searchbox', { name: 'Find a game in the public Catalogue' });
    await expect(search).toHaveValue('');
    await userEvent.type(search, 'Night Train{Enter}');
    await userEvent.click(await canvas.findByRole('button', { name: 'Next page' }));
    await userEvent.click(await canvas.findByRole('button', { name: /Choose game Night Train .*000004/ }));
    const selected = within(await canvas.findByRole('region', { name: 'Online games' }));
    await expect(selected.getByRole('button', { name: 'Open Night Train · itch.io' })).toBeVisible();
    await userEvent.click(selected.getByRole('button', { name: 'Save as game · Night Train' }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(dialog.getByText(id(4))).toBeVisible();
    await expect(dialog.queryByRole('button', { name: 'Save to my account' })).toBeNull();
    await userEvent.click(dialog.getByRole('button', { name: 'Save on this device' }));
    await expect(await canvas.findByText('local')).toBeVisible();
    await expect(await canvas.findByText('Night Train · ' + id(4))).toBeVisible();
  },
};
