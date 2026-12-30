import { brandAssets } from '@rezics/brand-tools/web';
import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeConfig, type UserConfig } from 'vite';
import { readJourneyDirectory } from '../../../scripts/storybook/read-journeys.ts';
import webMessages from '../project.inlang/paraglide.config.ts';
import { browserChunkName } from '../scripts/browser-chunks.ts';
import { clientModuleSelectorEsm } from '../scripts/client-module-esm.ts';
import { messageImports } from '../scripts/message-imports.ts';
import { appMessagePlugin, catalogueParaglideImports } from '../scripts/paraglide-vite.ts';
import { webViteWalkClientOptimizeDeps } from '../tests/support/vite-dep-cache.ts';
import { childCatalogues } from './catalogues.ts';
import { browserRoutes } from './browser-routes.ts';
import { storyKernelOrigin } from './kernel-origin.ts';
import { privacyContactPreview } from './privacy-contact-preview.ts';

const app = fileURLToPath(new URL('..', import.meta.url));
const testBuild = process.argv.includes('--test');
const zonesReview = process.env.STORYBOOK_REVIEW === 'zones';
// Keep the closed trial fixture in an opt-in local development catalogue.
const achievementReview = process.argv[2] === 'dev' && process.env.STORYBOOK_PRIVATE_ACHIEVEMENTS === '1';
const scopedReview = zonesReview || achievementReview;
const storyLinkScript = readFileSync(new URL('./story-link-redirect.js', import.meta.url), 'utf8');
const accountLinks = readFileSync(new URL('../../auth/.storybook/story-link-redirect.js', import.meta.url), 'utf8');
const vaultLinks = readFileSync(new URL('../../vault/.storybook/story-link-redirect.js', import.meta.url), 'utf8');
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
  const attribute = ['library', 'account']
    .map((id) => {
      const url = componentRefs[id]?.url;
      return url ? ` data-${id}="${encodeURIComponent(url)}"` : '';
    })
    .join('');
  const vault = componentRefs.vault ? `<script data-prefix="vault_">${vaultLinks}</script>` : '';
  return `${vault}<script>${accountLinks}</script><script${attribute}>${storyLinkScript}</script>${head}`;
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
  features: {
    viewportStoryGlobals: true,
    componentsManifest: !testBuild && !scopedReview,
    docgenServer: true,
    sidebarOnboardingChecklist: false,
  } as NonNullable<StorybookConfig['features']> & {
    viewportStoryGlobals: true;
  },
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
      : ['../src/**/*.stories.tsx', '../src/**/*.mdx'],
  storySorts: [
    {
      method: 'alphabetical',
      locales: 'en',
      order: [
        'Overview',
        'Journeys',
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
            'Dream of the Red Chamber',
            'The Atlas of Borrowed Days',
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
          'Catalogue',
          'Components',
        ],
        'Library',
        [
          'Shelf',
          [
            'Books and reading progress',
            'Layouts',
            'Preferences',
            'Navigation',
            'New chapters',
            '*',
            'Archive recovery',
          ],
          'Continue',
          ['Continue Page', 'Continue Reader', 'Continue Workflow', 'Continue Native Binding'],
          'Collections',
          [
            'My Collections',
            'Collection Editor',
            'Collection Presentation',
            'Collection Publication',
            'Collection Rule',
            '*',
            'Collection Access',
            'Archive Collection Recovery',
          ],
          'Progress',
          ['Progress', 'Progress Session', 'Reading Insights', '*', 'Archive Progress Recovery'],
          'Reading Activity',
          'Interactive Reading',
          'Following',
          ['Following', 'Book updates', 'Feeds'],
          'Entries',
          ['Tracked Entries', 'Status Management', 'Selection Review', '*', 'Bulk Operation Recovery'],
          'Labels',
          ['Labels', 'Label Shelf', 'Move selected works'],
          'Copies',
          ['Copies', 'Loans', 'Copies Filters', 'Copies Forms'],
          '*',
          'Imports',
          'Private Data',
        ],
        'Studio',
        [
          'Home',
          'Books',
          [
            'Write chapters',
            'Outline',
            'Release a chapter',
            'Book release',
            ['Select chapters', 'Prepare the whole book', 'Activate a release'],
            'Share editing',
            'Source permissions',
          ],
          'Gamebooks',
          ['Write a gamebook', 'Reader choices', 'Play a draft', 'Choice interactions'],
          'Drafts and articles',
          ['Saved drafts', 'New draft', 'Publish an article'],
          'Editor',
          ['Workbench', 'Saved versions', 'Workbench interactions'],
          'Replies to my writing',
          'Insights',
        ],
        'Feeds',
        ['Home', ['Home Feed'], 'Items'],
        'Lists',
        [
          'Collections',
          [
            'Collection Visit',
            'Collection Page',
            'Personal Reading State',
            'Exact Member Share',
            'Collection Notes',
            'Dynamic Collection',
            'Saved Query Results',
            '*',
            'Dynamic Collection Recovery',
          ],
          'Type Lists',
          'Member Lists',
        ],
        'Discover',
        ['Browse by Type', 'Collections', 'Search', ['Header Results'], 'Benchmarks', 'Components'],
        'Realms',
        ['Realm - Readers Across Languages', 'Realm - Little Prince Readers'],
        'Subjects',
        [
          'Music',
          ['Albums and performances', 'Edition and Tracks', 'Recording Details', 'Album Contents', '*', 'Recording Recovery'],
          'Games',
          ['Works', 'Game Work Sections', 'Release Comparison', 'System Requirements', 'Game Work Recovery'],
          'Subject Page',
          ['Overview', 'Reading First', 'Subject Views', '*', 'Missing Subject', 'View Error'],
          '*',
          'Reference Sections',
        ],
        'Community',
        [
          'Discussions',
          ['Global', 'Slow Mode Policy'],
          'Threads',
          ['Thread Page', 'Thread Reading States'],
          'Posts',
          ['Post Reading', 'Post Editor'],
          'Authoring',
          ['World atlas', 'Atlas editor'],
        ],
        'Commerce',
        [
          'Offers',
          ['Offer Review', 'Subject Purchase'],
          'Orders',
          'Entitlements',
          ['Purchase History', 'Access Details'],
          'Payment Methods',
          'Creator Offers',
          ['Offer History', 'Offer Editor', 'Edition Choice', 'Offer Controls'],
          'Creator Earnings',
          ['Statement History', 'Sales History', 'Statement Details', 'Payment Attestation', 'Statement Lines'],
          'Economy',
        ],
        'Account',
        'Catalogue',
        [
          'Encyclopedia',
          'Editorial Workspace',
          ['Editorial Workspace', 'Editorial Context', 'Publication Editor', 'Draft Preview Review'],
          'Manga',
          ['Manga Creation'],
          'Screen Works',
          ['Screen Creation'],
        ],
        'Content',
        ['Editions', ['Edition Reader', 'Creator Editions Page', 'Edition Publication Page']],
        'Moderation',
        'Staff',
        [
          'Workspace',
          ['Overview'],
          'Moderation',
          ['My Tasks', 'Queue Directory', 'Workbench', 'Moderation Queue', 'Case Inspection', 'Appeal Resolution'],
          'Accounts',
          ['Account Search', 'Verification Review', 'Platform Account Actions', 'Erasure Progress'],
          'Communities',
          'Catalogue',
          'Imports',
          ['Review Queue', 'Review Decisions', 'Person Comparison'],
          'Platform',
          ['Staff Permissions', 'Exposure Management', 'Activity Log'],
        ],
        'Site Shell',
        '*',
      ],
    },
    // Lead with everyday visits when several routes or recovery cases share a CSF file.
    // Leave the other stories in export order.
    {
      includeNames: true,
      order: [
        'Studio',
        [
          'Home',
          ['Studio home', 'My books', 'Discussion drafts', 'Publication history', 'Resume a chapter'],
          'Books',
          [
            'Write chapters',
            [
              'Write a chapter from the outline',
              'New book',
              'Saved chapter outside the outline',
              'Preview unsaved changes',
              'Add a chapter to the outline',
              'Confirm publishing the opening',
              'Review a chapter release',
            ],
            'Outline',
            ['Review a chapter and its position', 'Move a chapter'],
          ],
          'Editor',
          ['Workbench', ['Edit a book chapter', 'Edit a column']],
          'Insights',
          ['Choose a book', 'Releases and withdrawals'],
        ],
        'Library',
        [
          'Shelf',
          [
            'Books and reading progress',
            [
              'My library',
              'Switch books in the current list',
              'Browse a large shelf',
              'Filter by status and type',
              'Choose table columns',
              'Keep selection across layouts',
              'Saved chapter on the shelf',
              'Different books at chapter 2',
            ],
            'Bookmarks and availability',
            ['Account Bookmarks', 'Pinned Collections', 'Everything And Liked'],
          ],
        ],
      ],
    },
  ],
  refs: componentRefs,
  addons: ['@storybook/addon-vitest', '@storybook/addon-a11y', '@storybook/addon-mcp', '@storybook/addon-docs'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // Keep fixture media on the site's real variant paths.
  staticDirs: [
    { from: '../../../fixtures/storybook/media', to: '/media' },
    { from: '../public', to: '/' },
    { from: './public', to: '/' },
    {
      from: '../node_modules/@fontsource-variable/manrope/files',
      to: '/node_modules/@fontsource-variable/manrope/files',
    },
    { from: './media', to: '/media' },
  ],
  async viteFinal(config, { configType }) {
    config.define = {
      ...config.define,
      'import.meta.env.REZICS_STORYBOOK_KERNEL_ORIGIN': JSON.stringify(storyKernelOrigin),
    };
    const development = configType === 'DEVELOPMENT';
    if (!development) {
      // Keep the preview runtime separate from the router shared by page stories. Otherwise
      // thousands of concurrent module preloads can starve styles and other catalogue indexes.
      config = mergeConfig(config, {
        build: {
          rolldownOptions: {
            output: {
              sanitizeFileName: browserChunkName,
              codeSplitting: {
                maxSize: 2 * 1024 * 1024,
                groups: [
                  { name: 'iframe-runtime', tags: ['$initial'] },
                  { name: 'page-story', test: /[/\\]src[/\\]stories[/\\]page\.tsx$/ },
                  { name: 'recorded-routes', test: /[/\\]src[/\\]kernel[/\\]fake-routes\.vite\.ts$/ },
                ],
              },
            },
          },
        },
      } satisfies UserConfig);
    }
    const storyPlugins = (plugins: typeof config.plugins): typeof config.plugins =>
      plugins?.flatMap((plugin) =>
        Array.isArray(plugin)
          ? storyPlugins(plugin)
          : plugin && typeof plugin === 'object' && 'name' in plugin && /cloudflare|tanstack/.test(String(plugin.name))
            ? []
            : [plugin],
      ) ?? [];
    config.plugins = storyPlugins(config.plugins) ?? [];
    // Run before React transforms; this allocates no Start/Cloudflare runtime or route watcher.
    config.plugins.unshift(brandAssets('web'), await browserRoutes(app, !development));
    if (!scopedReview && componentRefs.account) config.plugins.push(privacyContactPreview(componentRefs.account.url));
    config.server ??= {};
    config.server.allowedHosts = ['127.0.0.1', 'localhost'];
    if (development && config.server.watch !== null) {
      const previous = config.server.watch?.ignored;
      config.server.watch = {
        ...config.server.watch,
        ignored: [
          ...(Array.isArray(previous) ? previous : previous ? [previous] : []),
          // The translation catalogs and generated entry points remain watched.
          /[/\\]src[/\\]paraglide[/\\]messages(?:[/\\]|$)/,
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
    // Keep the grouped preview messages separate from the app's per-message build output.
    const previewMessages = resolve(app, '.temp/storybook-paraglide');
    config.plugins.push(
      {
        name: 'rezics-journeys',
        resolveId(id) {
          if (id === 'virtual:rezics-journeys') return '\0' + id;
        },
        load(id) {
          if (id !== '\0virtual:rezics-journeys') return;
          const directory = readJourneyDirectory(resolve(app, '../..'), (path) => this.addWatchFile(path));
          return 'export default ' + JSON.stringify(directory);
        },
      },
      ...appMessagePlugin(app, {
        ...webMessages,
        project: resolve(app, 'project.inlang'),
        ...(development
          ? { outdir: previewMessages, messageModuleSize: 128, emitTsDeclarations: false }
          : { outdir: resolve(app, webMessages.outdir) }),
      }),
      development ? catalogueParaglideImports(app, previewMessages) : messageImports(app, 'build'),
      tailwindcss(),
    );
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
              // Native form journeys render their real response document in the preview.
              'react-dom/server',
            ]
          : []),
      ]),
    ];
    return config;
  },
};

export default config;
