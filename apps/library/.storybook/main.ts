import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';

const config: StorybookConfig = {
  // The native Vite config targets the Electron app directory.
  framework: { name: '@storybook/react-vite', options: { builder: { viteConfigPath: null } } },
  stories: ['../src/**/*.stories.tsx', '../src/**/*.mdx'],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: ['Overview', 'Library', ['Installed Games', ['Returning Player', '*']], 'Reading', 'Packages'],
    },
  ],
  addons: ['@storybook/addon-vitest', '@storybook/addon-a11y', '@storybook/addon-mcp', '@storybook/addon-docs'],
  features: {
    viewportStoryGlobals: true,
    componentsManifest: !process.argv.includes('--test'),
    docgenServer: true,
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
