import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import authMessages from '../../auth/project.inlang/paraglide.config.ts';
import webMessages from '../project.inlang/paraglide.config.ts';
import { clientModuleSelectorEsm } from '../scripts/client-module-esm.ts';
import { messageImports } from '../scripts/message-imports.ts';
import { appMessagePlugin } from '../scripts/paraglide-vite.ts';
import { webViteWalkClientOptimizeDeps } from '../tests/support/vite-dep-cache.ts';
import { childCatalogues } from './catalogues.ts';
import { browserRoutes } from './browser-routes.ts';
import { staticDocgen } from './static-docgen.ts';
import { storyKernelOrigin } from './kernel-origin.ts';
import { privacyContactPreview } from './privacy-contact-preview.ts';

const app = fileURLToPath(new URL('..', import.meta.url));
const auth = resolve(app, '../auth');
const testBuild = process.argv.includes('--test');
const zonesReview = process.env.STORYBOOK_REVIEW === 'zones';
// Keep the closed trial fixture in an opt-in local development catalogue.
const achievementReview = process.argv[2] === 'dev' && process.env.STORYBOOK_PRIVATE_ACHIEVEMENTS === '1';
const scopedReview = zonesReview || achievementReview;
const storyLinkScript = readFileSync(new URL('./story-link-redirect.js', import.meta.url), 'utf8');
const componentRefs: Record<string, { title: string; url: string }> =
  process.env.STORYBOOK_DISABLE_COMPONENT_REF === '1'
    ? {}
    : Object.fromEntries(
        childCatalogues.map(({ id, title, origin, port }) => [
          id,
          { title, url: process.env[origin] ?? `http://127.0.0.1:${port}` },
        ]),
      );

const preserveStoryLinks = (head = '') => {
  const launcher = componentRefs.launcher?.url;
  const attribute = launcher ? ` data-launcher="${encodeURIComponent(launcher)}"` : '';
  return `<script${attribute}>${storyLinkScript}</script>${head}`;
};

// A fresh pass also catches deletions/renames and never trusts ignored output after a failed generation.
const result = spawnSync('node', ['.storybook/generate-routes.ts'], { cwd: app, stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`Could not generate the application route tree (exit ${result.status}).`);

const config: StorybookConfig = {
  managerHead: preserveStoryLinks,
  previewHead: preserveStoryLinks,
  framework: {
    name: '@storybook/react-vite',
    options: { builder: { viteConfigPath: null } },
  },
  // Keep builder docgen while the workspace uses the TypeScript 7 beta.
  features: {
    viewportStoryGlobals: true,
    componentsManifest: !testBuild && !scopedReview,
    docgenServer: false,
    sidebarOnboardingChecklist: false,
  } as NonNullable<StorybookConfig['features']> & {
    viewportStoryGlobals: true;
  },
  ...(scopedReview ? { typescript: { reactDocgen: false } } : {}),
  stories: achievementReview
    ? ['./private/achievements.stories.tsx']
    : zonesReview
      ? [
          '../src/stories/zones/**/*.stories.tsx',
          '../src/stories/realms/directory/**/*.stories.tsx',
          '../src/discovery/**/*.stories.tsx',
          '../src/stories/discover/browse.stories.tsx',
          '../src/discovery/**/*.mdx',
          '../src/stories/discover/search/header-search/header-search.stories.tsx',
        ]
      : ['../src/**/*.stories.tsx', '../src/**/*.mdx', '../../auth/src/**/*.stories.tsx', '../../auth/src/**/*.mdx'],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: [
        'Overview',
        'Design Foundations',
        'Zones',
        [
          'Discovery',
          ['Zones', 'Realms', 'Books', 'Anime', 'Manga', 'Game', 'Software'],
          'Encyclopedia',
          '*',
          'Source Previews',
        ],
        'Book',
        [
          'Works',
          [
            'Complete Book Overview',
            'Editions and Translations',
            'Series and Reading Order',
            'Published and Web Novels',
            'Manga Chapters and Volumes',
            'Ratings and Reviews',
            'Review Composer',
            'Author and Similar Books',
            'Missing Metadata',
            'Long Multilingual Titles',
            '*',
          ],
          'Reader',
          'Components',
        ],
        'Feeds',
        ['Home', ['Home Feed'], 'Items'],
        'Lists',
        ['Type Lists', 'Member Lists'],
        'Discover',
        ['Browse by Type', 'Collections', 'Search', ['Header Results'], 'Components'],
        'Realms',
        ['Realm - Readers Across Languages', 'Realm - Little Prince Readers'],
        'Library',
        'Subjects',
        'Community',
        'Commerce',
        'Account',
        'Catalogue',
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
    { from: './public', to: '/' },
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
    const review = development && (scopedReview || process.env.STORYBOOK_REVIEW === '1');
    const storyPlugins = (plugins: typeof config.plugins): typeof config.plugins =>
      plugins?.flatMap((plugin) =>
        Array.isArray(plugin)
          ? storyPlugins(plugin)
          : plugin &&
              typeof plugin === 'object' &&
              'name' in plugin &&
              (/cloudflare|tanstack/.test(String(plugin.name)) ||
                ((staticOutput || review) && plugin.name === 'storybook:react-docgen-plugin'))
            ? []
            : [plugin],
      ) ?? [];
    config.plugins = storyPlugins(config.plugins) ?? [];
    // The static build already extracts component props for its JSON manifest.
    if (staticOutput && !testBuild && !scopedReview) config.plugins.unshift(staticDocgen(staticOutput));
    // Run before React transforms; this allocates no Start/Cloudflare runtime or route watcher.
    config.plugins.unshift(await browserRoutes(app));
    if (!scopedReview) config.plugins.push(privacyContactPreview());
    config.server ??= {};
    config.server.allowedHosts = ['127.0.0.1', 'localhost'];
    if (scopedReview && development && config.server.watch !== null) {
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
    for (const [root, options] of [
      [app, webMessages],
      [auth, authMessages],
    ] as const) {
      config.plugins.push(
        ...appMessagePlugin(root, {
          ...options,
          project: resolve(root, 'project.inlang'),
          outdir: resolve(root, options.outdir),
        }),
      );
      config.plugins.push(messageImports(root, development ? 'serve' : 'build'));
    }
    config.plugins.push(tailwindcss());
    config.optimizeDeps ??= {};
    if (development) {
      config.plugins.push(clientModuleSelectorEsm());
      // Storybook adds every story to the optimizer's scan. The raw graph reaches server-only routes before the
      // browser route transform can remove them. Prebundle the browser dependencies without scanning that graph.
      config.optimizeDeps.noDiscovery = true;
    }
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
        '@xyflow/react',
        ...(development
          ? [
              ...webViteWalkClientOptimizeDeps.include,
              '@rezics/client > @elysia/eden',
              '@rezics/client > elysia',
              '@rezics/ui > embla-carousel-react',
              '@storybook/addon-a11y > axe-core',
            ]
          : []),
      ]),
    ];
    return config;
  },
};

export default config;
