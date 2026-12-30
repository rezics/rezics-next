import { uiInventory } from '../../../scripts/storybook/ui-inventory.ts';
import { editorMessages } from './editor-messages.ts';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
// The shadcn components import their primitives from many packages. Pre-bundle them up front: Vite otherwise
// optimizes each on first use, reloads the page mid-run, and loads React twice.
const shadcn = local('../src/shadcn');
const shadcnEntries = [
  ...new Set(
    readdirSync(shadcn)
      .filter((file) => file.endsWith('.tsx'))
      .flatMap((file) =>
        [...readFileSync(`${shadcn}/${file}`, 'utf8').matchAll(/from ["']([^"'./][^"']*)["']/g)].map(
          (match) => match[1]!,
        ),
      )
      .filter((specifier) => !/^(?:react(?:-dom)?(?:\/|$)|@rezics\/|cn$)/.test(specifier)),
  ),
].sort();

const testPackage = process.env.REZICS_STORYBOOK_TEST_PACKAGE;

const config: StorybookConfig = {
  framework: { name: '@storybook/react-vite', options: {} },
  staticDirs: [{ from: '../../../fixtures/storybook/media', to: '/media' }],
  features: {
    viewportStoryGlobals: true,
    componentsManifest: true,
    docgenServer: true,
    sidebarOnboardingChecklist: false,
  } as NonNullable<StorybookConfig['features']> & { viewportStoryGlobals: true },
  stories: [
    ...(testPackage !== 'editor' ? ['../src/**/*.stories.tsx'] : []),
    ...(testPackage !== 'ui' ? ['../../editor/src/**/*.stories.tsx'] : []),
    ...(!testPackage ? ['../src/**/*.mdx'] : []),
    ...(process.env.REZICS_UI_ACCESSIBILITY_PROBE === '1' ? ['../tests/fixtures/accessibility-probe.stories.tsx'] : []),
  ],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: [
        'Overview',
        'Design Foundations',
        'Actions',
        'Forms',
        'Navigation',
        'Overlays',
        'Data Display',
        'Feedback',
        'Media',
        'Layout',
        'Editor',
        ['Overview', 'Writing', 'Reading', 'Preferences'],
      ],
    },
  ],
  addons: [
    '@storybook/addon-vitest',
    '@storybook/addon-a11y',
    '@storybook/addon-mcp',
    ...(!testPackage ? ['@storybook/addon-docs'] : []),
  ],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  async viteFinal(config) {
    config.define = {
      ...config.define,
      __EDITOR_MESSAGES__: JSON.stringify(editorMessages()),
      ...(!testPackage && { __UI_MODULES__: JSON.stringify(uiInventory()) }),
    };
    config.plugins ??= [];
    config.plugins.push(tailwindcss());
    config.optimizeDeps ??= {};
    config.optimizeDeps.include = [
      ...new Set([...(config.optimizeDeps.include ?? []), ...shadcnEntries, 'date-fns/locale']),
    ];
    return config;
  },
};

export default config;
