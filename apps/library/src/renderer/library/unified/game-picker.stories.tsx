import type { Instance } from '@rezics/launcher-contract';
import { isLibraryWrite, type LibraryRef, type LibraryWrite } from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { gamePickerFixture, id } from './game-picker.fixture';
import { LibraryMode } from '../../library-mode';
import { withDesktop } from '../../stories/desktop';
import { emptyLibrary, indexLibrary } from '../model/library-model';
import { GamePicker } from './index';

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

const archive: Instance[] = [
  ...copies,
  ...Array.from({ length: 5 }, (_, index) => ({ ...copies[1]!, id: 'harbor-' + index })),
];

function Desktop({
  offline = false,
  unavailable = false,
  large = false,
  interrupted = false,
}: {
  offline?: boolean;
  unavailable?: boolean;
  large?: boolean;
  interrupted?: boolean;
}) {
  const [api] = useState(() => gamePickerFixture(unavailable, large));
  const [open, setOpen] = useState(true);
  const [detail, setDetail] = useState<Instance | LibraryRef>();
  const [saved, setSaved] = useState<LibraryWrite>();
  const [library] = useState(() => {
    const data = { ...emptyLibrary, instances: large ? archive : copies };
    return { data, index: indexLibrary(data), error: undefined, reload() {} };
  });
  const lost = useRef<LibraryWrite | undefined>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = (
    <main className="content">
      {!detail && (
        <Button ref={trigger} onClick={() => setOpen(true)}>
          Find a game
        </Button>
      )}
      {open && (
        <GamePicker
          api={api}
          resources={{
            async save(change) {
              if (!isLibraryWrite(change) || (offline && change.scope !== 'local'))
                throw new Error('Invalid game save.');
              if (interrupted && !lost.current) {
                lost.current = change;
                throw new Error('Save interrupted. Retry the same choice.');
              }
              if (lost.current && JSON.stringify(lost.current) !== JSON.stringify(change))
                throw new Error('Retry changed the game or command.');
              setSaved(change);
              return { id: change.id, revision: 1 };
            },
          }}
          accountId={offline ? null : id(100)}
          library={library}
          active={!detail}
          openGame={setDetail}
          saved={setDetail}
          close={() => {
            setOpen(false);
            requestAnimationFrame(() => trigger.current?.focus());
          }}
        />
      )}
      {detail && (
        <>
          <Button variant="outline" onClick={() => setDetail(undefined)}>
            Back to results
          </Button>
          <h1>{'name' in detail ? detail.name : 'Resource saved'}</h1>
          <p>{'name' in detail ? detail.id : detail.scope}</p>
          {'resourceId' in detail && saved?.id === detail.resourceId && (
            <p>
              {saved.draft?.name} · {saved.draft?.subjectId ?? 'No Catalogue link'}
            </p>
          )}
        </>
      )}
    </main>
  );
  return offline ? (
    <LibraryMode api={window.library} development={false}>
      {() => content}
    </LibraryMode>
  ) : (
    content
  );
}

const meta = {
  title: 'Library/Find a game',
  component: Desktop,
  beforeEach: withDesktop('empty'),
  parameters: {
    docs: {
      description: { component: 'Simulated private sources, Catalogue, local copies, resource saves and details.' },
    },
  },
} satisfies Meta<typeof Desktop>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PrivateLibrary: Story = {};
export const WithoutAccount: Story = { args: { offline: true } };
export const MultipleEditions: Story = { args: { large: true } };
export const SourceUnavailable: Story = { args: { unavailable: true } };
export const InterruptedSave: Story = { args: { interrupted: true } };

export const SparseInventory: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent, canvasElement }) => {
    const picker = within(canvasElement.ownerDocument.body);
    await userEvent.click(await picker.findByRole('button', { name: 'Games I own' }));
    await userEvent.type(await picker.findByRole('searchbox', { name: 'Platform name' }), 'Steam{Enter}');
    await userEvent.click(await picker.findByRole('button', { name: 'Owned on Steam' }));
    await expect(await picker.findByText(/Some copies could not be classified/)).toBeVisible();
    await userEvent.click(await picker.findByRole('button', { name: 'Next page' }));
    await userEvent.click(await picker.findByRole('button', { name: 'Installed only' }));
    await userEvent.click(await picker.findByRole('button', { name: 'Open Night Train · itch.io' }));
    await expect(await canvas.findByText('train')).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to results' }));
    await expect(await picker.findByText('Page 2 · 1 title')).toBeVisible();
    await expect(picker.queryByText('Summer Train')).toBeNull();
    await userEvent.click(picker.getByRole('button', { name: 'Installed only' }));
    await expect(await picker.findByText('Summer Train')).toBeVisible();
  },
};

