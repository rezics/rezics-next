import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { browserRouteGroups } from '../scripts/browser-chunks.ts';

function runNodeProbe(timeout: number, script: string) {
  const result = Bun.spawnSync({
    cmd: ['node', '--input-type=module', '-e', script],
    cwd: resolve(import.meta.dir, '..'),
    stdout: 'pipe',
    stderr: 'pipe',
    timeout,
  });
  expect(result.exitCode, result.stdout.toString() + result.stderr.toString()).toBe(0);
}

test('source archives compile Web and UI styles without crawling dependency and generated trees', () => {
  // An archive has the project's ignore files but no Git metadata. Give each source a distinct CSS utility.
  runNodeProbe(
    20_000,
    `
    import assert from 'node:assert/strict';
    import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
    import { resolve } from 'node:path';
    import { createServer } from 'vite';
    import tailwindcss from '@tailwindcss/vite';
    const temp = resolve('.temp');
    await mkdir(temp, { recursive: true });
    const snapshot = await mkdtemp(resolve(temp, 'web-styles-'));
    const root = resolve(snapshot, 'apps/web');
    let server;
    try {
      const files = [
        'src/card.tsx',
        '../../packages/ui/src/action.tsx',
        'src/paraglide/generated.ts',
        '.temp/live/text.ts',
        'node_modules/example/index.ts',
      ];
      for (const [i, path] of files.entries()) {
        const file = resolve(root, path);
        await mkdir(resolve(file, '..'), { recursive: true });
        await writeFile(file, 'export const style = "z-[' + (74101 + i) + ']";');
      }
      await copyFile('src/styles.css', resolve(root, 'src/styles.css'));
      await copyFile('.gitignore', resolve(root, '.gitignore'));
      await copyFile('../../.gitignore', resolve(snapshot, '.gitignore'));
      server = await createServer({
        root,
        configFile: false,
        plugins: [tailwindcss()],
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true },
      });
      const css = (await server.transformRequest('/src/styles.css?direct')).code;
      const included = files.map((_, i) => css.includes(String(74101 + i)));
      assert.deepEqual(included, [true, true, false, false, false]);
    } finally {
      await server?.close();
      await rm(snapshot, { recursive: true, force: true });
    }
  `,
  );
});

