import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';

const config: StorybookConfig = {
  // Neither manifest nor service worker belongs to the review site.
  framework: { name: '@storybook/react-vite', options: { builder: { viteConfigPath: null } } },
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
        ['New tab', ['Personal window', '*'], 'Remote servers'],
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
  async viteFinal(config) {
    config.publicDir = false;
    config.worker = { ...config.worker, format: 'es' };
    config.define = {
      ...config.define,
      'import.meta.env.REZICS_WEB_ORIGIN': JSON.stringify('https://rezics.com'),
      'import.meta.env.GOOGLE_DOCS': 'true',
    };
    config.resolve ??= {};
    config.resolve.dedupe = [...new Set([...(config.resolve.dedupe ?? []), 'react', 'react-dom'])];
    config.plugins ??= [];
    config.plugins.push(tailwindcss());
    return config;
  },
};

export default config;
