import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { browserRoutes } from './browser-routes.ts';
import { storyCatalogueRebuild } from './catalogue-rebuild.ts';
import { staticDocgen } from './static-docgen.ts';
import { storyKernelOrigin } from './kernel-origin.ts';
import { appMessagePlugin, catalogueParaglideImports } from '../scripts/paraglide-vite.ts';
import { generatedMessageSourceMaps } from '../scripts/generated-message-source-maps.ts';

const app = fileURLToPath(new URL('..', import.meta.url));
const testBuild = process.argv.includes('--test');
const zonesReview = process.env.STORYBOOK_REVIEW === 'zones';
const componentRefs =
  process.env.STORYBOOK_DISABLE_COMPONENT_REF === '1'
    ? {}
    : { ui: { title: 'UI Library', url: process.env.STORYBOOK_UI_URL ?? 'http://localhost:6007' } };

// A fresh pass also catches deletions/renames and never trusts ignored output after a failed generation.
const result = spawnSync('node', ['.storybook/generate-routes.ts'], { cwd: app, stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`Could not generate the application route tree (exit ${result.status}).`);

const config: StorybookConfig = {
  framework: {
    name: '@storybook/react-vite',
    options: { builder: { viteConfigPath: null } },
  },
  // Keep builder docgen while the workspace uses the TypeScript 7 beta.
  features: {
    viewportStoryGlobals: true,
    componentsManifest: !testBuild && !zonesReview,
    docgenServer: false,
  } as NonNullable<StorybookConfig['features']> & {
    viewportStoryGlobals: true;
  },
  ...(zonesReview ? { typescript: { reactDocgen: false } } : {}),
  stories: zonesReview
    ? [
        '../src/stories/zones*.stories.tsx',
        '../src/stories/zones/**/*.stories.tsx',
        '../src/stories/zone-directory.stories.tsx',
        '../src/stories/realm-directory.stories.tsx',
      ]
    : [
        '../src/stories/**/*.stories.tsx',
        '../src/stories/**/*.mdx',
        '../src/shell/**/*.stories.tsx',
        '../../auth/src/stories/**/*.stories.tsx',
      ],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: [
        'Overview',
        'Library',
        'Subjects',
        'Discovery',
        'Community',
        'Commerce',
        'Account',
        'Catalogue',
        'Zones',
        'Imports',
        'Content',
        'Moderation',
        'Site Shell',
        '*',
      ],
    },
  ],
  refs: componentRefs,
  addons: ['@storybook/addon-vitest', '@storybook/addon-a11y', '@storybook/addon-mcp', '@storybook/addon-docs'],
  core: { disableTelemetry: true },
  // Generated cover images for the recorded summaries, served where the site's media route would be.
  staticDirs: [
    { from: '../public', to: '/' },
    {
      from: '../node_modules/@fontsource-variable/manrope/files',
      to: '/node_modules/@fontsource-variable/manrope/files',
    },
    { from: './media', to: '/media' },
  ],
  async viteFinal(config, { configType, outputDir }) {
    config.define = {
      ...config.define,
      'import.meta.env.REZICS_STORYBOOK_KERNEL_ORIGIN': JSON.stringify(storyKernelOrigin),
    };
    const staticOutput = configType === 'PRODUCTION' ? outputDir : undefined;
    const development = configType === 'DEVELOPMENT';
    const managedPreview = development && Boolean(process.env.REZICS_ASPIRE_ENDPOINTS);
    const review = development && (zonesReview || process.env.STORYBOOK_REVIEW === '1');
    const storyPlugins = (plugins: typeof config.plugins): typeof config.plugins =>
      plugins?.flatMap((plugin) =>
        Array.isArray(plugin)
          ? storyPlugins(plugin)
          : plugin &&
              typeof plugin === 'object' &&
              'name' in plugin &&
              (/cloudflare|tanstack/.test(String(plugin.name)) ||
                ((staticOutput || review || managedPreview) && plugin.name === 'storybook:react-docgen-plugin'))
            ? []
            : [plugin],
      ) ?? [];
    config.plugins = storyPlugins(config.plugins) ?? [];
    // The static build already extracts component props for its JSON manifest.
    if (staticOutput && !testBuild) config.plugins.unshift(staticDocgen(staticOutput));
    // Run before React transforms; this allocates no Start/Cloudflare runtime or route watcher.
    config.plugins.unshift(await browserRoutes(app));
    config.server ??= {};
    config.server.allowedHosts = ['127.0.0.1', 'localhost'];
    if (zonesReview && configType === 'DEVELOPMENT' && config.server.watch !== null) {
      const previous = config.server.watch?.ignored;
      config.server.watch = {
        ...config.server.watch,
        ignored: [
          ...(Array.isArray(previous) ? previous : previous ? [previous] : []),
          // The translation catalogs and generated entry points remain watched.
          '**/src/paraglide/messages',
          '**/src/paraglide/messages/**',
        ],
      };
    }
    config.resolve ??= {};
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      'cloudflare:workers': fileURLToPath(new URL('./cloudflare-workers.ts', import.meta.url)),
      '@tanstack/react-start/server': fileURLToPath(new URL('./react-start.ts', import.meta.url)),
      '@tanstack/react-start': fileURLToPath(new URL('./react-start.ts', import.meta.url)),
    };
    config.plugins ??= [];
    // The dev browser loads every re-export in a message barrel. Give each app its own
    // locale-module output so opening a story also works alongside the live application.
    const messagesDirectory = development ? '.temp/storybook-paraglide' : 'src/paraglide';
    const messageOptions = development
      ? { outputStructure: 'locale-modules' as const, emitTsDeclarations: false }
      : {};
    if (development) {
      config.plugins.push(
        catalogueParaglideImports(app, messagesDirectory),
        catalogueParaglideImports(`${app}/../auth`, messagesDirectory),
        generatedMessageSourceMaps(app, messagesDirectory, true),
        generatedMessageSourceMaps(`${app}/../auth`, messagesDirectory, true),
      );
    }
    for (const root of [app, `${app}/../auth`]) {
      const outdir = `${root}/${messagesDirectory}`;
      const rebuild = development ? storyCatalogueRebuild(root, outdir) : undefined;
      if (rebuild) config.plugins.push(rebuild.plugin);
      config.plugins.push(
        appMessagePlugin(
          root,
          {
            project: `${root}/project.inlang`,
            outdir,
            ...(root === app
              ? {}
              : {
                  emitTsDeclarations: true,
                  strategy: ['cookie', 'custom-accept-language', 'baseLocale'],
                  cookieName: 'rezics_locale',
                }),
            ...messageOptions,
          },
          rebuild?.change,
        ),
      );
    }
    config.plugins.push(tailwindcss());
    config.optimizeDeps ??= {};
    // Discover dependencies as scoped stories load, without scanning the generated route tree at startup.
    if (zonesReview) config.optimizeDeps.entries = [];
    // These packages install dependencies in their own node_modules, so a bare id does not resolve from web.
    const throughWorkspace = (id: string): string =>
      id === 'canonicalize' || id === 'typebox' || id.startsWith('@noble/hashes/') ? `@rezics/composition > ${id}` : id;
    config.optimizeDeps.include = [
      ...new Set([
        ...(config.optimizeDeps.include ?? []).map(throughWorkspace),
        '@rezics/composition > canonicalize',
        '@rezics/composition > typebox',
        '@rezics/composition > @noble/hashes/sha2.js',
        '@rezics/composition > @noble/hashes/utils.js',
      ]),
    ];
    return config;
  },
};

export default config;
