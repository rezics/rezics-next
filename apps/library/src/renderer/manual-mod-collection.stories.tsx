import type { ManualModStatus } from '@rezics/launcher-core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { DesktopApi } from '../shared/desktop';
import type { Manifest } from '../shared/profiles-cloud';
import { LauncherApp } from './main';
import { withDesktop } from './stories/desktop';
import { manualModFixture } from './stories/manual-mods';

const meta = {
  title: 'Packages/Mod file collections',
  component: LauncherApp,
  args: { development: false },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof LauncherApp>;
export default meta;
type Story = StoryObj<typeof meta>;

function example(long = false) {
  const job = 'f93ac681'.repeat(8);
  const first: ManualModStatus['items'][number] = {
    id: 'Example-Team-Compass-1.2.0',
    filename: 'Example-Team-Compass-1.2.0.zip',
    size: 146221,
    digest: '780dfa3e'.repeat(8),
    algorithm: 'sha256',
    status: 'changed',
    page: 'https://thunderstore.io/c/riskofrain2/p/Example-Team/Compass/',
  };
  const queue: ManualModStatus = {
    job,
    state: 'waiting',
    items: [
      first,
      {
        id: 'Harbor-Fleet-RouteMarkers-1.3.2',
        filename: 'Harbor-Fleet-RouteMarkers-1.3.2.zip',
        digest: '29b46717'.repeat(8),
        algorithm: 'sha256',
        status: 'missing',
        size: 3215037,
        page: 'https://thunderstore.io/c/riskofrain2/p/Harbor-Fleet/RouteMarkers/',
      },
      {
        id: 'bbepis-BepInExPack-5.4.0',
        filename: 'bbepis-BepInExPack-5.4.0.zip',
        digest: 'b27ec44e'.repeat(8),
        algorithm: 'sha256',
        size: 6138506,
        status: 'available',
        page: 'https://thunderstore.io/c/riskofrain2/p/bbepis/BepInExPack/',
      },
    ],
  };
  if (long) {
    for (const [index, name] of ['Beacon', 'Lightship', 'Map', 'North', 'Pilot', 'Ship', 'Signals'].entries()) {
      queue.items.push({
        id: 'Harbor-Expedition-Crew-' + name + '-2.1.0',
        algorithm: 'sha512',
        digest: (index + '5ed8596').repeat(16),
        status: 'missing',
      });
    }
  }
  return manualModFixture(
    [queue, { job: 'e7d32ac5'.repeat(8), state: 'available', items: [{ ...first, status: 'available' }] }],
    true,
  );
}

const open: NonNullable<Story['play']> = async ({ canvas, userEvent }) => {
  await userEvent.click(await canvas.findByRole('button', { name: 'Task Hub' }));
  await userEvent.click(await canvas.findByRole('button', { name: 'Open collection f93ac681f9' }));
  await canvas.findByRole('button', { name: 'Choose file for Example-Team-Compass-1.2.0' });
};

export const ResumeCollection: Story = {
  beforeEach: withDesktop('returning', () => example()),
  play: open,
};

export const ManyFiles: Story = {
  beforeEach: withDesktop('returning', () => example(true)),
  play: open,
};

function linkedProfile(): Partial<DesktopApi> {
  const profileId = '7d8a4918-8754-47ab-98c6-51bfc6d4993c';
  const instanceId = 'game-river';
  const profile = {
    kind: 'minecraft' as const,
    label: 'River valley',
    edition: 'Friends server',
    patch: '1.21.1',
    subjectId: null,
  };
  const local = {
    game: 'rezics.minecraft',
    version: '1.21.1',
    loader: 'fabric',
    loaderVersion: '0.16.10',
    artifacts: [],
  };
  const jobs: ManualModStatus[] = [];
  const requested: ManualModStatus = {
    job: 'ace49831'.repeat(8),
    state: 'waiting',
    items: [
      {
        id: 'modrinth.Lighthouse',
        status: 'missing',
        version: '3.1.1',
        releaseId: '7r9Bx',
        page: 'https://modrinth.com/mod/Lighthouse',
        digest: '96d829fe'.repeat(16),
        algorithm: 'sha512',
      },
      { id: 'local.' + '95a463b1'.repeat(8), status: 'missing', digest: '6ac1e82e'.repeat(8), algorithm: 'sha256' },
    ],
  };
  const remote: Manifest = {
    ...local,
    artifacts: requested.items.map((item) => ({
      id: item.id,
      version: item.version ?? '',
      releaseId: item.releaseId ?? '',
      digest: item.digest,
      source: item.page ? 'modrinth' : 'local',
      enabled: true,
      requires: [],
    })),
  };
  function collect() {
    if (!jobs.length) jobs.push(structuredClone(requested));
    return { job: requested.job };
  }
  const warnings = remote.artifacts.map((item) => 'Missing ' + item.id + '.');
  return {
    ...manualModFixture(jobs),
    async reviewPortableModList(id, loader) {
      if (id !== instanceId) throw new Error('Choose River valley for this example.');
      if (loader) return { key: 'save', local, incoming: null, warnings: [], requested: 0 };
      return { key: 'read', local, incoming: remote, warnings, requested: remote.artifacts.length };
    },
    async applyPortableModList(key) {
      return key === 'save' ? { file: 'D:/Documents/mods.json' } : collect();
    },
    async readRezicsDevice() {
      return { connected: true, account: { id: 'player', name: 'Sky', remembered: true, scopes: ['app_data:read'] } };
    },
    async setRezicsConnected() {},
    async runCloudCommand(_account: string, command: string, args: unknown[]) {
      if (command === 'listPortableProfiles')
        return {
          profiles: [{ id: profileId, value: profile }],
          links: [{ instanceId, profileId }],
          loaders: [],
          collections: [],
        };
      if (command === 'reviewPortableProfile')
        return {
          kind: 'mods',
          key: 'check',
          id: profileId,
          revision: 4,
          choices: ['collect'],
          warnings,
          profile,
          local,
          remote,
          adjustment: null,
          requested: remote.artifacts.length,
        };
      if (command !== 'applyPortableProfile' || args[2] !== 'collect')
        throw new Error('Review the cloud mod list again.');
      return collect();
    },
  };
}

export const LinkedProfile: Story = {
  beforeEach: () => {
    const reset = withDesktop('returning', linkedProfile)();
    window.localStorage.setItem('rezics.launcher.mode', 'device');
    return reset;
  },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('button', { name: 'REZICS online' });
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await userEvent.click(await canvas.findByRole('button', { name: 'Profile and sync' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Read private profiles' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Compare Minecraft mods' }));
    await canvas.findByRole('button', { name: 'Collect missing files' });
  },
};

export const PortableList: Story = {
  beforeEach: withDesktop('returning', linkedProfile),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Task Hub' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Portable mod list' }));
    await userEvent.click(await canvas.findByRole('button', { name: /^River valley.*game-river/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose mod list' }));
    await canvas.findByRole('button', { name: 'Collect missing files' });
  },
};
