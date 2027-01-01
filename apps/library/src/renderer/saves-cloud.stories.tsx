import type { Meta, StoryObj } from '@storybook/react-vite';
import type { CloudProps } from './cloud-props';
import type { StoredSave } from '../shared/saves-cloud';
import { CloudPanel } from './saves-cloud';
import { StorageInventory } from './save-inventory';

const game = { id: 'harbor', name: 'Harbor Pilot', kind: 'visual-novel' } as const;
function backup(generation: number, day: number, upload: number, sourceDevice: string): StoredSave {
  return {
    kind: 'vn-save',
    snapshotId: '018945ff-02ef-4abc-9abc-0123456789a' + generation,
    worldId: null,
    parentId: generation === 1 ? null : '018945ff-02ef-4abc-9abc-0123456789a1',
    savedAt: '2026-12-' + day + 'T18:20:00.000Z',
    createdAt: '2026-12-' + upload + 'T18:26:00.000Z',
    sourceDevice,
    nativeScope: null,
    gameVersion: null,
    profileId: 'harbor',
    state: 'complete',
    nextChunk: 1,
    generation,
    bytes: day * 4890,
    sha256: String(generation).repeat(64),
    diverged: generation !== 1,
    ...(generation !== 1 && { commonGeneration: 1 }),
  };
}
const remote = [
  backup(3, 14, 16, '29fd097af703'),
  backup(2, 15, 15, 'ba731962d71c'),
  backup(1, 13, 13, '29fd097af703'),
];
const usedBytes = remote.reduce((total, row) => total + row.bytes, 0);
const usage = {
  usedBytes,
  chargedBytes: usedBytes,
  reservedBytes: 64960,
  quotaBytes: 8 * 1024 ** 3,
  usedFiles: 3,
  reservedFiles: 125,
  trashBytes: 64960,
  trashFiles: 125,
  quotaFiles: 128,
};
const api = {
  listCloudSaves: async () => ({ ...usage, profileId: 'harbor', local: [], remote, worlds: [] }),
  inspectAccountStorage: async () => ({ ...usage, snapshots: remote, review: 'inventory' }),
  previewCloudSave: async (_: string, profileId: string, action: string, id: string) => ({
    action,
    profileId,
    remote: remote.find((x) => x.snapshotId === id),
    ticket: id,
    after: {
      slots: 128,
      trashFiles: 126,
      trashBytes: usage.trashBytes + remote.find((x) => x.snapshotId === id)!.bytes,
    },
  }),
} as unknown as CloudProps['api'];

function SaveComparison({ managed = false }: { managed?: boolean }) {
  const selected = managed
    ? {
        ...game,
        kind: 'local' as const,
        openSource: {
          packageId: 'studio.harbor',
          releaseId: 'stable',
          version: '1.2',
          saves: { directory: 'saves/linux', format: 'harbor-1', portable: true },
        },
      }
    : game;
  const active = managed
    ? {
        ...api,
        listCloudSaves: async () => ({
          ...usage,
          profileId: 'harbor',
          folder: '/Library/Harbor/saves/linux',
          local: [],
          worlds: [],
          remote: remote.map((row) => ({
            ...row,
            kind: 'local-save' as const,
            diverged: false,
            gameVersion: '1.2',
            incompatible: row.generation === 3,
          })),
        }),
      }
    : api;
  return (
    <div className="mx-auto grid min-w-0 max-w-4xl gap-5 p-4">
      <CloudPanel
        api={active}
        instance={selected}
        instances={[selected]}
        openGame={() => {}}
        accountId="owner"
        refresh={() => {}}
      />
      <StorageInventory api={api} />
    </div>
  );
}
const meta = { title: 'Library/Cloud saves', component: SaveComparison } satisfies Meta<typeof SaveComparison>;
export default meta;
export const LaterUpload: StoryObj<typeof meta> = {};
export const Managed: StoryObj<typeof meta> = { args: { managed: true } };
