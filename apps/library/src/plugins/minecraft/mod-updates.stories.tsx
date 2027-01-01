import type { Meta, StoryObj } from '@storybook/react-vite';
import type { PackagesApi } from '../../renderer/packages';
import { ModUpdates } from './mod-updates';

const packageId = 'studio.trees';
const api = {
  listReleases: async (_: string, cursor?: string) => {
    const n = Number(cursor ?? 1);
    return {
      items: [
        {
          packageId,
          id: 'trees-' + n,
          version: n === 2 ? '4.0' : '2.1',
          compatibility: { kind: 'minecraft-mod', loader: 'fabric', gameVersion: n === 1 ? '1.18' : '1.21.1' },
        },
      ],
      nextCursor: n >= 21 ? null : String(n + 1),
    };
  },
} as unknown as PackagesApi;
const meta = {
  title: 'Library/Minecraft/Mod updates',
  component: ModUpdates,
  args: {
    api,
    instanceId: 'island',
    target: 'Island',
    gameVersion: '1.21.1',
    items: [
      {
        title: 'Forest undergrowth',
        source: 'rezics',
        enabled: false,
        releaseId: 'trees-0',
        id: packageId,
        version: '1.0',
      },
    ],
    locked: false,
    done: () => {},
  },
} satisfies Meta<typeof ModUpdates>;
export default meta;
export const Continue: StoryObj<typeof meta> = {};