test('installed serve composition bounds client dependency optimization without crawling the server entry', () => {
  // Resolve under Node, like the installed Vite CLI. The unmerged app configuration cannot reveal entries added
  // by TanStack and Cloudflare's environment hooks. No network listener or native service is started here.
  runNodeProbe(
    55_000,
    `
        import assert from 'node:assert/strict';
        import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
        import { createRequire } from 'node:module';
        import { resolve } from 'node:path';
        import { pathToFileURL } from 'node:url';
        import { createServer, resolveConfig } from 'vite';
        import { messageImports } from './scripts/message-imports.ts';
        import { generatedMessageSourceMaps } from './scripts/generated-message-source-maps.ts';
        delete process.env.REZICS_TEST_RUNTIME;
        delete process.env.REZICS_WALK_STACK_SLOT;
        const config = await resolveConfig({ logLevel: 'silent' }, 'serve', 'development');
        assert.ok(
          config.plugins.some((plugin) => plugin.name === 'tanstack-router:code-splitter:compile-reference-file'),
          'the installed Web Start serve config enables route code splitting',
        );
        for (const [name, options] of [
          ['root', config.optimizeDeps],
          ['client', config.environments.client.optimizeDeps],
        ]) {
          assert.deepEqual(options.entries, [], name + ': no startup source crawl');
          assert.equal(options.holdUntilCrawlEnd, false, name + ': on-demand discovery');
          assert.equal(options.noDiscovery, true, name + ': dependency discovery stays bounded');
          assert.ok(options.include.includes('@base-ui/react/*'), name + ': shell primitives are prebundled');
          assert.ok(options.include.includes('lucide-react'), name + ': navigation icons are prebundled');
        }
        const clientShim = config.environments.client.resolve.alias.find(
          (alias) => alias.find instanceof RegExp && alias.find.test('use-sync-external-store/shim'),
        );
        assert.equal(clientShim?.replacement, 'react', 'Base UI shim resolves through React’s hook export');
        assert.equal(
          clientShim?.find instanceof RegExp && clientShim.find.test('use-sync-external-store/shim/index.js'),
          true,
          'the explicit package file path is covered by the same alias',
        );
        const worker = config.environments.ssr.optimizeDeps;
        assert.deepEqual(worker.entries, []);
        assert.equal(worker.noDiscovery, true);
        assert.ok(worker.include.includes('react-dom/server.edge'));
        assert.ok(worker.include.includes('typebox/type'));
        assert.ok(worker.include.includes('lucide-react'));
        assert.ok(worker.include.includes('@base-ui/react/*'));
        const nestedIncludes = [
          '@puckeditor/core > flat',
          '@puckeditor/core > object-hash',
          '@puckeditor/core > xss',
          '@rezics/distribution > semver',
        ];
        for (const dependency of nestedIncludes) {
          assert.ok(config.environments.client.optimizeDeps.include.includes(dependency), 'client prebundles ' + dependency);
          assert.ok(worker.include.includes(dependency), 'Worker prebundles ' + dependency);
        }

        const tempRoot = resolve('../../.temp');
        await mkdir(tempRoot, { recursive: true });
        async function cleanFixture(server, directory) {
          try {
            await server?.close();
          } finally {
            await rm(directory, { recursive: true, force: true });
          }
        }
        const selectorPlugin = config.plugins.find((plugin) => plugin.name === 'web-selector-esm');
        assert.ok(selectorPlugin, 'the installed config includes its shared selector adapter');
        const cacheRoot = await mkdtemp(resolve(tempRoot, 'client-module-boundary-'));
        let clientServer;
        try {
          const mediaQueryImport = '@base-ui/react/unstable-use-media-query';
          const clientIncludes = [mediaQueryImport, ...nestedIncludes, 'react'];
          clientServer = await createServer({
            configFile: false,
            root: process.cwd(),
            cacheDir: resolve(cacheRoot, 'vite'),
            plugins: [selectorPlugin],
            resolve: config.environments.client.resolve,
            optimizeDeps: {
              ...config.environments.client.optimizeDeps,
              entries: [],
              include: clientIncludes,
              force: true,
            },
            server: { ...config.server, middlewareMode: true, watch: null, hmr: false },
            appType: 'custom',
            logLevel: 'silent',
          });
          const clientEnvironment = clientServer.environments.client;
          const optimizer = clientEnvironment.depsOptimizer;
          assert.ok(optimizer, 'the installed client environment owns a dependency optimizer');
          await optimizer.init();
          assert.deepEqual(optimizer.options.entries, [], 'the installed optimizer keeps startup entries empty');
          assert.equal(optimizer.options.noDiscovery, true, 'the installed optimizer keeps discovery bounded');
          const pending = Object.values(optimizer.metadata.discovered).flatMap((dependency) =>
            dependency.processing ? [dependency.processing] : [],
          );
          await Promise.all(pending);
          const flat = optimizer.metadata.optimized['@puckeditor/core > flat'];
          const objectHash = optimizer.metadata.optimized['@puckeditor/core > object-hash'];
          const xss = optimizer.metadata.optimized['@puckeditor/core > xss'];
          const semver = optimizer.metadata.optimized['@rezics/distribution > semver'];
          const mediaQuery = optimizer.metadata.optimized[mediaQueryImport];
          assert.ok(flat, 'installed Puck flat dependency is optimized in the client environment');
          assert.ok(objectHash, 'installed Puck object-hash dependency is optimized in the client environment');
          assert.ok(xss, 'Puck must not send the raw CommonJS sanitizer to an ESM consumer');
          assert.ok(semver, 'the distribution solver needs the optimized CommonJS version parser');
          assert.ok(mediaQuery, 'installed Base UI media query is optimized in the client environment');
          const { default: flatten } = await import(pathToFileURL(flat.file).href);
          const { default: hash } = await import(pathToFileURL(objectHash.file).href);
          assert.deepEqual(flatten({ nested: { value: 1 } }), { 'nested.value': 1 });
          assert.deepEqual(flatten.unflatten({ 'nested.value': 1 }), { nested: { value: 1 } });
          assert.match(hash({ value: 1 }), /^[a-f0-9]{40}$/);
          // Vite rewrites named imports through the default export when CommonJS interop is required.
          async function namedExports(dependency) {
            const module = await import(pathToFileURL(dependency.file).href);
            return dependency.needsInterop ? module.default : module;
          }
          const { FilterXSS } = await namedExports(xss);
          assert.equal(new FilterXSS().process('<strong>Title</strong>'), '<strong>Title</strong>');
          const { Range } = await namedExports(semver);
          assert.ok(new Range('^1.0.0').test('1.2.3'));
          const { useMediaQuery } = await import(pathToFileURL(mediaQuery.file).href);
          assert.equal(typeof useMediaQuery, 'function');

          const baseUi = createRequire(resolve('package.json')).resolve(mediaQueryImport);
          const react = await clientEnvironment.pluginContainer.resolveId('react', baseUi);
          assert.ok(react, 'React is resolved from the Base UI consumer');
          for (const specifier of ['use-sync-external-store/shim', 'use-sync-external-store/shim/index.js']) {
            const shim = await clientEnvironment.pluginContainer.resolveId(specifier, baseUi);
            assert.equal(shim?.id, react.id, specifier + ': actual client import resolves to React');
          }
          const baseUiRequire = createRequire(baseUi);
          for (const shim of ['index.js', 'with-selector.js']) {
            const shimPath = baseUiRequire.resolve('use-sync-external-store/shim/' + shim);
            const transformed = await clientEnvironment.transformRequest('/@fs' + shimPath.replace(/\\\\/g, '/'));
            assert.ok(transformed, 'installed client transforms the selector shim ' + shim);
            assert.ok(!transformed.code.includes('module.exports'), shim + ': raw CommonJS is replaced');
            if (shim === 'index.js') {
              assert.ok(transformed.code.includes('useSyncExternalStore'), 'the base shim re-exports the React hook');
              continue;
            }
            const adapter = await clientEnvironment.pluginContainer.resolveId(
              'use-sync-external-store/shim/with-selector',
              baseUi,
            );
            assert.ok(adapter?.id.endsWith('/src/kernel/use-sync-external-store-with-selector.ts'));
            assert.ok(transformed.code.includes('use-sync-external-store-with-selector.ts'));
            const module = await clientEnvironment.transformRequest('/@fs' + adapter.id.replace(/\\\\/g, '/'));
            assert.ok(module?.code.includes('useSyncExternalStoreWithSelector'), 'the ESM adapter exports the selector');
          }
          const composition = await clientEnvironment.transformRequest('/src/features/zones/editor/composition.tsx');
          assert.ok(composition?.code.includes('Puck'), 'the installed Puck client entry transforms');
        } finally {
          await cleanFixture(clientServer, cacheRoot);
        }
        const root = await mkdtemp(resolve(tempRoot, 'generated-message-map-'));
        let server;
        try {
          await mkdir(resolve(root, 'src/paraglide/messages'), { recursive: true });
          const source = 'export const greeting = () => "Hello";';
          await writeFile(resolve(root, 'src/paraglide/messages/en.js'), source);
          await writeFile(resolve(root, 'src/authored.js'), source);
          for (const [name, value] of [['hello', 'Hello'], ['label_one', 'One'], ['label_two', 'Two']]) {
            await writeFile(resolve(root, 'src/paraglide/messages', name + '.js'),
              'export const ' + name + ' = (inputs = {}, options = {}) => ' + JSON.stringify(value) + ' + (options.locale || "en");');
          }
          await writeFile(resolve(root, 'src/paraglide/messages/unused.js'),
            'export const unused = (() => { throw new Error("unvisited message loaded"); })();');
          await writeFile(resolve(root, 'src/paraglide/messages/_index.js'),
            ['hello', 'label_one', 'label_two', 'unused'].map((name) => 'export * from "./' + name + '.js";').join('\\n'));
          await writeFile(resolve(root, 'src/paraglide/messages.js'), 'throw new Error("full catalogue loaded");');
          await writeFile(resolve(root, 'src/visit.js'),
            'import { m } from "./paraglide/messages.js"; export const hello = () => m.hello({}, {locale: "de"});' +
            'const density = { s: "small", m: "medium" }; export const medium = density.m;' +
            'export const label = (value) => m[\`label_\${value}\`]();');
          await writeFile(resolve(root, 'src/namespace.js'),
            'import { m } from "./paraglide/messages.js"; export const messages = { m };');
          server = await createServer({
            configFile: false, root, plugins: [messageImports(root), generatedMessageSourceMaps(root)],
            server: { middlewareMode: true, watch: null, hmr: false },
            optimizeDeps: { noDiscovery: true, include: [] },
          });
          const generated = await server.environments.ssr.transformRequest('/src/paraglide/messages/en.js');
          assert.equal(generated.map.mappings, '', 'SSR must not recreate generated catalogue maps');
          const clientLabel = await server.environments.client.transformRequest('/src/paraglide/messages/en.js');
          assert.equal(clientLabel.map.mappings, '', 'Vite must not send an inline duplicate of each live group');
          assert.ok(generated.code.includes('__vite_ssr_exportName__'), 'real SSR transform still runs');
          const visit = await server.ssrLoadModule('/src/visit.js');
          assert.equal(visit.hello(), 'Hellode', 'explicit locale and inputs survive direct imports');
          assert.equal(visit.medium, 'medium', 'unrelated property names do not load the full catalogue');
          assert.equal(visit.label('one'), 'Oneen');
          assert.equal(visit.label('two'), 'Twoen', 'computed template retains all matching messages');
          const namespace = await server.environments.ssr.transformRequest('/src/namespace.js');
          assert.ok(namespace.code.includes('paraglide/messages.js'), 'unrestricted namespace stays intact');
          const authored = await server.environments.ssr.transformRequest('/src/authored.js');
          assert.ok(authored.map.mappings.length > 0, 'authored source keeps its debugging map');
        } finally {
          await cleanFixture(server, root);
        }
      `,
  );
}, 60_000);

