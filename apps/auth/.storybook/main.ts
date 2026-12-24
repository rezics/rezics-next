import { brandAssets } from '@rezics/brand-tools/web';
import { readFileSync } from 'node:fs';
import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { messageImports } from '../../web/scripts/message-imports.ts';
import { appMessagePlugin } from '../../web/scripts/paraglide-vite.ts';
import messages from '../project.inlang/paraglide.config.ts';
import { accountAliases } from './aliases.ts';

const app = fileURLToPath(new URL('..', import.meta.url));

const accountLinks = readFileSync(new URL('./story-link-redirect.js', import.meta.url), 'utf8');
const preserveStoryLinks = (head = '') => `<script>${accountLinks}</script>${head}`;

const config: StorybookConfig = {
  // Stories mount their own routes. Keep the production Worker and Start server out of the preview.
  managerHead: preserveStoryLinks,
  previewHead: preserveStoryLinks,
  framework: { name: '@storybook/react-vite', options: { builder: { viteConfigPath: null } } },
  stories: ['../src/**/*.stories.tsx', '../src/**/*.mdx'],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: [
        'Overview',
        'Account',
        [
          'Account Site',
          ['Account Home', ['Signed In', '*'], '*'],
          'Sign In',
          'Sign Up',
          'Recovery',
          'Security',
          'Connected Applications',
          'Organizations',
          ['Membership Page', ['Owner Roster', 'Restricted Roster', '*'], '*'],
          'Managed Accounts',
          'Account Lifecycle',
        ],
      ],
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
  async viteFinal(config, { configType }) {
    config.resolve ??= {};
    config.resolve.alias = { ...config.resolve.alias, ...accountAliases };
    config.plugins ??= [];
    config.plugins.push(
      brandAssets('auth'),
      ...appMessagePlugin(app, {
        ...messages,
        project: resolve(app, 'project.inlang'),
        outdir: resolve(app, messages.outdir),
      }),
      messageImports(app, configType === 'DEVELOPMENT' ? 'serve' : 'build'),
      tailwindcss(),
    );
    return config;
  },
};

export default config;
