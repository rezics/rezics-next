import type { Meta, StoryObj } from '@storybook/react-vite';
import type { AssetEntry } from '../../../shared/library-cloud';
import { LauncherApp } from '../../main';
import { withDesktop } from '../../stories/desktop';

const meta = {
  title: 'Library/Creative assets',
  component: LauncherApp,
  args: { development: false },
  tags: ['api-owner'],
} satisfies Meta<typeof LauncherApp>;
export default meta;
type Story = StoryObj<typeof meta>;

// The two versions match the Web Assets story. The type and title alone cannot distinguish them.
const examples: [number, AssetEntry['type'], string, string?][] = [
  [1, 'rezics:CreativeAsset', 'Harbor lantern'],
  [101, 'rezics:AssetVersion', 'Harbor lantern', '1.2 · GLB'],
  [102, 'rezics:AssetVersion', 'Harbor lantern', '1.2 · FBX'],
  [201, 'rezics:Package', 'Harbor props'],
  [301, 'rezics:PackageRelease', 'Harbor props', '2.0 · ZIP'],
  [105, 'rezics:AssetVersion', 'Dockside bell', '1.0 · WAV'],
];
const entries: AssetEntry[] = Array.from({ length: 25 }, (_, i) => {
  const [number, type, title, description]: (typeof examples)[number] = examples[i] ?? [
    400 + i,
    'rezics:AssetVersion',
    'Pier detail ' + (i - examples.length + 1),
  ];
  return {
    subjectId: '0193cb00-0003-7000-8000-' + String(8000 + number).padStart(12, '0'),
    type,
    title,
    ...(description && { description }),
  };
});

export const Connected: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open REZICS online → Assets. This device simulates a two-page Library, a GLB file picker and a project folder. No files are read or written.',
      },
    },
  },
  beforeEach() {
    const reset = withDesktop('returning', () => ({
      readRezicsDevice: async () => ({
        connected: true,
        account: {
          id: '018943aa-abcd-4abc-9abc-0123456789ab',
          name: 'River',
          remembered: false,
          scopes: ['collection:read', 'subject:read'],
        },
      }),
      setRezicsConnected: async () => {},
      async runCloudCommand(_account, command, args) {
        switch (command) {
          case 'openLibrarySources':
            return { handle: 'review', selected: [], saved: null };
          case 'readLibraryAssets':
            return args[1]
              ? { status: 'ready', entries: entries.slice(24), next: null }
              : { status: 'ready', entries: entries.slice(0, 24), next: 'another' };
          case 'reviewLibraryAsset': {
            const index = entries.findIndex(({ subjectId }) => subjectId === args[1]);
            const name =
              index === 1
                ? 'lantern.glb'
                : index === 2
                  ? 'lantern.fbx'
                  : index === 4
                    ? 'harbor.zip'
                    : index === 5
                      ? 'bell.wav'
                      : 'pier.obj';
            return {
              ticket: 'picked',
              subjectId: args[1],
              name,
              size: 2094132,
              sha256: 'abcdef01'.repeat(8),
              format: index === 1 ? 'model/gltf-binary' : name.split('.')[1]!.toUpperCase(),
              measured: index === 1,
              evidence: args[1] === entries[1]?.subjectId ? 'matched' : 'unverified',
            };
          }
          case 'addAssetToProject':
            return 'Waterfront/REZICS-N37jx9';
          case 'openLibraryAsset':
            throw new Error('The desktop host opens this Subject in your browser.');
          case 'discardAssetReview':
          case 'closeLibrarySources':
            return;
          default:
            throw new Error('This example covers the Assets panel.');
        }
      },
    }))();
    window.localStorage.setItem('rezics.launcher.mode', 'device');
    return reset;
  },
};