const routeSplitOptions = {
  routesDirectory: 'src/routes',
  generatedRouteTree: 'src/routeTree.gen.ts',
  target: 'react',
  codeSplittingOptions: { defaultBehavior: browserRouteGroups },
};

const lazyViews: [file: string, view: string, blockingReads?: string[]][] = [
  ['index', '/routes/-home'],
  ['books', '/books/catalogue/route.tsx', ['loadBookCatalogue']],
  ['drafts', '/threads/index.ts'],
  ['editions/new', '/content-editions/edition-create-route'],
  ['editions/index', '/content-editions/creator-editions-route'],
  ['editions/$id', '/content-editions/edition-route'],
  ['studio', '/studio/visit-state.tsx'],
  ['contexts/$id', '/features/catalogue/editorial-context-route.tsx'],
  ['contexts/new', '/features/catalogue/editorial-context-route.tsx'],
  ['moderation/workbench', '/moderation/workbench-queue/route-page.tsx'],
  ['zones/$id', '/zones/zone-shell.tsx'],
  ['settings', '/routes/-settings-workspace.tsx', ['readSettingsPage']],
  ['knowledge/new', '/knowledge/private-page.tsx'],
  ['offers/$id', '/checkout/offer-page.tsx', ['readOffer']],
  [
    'collections/$id_.members.$memberId',
    '/collection-public-reading/guide-start.tsx',
    ['readSharedCollectionMember', 'readSharedCollectionContext'],
  ],
];

