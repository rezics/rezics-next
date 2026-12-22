import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';

const config: StorybookConfig = {
  // The app's Vite config installs the offline shell and builds a separate extension.
  framework: { name: '@storybook/react-vite', options: { builder: { viteConfigPath: null } } },
  stories: ['../src/stories/**/*.stories.tsx', '../src/stories/**/*.mdx'],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: [
        'Overview',
        'Everyday',
        ['Studio accounts', '*'],
        'Authenticator',
        ['All vaults', '*'],
        'Folders',
        ['Studio library', '*'],
        'Sync',
        'History',
        'Sharing',
        'Onboarding',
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
  core: { disableTelemetry: true },
  async viteFinal(config) {
    config.plugins ??= [];
    config.plugins.push(tailwindcss());
    return config;
  },
};

export default config;
