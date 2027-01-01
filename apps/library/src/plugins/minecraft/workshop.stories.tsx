import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Instance, InstalledPackage, MinecraftModFolder, CatalogRelease } from '@rezics/launcher-contract';
import type { PackagesApi } from '../../renderer/packages';
import { Subscribe, Workshop, WorkshopProvider } from './workshop';

const game = { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.14', prepared: true } as const;
const island: Instance = { id: 'game-workshop-test', kind: 'minecraft', name: 'Islands', minecraft: game };
const items: InstalledPackage[] = [
  {
    id: 'studio.forest',
    title: 'Forest undergrowth',
    source: 'rezics',
    version: '2.0',
    releaseId: 'forest-2',
    enabled: true,
    modDetails: {
      fileName: 'forest.jar',
      jarIds: ['forest'],
      integrity: { algorithm: 'sha256', size: 4221, digest: 'a'.repeat(64) },
      requires: [],
      conflicts: [],
    },
  },
  {
    id: 'local:lantern',
    title: 'Harbor lanterns',
    source: 'local',
    version: '1.2',
    enabled: true,
    modDetails: {
      fileName: 'lantern.jar',
      jarIds: ['lantern'],
      integrity: { algorithm: 'sha256', size: 9122, digest: 'b'.repeat(64) },
      requires: [],
      conflicts: [],
    },
  },
];
const release: CatalogRelease = {
  id: 'forest-2',
  packageId: 'studio.forest',
  compatibility: {
    kind: 'minecraft-mod',
    loader: 'fabric',
    gameVersion: game.version,
    workshop: { license: 'MIT', changes: 'Keep trees away from harbors.' },
  },
  version: '2.0',
  requires: [],
  artifact: { url: 'https://example.invalid/forest.jar', size: 4221, sha256: 'a'.repeat(64) },
};
const folder: MinecraftModFolder = {
  exists: true,
  duplicates: [],
  files: items.map((item) => ({
    name: item.modDetails!.fileName,
    owner: 'launcher',
    state: 'active',
    status: 'identified',
    ids: item.modDetails!.jarIds,
    title: item.title,
    version: item.version,
  })),
};
const api = {
  onPackageInstallProgress: () => () => {},
  listInstalled: async () => items,
  readMinecraftModFolder: async () => folder,
  listInstances: async () => [island, { ...island, id: 'game-copy' }],
  duplicateMinecraft: async (_: string, name: string) => ({ ...island, id: 'game-copy', name }),
  listReleases: async () => ({ items: [release], nextCursor: null }),
  previewCatalogInstall: async () => {
    throw new Error(
      'The required release tree.core (v4) is unavailable. Choose a release with published requirements.',
    );
  },
} as unknown as PackagesApi;

function Story() {
  return (
    <div className="mx-auto grid max-w-2xl gap-4 p-4">
      <WorkshopProvider instanceId={island.id}>
        <h2>Forest undergrowth · 2.0</h2>
        <Subscribe title="Forest undergrowth" release={release} />
        <Workshop
          api={api}
          instanceId={island.id}
          name={island.name}
          game={game}
          items={items}
          folder={folder}
          locked={false}
          online
          done={() => {}}
        />
      </WorkshopProvider>
    </div>
  );
}
const meta = { title: 'Library/Minecraft/Workshop', component: Story } satisfies Meta<typeof Story>;
export default meta;
export const Pinned: StoryObj<typeof meta> = {};
