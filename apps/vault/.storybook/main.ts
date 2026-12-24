import { readFileSync } from 'node:fs';
import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';

const storyLinks = readFileSync(new URL('./story-link-redirect.js', import.meta.url), 'utf8');
const preserveStoryLinks = (head = '') => `<script>${storyLinks}</script>${head}`;

const config: StorybookConfig = {
  managerHead: preserveStoryLinks,
  previewHead: preserveStoryLinks,
  // The app's Vite config installs the offline shell and builds a separate extension.
  framework: { name: '@storybook/react-vite', options: { builder: { viteConfigPath: null } } },
  stories: ['../src/stories/**/*.stories.tsx', '../src/stories/**/*.mdx'],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: [
        'Overview',
        'Items',
        ['Logins', ['Studio mail login', '*'], 'Recovery codes', 'Folders', ['Studio library', '*'], 'Trash'],
        'Authenticator',
        ['Rotating codes', ['Accounts across vaults', '*'], 'Linked account'],
        'Devices',
        ['Sync', ['Paired devices', 'First download', '*'], 'History', 'Backups', ['Scheduled backups', '*']],
        'Access',
        [
          'Sharing',
          ['Manage item access', '*'],
          'Profile setup',
          'Profile recovery',
          'Device approval',
          ['Register a trusted device', 'Requesting device', 'Review a device request', '*'],
        ],
      ],
    },
  ],
  addons: ['@storybook/addon-a11y', '@storybook/addon-mcp', '@storybook/addon-docs'],
  features: {
    componentsManifest: !process.argv.includes('--test'),
    docgenServer: true,
    viewportStoryGlobals: true,
    sidebarOnboardingChecklist: false,
  } as NonNullable<StorybookConfig['features']> & { viewportStoryGlobals: true },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  async viteFinal(config) {
    config.plugins ??= [];
    config.plugins.push(tailwindcss());
    return config;
  },
};

export default config;
