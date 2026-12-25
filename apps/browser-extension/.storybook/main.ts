import type { StorybookConfig } from '@storybook/react-vite';
import { fileURLToPath } from 'node:url';

const config: StorybookConfig = {
  framework: {
    name: '@storybook/react-vite',
    options: { builder: { viteConfigPath: fileURLToPath(new URL('./vite.config.ts', import.meta.url)) } },
  },
  stories: [
    '../src/stories/**/*.stories.tsx',
    '../../browser-scripts/src/stories/**/*.stories.tsx',
    '../src/stories/**/*.mdx',
  ],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: [
        'Overview',
        'Workspace',
        [
          'New tab',
          ['Research Desk', 'Personal Window', '*'],
          'Layouts',
          ['Coastal Survey', '*'],
          'Local links',
          ['Moved File', '*'],
          'Remote servers',
          ['Saved Destination', '*'],
          'Agents',
          ['Concurrent Requests', '*'],
          'Knowledge',
          ['Research Notes', '*'],
        ],
        'Connect',
        [
          'Side panel',
          ['Saved conversations', '*'],
          'Conversations',
          ['Saved Workspace', '*'],
          'Web clipper',
          ['Saved research', '*'],
        ],
        'Scripts',
        ['Manager', ['Catalogue', '*']],
        'Website integration',
        ['Web clipper', ['Clip a Wikipedia passage', '*'], 'User scripts', ['Reading Assistant', '*']],
      ],
    },
  ],
  addons: ['@storybook/addon-a11y', '@storybook/addon-mcp', '@storybook/addon-docs'],
  features: {
    viewportStoryGlobals: true,
    componentsManifest: !process.argv.includes('--test'),
    docgenServer: true,
    sidebarOnboardingChecklist: false,
  } as NonNullable<StorybookConfig['features']> & { viewportStoryGlobals: true },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
};

export default config;