test('Books, Settings, Collection and Offer keep blocking reads while views and the Studio workspace load lazily', () => {
  runNodeProbe(
    25_000,
    `
        import assert from 'node:assert/strict';
        import { createServer } from 'vite';
        import { tanStackRouterCodeSplitter, tanstackRouterGenerator } from '@tanstack/router-plugin/vite';
        import { messageImports } from './scripts/message-imports.ts';
        delete process.env.REZICS_TEST_RUNTIME;
        delete process.env.REZICS_WALK_STACK_SLOT;
        const routeSplitOptions = ${JSON.stringify(routeSplitOptions)};
        const routes = await createServer({
          configFile: false, logLevel: 'silent',
          plugins: [
            messageImports(process.cwd()),
            tanstackRouterGenerator(routeSplitOptions),
            tanStackRouterCodeSplitter(routeSplitOptions),
          ],
          server: { middlewareMode: true, watch: null, hmr: false },
          optimizeDeps: { noDiscovery: true, include: [] },
        });
        try {
          const ssr = (path) => routes.environments.ssr.transformRequest(path);
          for (const [file, view, blockingReads] of ${JSON.stringify(lazyViews)}) {
            const path = '/src/routes/' + file + '.tsx';
            const reference = await ssr(path);
            assert.ok(reference.code.includes('lazyRouteComponent'), file + ': visited component is lazy');
            assert.ok(!reference.code.includes(view), file + ': discovery does not load the view');
            if (blockingReads) {
              assert.ok(!reference.code.includes('?tsr-split=loader'), file + ': the object loader stays in the route');
              assert.match(reference.code, /staleReloadMode:\\s*["']blocking["']/, file + ': blocking reload');
              for (const read of blockingReads) assert.ok(reference.code.includes(read), file + ': retains ' + read);
            }
            if (file === 'books') {
              assert.ok(reference.dynamicDeps.includes('/src/books/catalogue/server.ts'));
              assert.ok(!reference.code.includes('loadSiteZone'), 'Books resolves its host inside the catalogue read');
            }
            if (file === 'settings') {
              assert.ok(
                reference.dynamicDeps.includes('/src/settings/actions.ts'),
                'Settings loads its native read after entering the private route',
              );
              assert.ok(!reference.deps.includes('/src/settings/actions.ts'));
              assert.ok(!reference.deps.includes('/src/settings/settings-page.tsx'));
              const workspace = await ssr('/src/routes/-settings-workspace.tsx');
              assert.ok(workspace.deps.includes('/src/settings/settings-page.tsx'), 'the workspace owns the Settings view');
            }
            const visited = await ssr(path + '?tsr-split=component');
            assert.ok(visited.code.includes(view), file + ': visiting loads the unchanged view');
          }

          const searchReference = await ssr('/src/routes/search.tsx');
          assert.ok(searchReference.code.includes('lazyRouteComponent'), 'Search splits its result page');
          assert.ok(!searchReference.code.includes('/search/search-visit.tsx'), 'Search remains off unrelated entries');
          const searchVisit = await ssr('/src/routes/search.tsx?tsr-split=component');
          assert.ok(searchVisit.code.includes('/search/search-visit.tsx'), 'Search visits mount the result reader');

          const studioLoader = await ssr('/src/routes/studio.tsx?tsr-split=loader');
          assert.ok(studioLoader.code.includes('/studio/owner-read.ts'), 'Studio retains the owned Book loader');
          const studioOwner = await ssr('/src/studio/owner-read.ts');
          assert.ok(studioOwner.code.includes('/studio/hosted-actions.ts'), 'The loader reaches the owned Book action');
          assert.ok(!studioOwner.code.includes('/studio/index.ts'), 'Owner reads stay independent of the editor');
          assert.ok(!studioLoader.code.includes('/studio/index.ts'), 'Studio loader stays independent of the editor');
          const studioComponent = await routes.environments.client.transformRequest('/src/routes/studio.tsx?tsr-split=component');
          assert.match(studioComponent.code, /import\\([^)]*[/]studio[/]visit\\.tsx/, 'Studio loads its workspace dynamically');
          assert.ok(studioComponent.code.includes('/session/query.ts'), 'Studio retains the shared browser session');
          assert.ok(!studioComponent.code.includes('/studio/index.ts'), 'Studio hydration stays independent of the editor');
          const studioVisit = await routes.environments.client.transformRequest('/src/studio/visit.tsx');
          assert.ok(studioVisit.code.includes('/studio/index.ts'), 'The signed-in workspace retains the Studio editor');

          const subjectReference = await ssr('/src/routes/subjects/$id_.$slug.tsx');
          assert.ok(subjectReference.code.includes('lazyRouteComponent'), 'Subject view is lazy');
          assert.ok(!subjectReference.code.includes('/features/pages/subject.tsx'), 'Subject view stays out of the route reference');
          assert.ok(
            !subjectReference.code.includes('/routes/subjects/-overview.tsx') &&
              !subjectReference.code.includes('/features/catalogue/page-render-binding.tsx'),
            'route loaders do not import the Subject React binding',
          );
          const sitemap = await ssr('/src/sitemap/subject-canonical.ts');
          assert.ok(!sitemap.code.includes('/features/pages/subject.tsx'), 'the sitemap must not initialize all Subject views');
          const subjectHead = await ssr('/src/features/pages/subject-head.ts');
          assert.ok(subjectHead.code.includes('/subject-summary-reading/model.ts'), 'metadata retains localized summary selection');
          assert.ok(!subjectHead.code.includes('/overview.tsx'), 'metadata does not load the Subject reading components');

          const rules = await ssr('/src/community/realm-rules-authoring/panel.tsx');
          assert.ok(rules.code.includes('/paraglide/messages/realm_rules_authoring_open.js'));
          assert.ok(!rules.code.includes('/paraglide/messages.js'), 'rules labels do not load the full catalogue');
          const publicViews = await ssr('/src/settings/public-views.tsx');
          assert.ok(publicViews.code.includes('/paraglide/messages/settings_public_posts.js'));
          assert.ok(!publicViews.code.includes('/paraglide/messages.js'), 'public views do not load the full catalogue');
        } finally {
          await routes.close();
        }
      `,
  );
}, 30_000);