export const SeventhCopy: Story = {
  args: { large: true },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent, canvasElement }) => {
    const picker = within(canvasElement.ownerDocument.body);
    const steam = { name: 'Open Harbor Pilot · Steam' };
    const copies = async () => within(await picker.findByRole('navigation', { name: /^Copies of |^Game copies$/ }));
    await userEvent.click((await copies()).getByRole('button', { name: 'Page 2' }));
    await userEvent.click(await picker.findByRole('button', steam));
    await expect(await canvas.findByText('pilot-steam')).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to results' }));
    await waitFor(() => expect(picker.getByRole('button', steam)).toHaveFocus());
    await expect((await copies()).getByRole('button', { name: 'Page 1' })).toBeVisible();
  },
};

export const ChooseCollection: Story = {
  args: { interrupted: true },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent, canvasElement }) => {
    const picker = within(canvasElement.ownerDocument.body);
    await userEvent.click(await picker.findByRole('button', { name: 'Collections' }));
    await userEvent.click(await picker.findByRole('button', { name: 'Next Collections page' }));
    await userEvent.click(await picker.findByRole('button', { name: 'View Weekend with friends' }));
    await expect(await picker.findByText(/Entry 2 on this page/)).toBeVisible();
    await expect(picker.getAllByRole('button', { name: /Open Harbor Pilot/ })).toHaveLength(4);
    await userEvent.click(picker.getByRole('button', { name: 'Save as game · Borrowed Satellites' }));
    await expect(await picker.findByText(id(2))).toBeVisible();
    const save = picker.getByRole('button', { name: 'Save to my account' });
    await userEvent.click(save);
    await expect(await picker.findByText(/Save interrupted/)).toBeVisible();
    await userEvent.click(save);
    await expect(await canvas.findByText('personal')).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to results' }));
    await waitFor(() =>
      expect(picker.getByRole('button', { name: 'Open resource for Borrowed Satellites' })).toHaveFocus(),
    );
    await expect(picker.getByText('Weekend with friends')).toBeVisible();
  },
};

export const CatalogueWithoutAccount: Story = {
  args: { offline: true },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent, canvasElement }) => {
    const picker = within(canvasElement.ownerDocument.body);
    await userEvent.click(await picker.findByRole('button', { name: 'Browse Catalogue online' }));
    const search = await picker.findByRole('searchbox', { name: 'Find a game in the public Catalogue' });
    await userEvent.type(search, 'Night Train{Enter}');
    await userEvent.click(await picker.findByRole('button', { name: 'Next page' }));
    await userEvent.click(await picker.findByRole('button', { name: /Choose game Night Train .*000004/ }));
    await expect(await picker.findByRole('button', { name: 'Open Night Train · itch.io' })).toBeVisible();
    await userEvent.click(picker.getByRole('button', { name: 'Save as game · Night Train' }));
    const dialog = within(await picker.findByRole('dialog', { name: 'Save as a game' }));
    await expect(dialog.getByRole('button', { name: /Catalogue Subject/ })).toHaveTextContent(id(4));
    await expect(dialog.queryByRole('button', { name: 'Save to my account' })).toBeNull();
    await userEvent.click(dialog.getByRole('button', { name: 'Save on this device' }));
    await expect(await canvas.findByText('local')).toBeVisible();
    await expect(await canvas.findByText('Night Train · ' + id(4))).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to results' }));
    const returned = within(await picker.findByRole('dialog', { name: 'Find a game' }));
    await userEvent.click(await returned.findByRole('button', { name: 'Back to search' }));
    await expect(returned.getByRole('searchbox')).toHaveValue('Night Train');
    await expect(returned.getByText('Page 2')).toBeVisible();
  },
};
