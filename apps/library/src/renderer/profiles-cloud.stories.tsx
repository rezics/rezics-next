import type { Meta, StoryObj } from '@storybook/react-vite';
import type { CloudProps } from './cloud-props';
import { CloudPanel } from './profiles-cloud';

const game = { id: 'game-island', name: 'Island', kind: 'local' } as const;
const profile = { label: 'Island', edition: 'Winter', patch: '2.1', kind: 'local' };
const names = Array.from({ length: 100 }, (_, i) => 'island-' + String(i + 1).padStart(3, '0') + '.pak');
const local = {
  game: 'studio.island',
  version: '2.1',
  loader: 'island.packs',
  loaderVersion: '1.0',
  artifacts: names.map((name, i) => ({
    id: 'mod.' + name,
    source: 'local',
    version: '',
    releaseId: '',
    enabled: true,
    requires: [],
    digest: String(i).padStart(64, '0'),
  })),
};
const order = names.toReversed();
const review = {
  id: 'island',
  key: 'order',
  kind: 'mods',
  profile,
  local,
  remote: { ...local, artifacts: local.artifacts.toReversed() },
  revision: 21,
  choices: ['adjust'],
  warnings: [],
  requested: 0,
  adjustment: [
    'Apply complete load order to enabled.txt',
    'Enabled in order',
    ...order.map((name, i) => String(i + 1) + '. ' + name),
    'Disabled',
    'Before',
    names.join('\n'),
    'After',
    order.join('\n'),
  ].join('\n'),
};
const api = {
  listPortableProfiles: async () => ({
    links: [{ instanceId: game.id, profileId: 'island' }],
    loaders: [{ id: local.loader, title: 'Packs' }],
    collections: [],
    profiles: [{ id: 'island', value: profile }],
  }),
  reviewPortableProfile: async () => review,
  applyPortableProfile: async () => ({}),
} as unknown as CloudProps['api'];
function Order() {
  return (
    <div className="mx-auto max-w-3xl p-4">
      <CloudPanel
        instance={game}
        instances={[game]}
        accountId="owner"
        api={api}
        refresh={() => {}}
        openGame={() => {}}
      />
    </div>
  );
}
const meta = { title: 'Library/Profiles/Mod order', component: Order } satisfies Meta<typeof Order>;
export default meta;
export const Reversed: StoryObj<typeof meta> = {};
