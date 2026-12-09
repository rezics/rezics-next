import { expect, test } from 'bun:test';
import { resolve } from 'node:path';

const routeSplitOptions = {
  routesDirectory: 'src/routes',
  generatedRouteTree: 'src/routeTree.gen.ts',
  target: 'react',
  codeSplittingOptions: {
    defaultBehavior: [['loader'], ['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  },
};

test('installed serve composition bounds client dependency optimization without crawling the server entry', () => {
  // Resolve under Node, like the installed Vite CLI. The unmerged app configuration cannot reveal entries added
  // by TanStack and Cloudflare's environment hooks. No network listener or native service is started here.
  const result = Bun.spawnSync({
    cmd: [
      'node',
      '--input-type=module',
      '-e',
      `
        import assert from 'node:assert/strict';
        import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
        import { createRequire } from 'node:module';
        import { resolve } from 'node:path';
        import { pathToFileURL } from 'node:url';
        import { createServer, resolveConfig } from 'vite';
        import { tanStackRouterCodeSplitter, tanstackRouterGenerator } from '@tanstack/router-plugin/vite';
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
        for (const dependency of ['@puckeditor/core > flat', '@puckeditor/core > object-hash']) {
          assert.ok(config.environments.client.optimizeDeps.include.includes(dependency), 'client prebundles ' + dependency);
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
        assert.ok(worker.include.includes('@puckeditor/core > flat'));
        assert.ok(worker.include.includes('@puckeditor/core > object-hash'));

        const tempRoot = resolve('../../.temp');
        await mkdir(tempRoot, { recursive: true });
        const cacheRoot = await mkdtemp(resolve(tempRoot, 'client-module-boundary-'));
        const selectorPlugin = config.plugins.find((plugin) => plugin.name === 'web-selector-esm');
        assert.ok(selectorPlugin, 'the installed config includes its shared selector adapter');
        let clientServer;
        try {
          const mediaQueryImport = '@base-ui/react/unstable-use-media-query';
          const clientIncludes = [mediaQueryImport, '@puckeditor/core > flat', '@puckeditor/core > object-hash', 'react'];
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
          const mediaQuery = optimizer.metadata.optimized[mediaQueryImport];
          assert.ok(flat, 'installed Puck flat dependency is optimized in the client environment');
          assert.ok(objectHash, 'installed Puck object-hash dependency is optimized in the client environment');
          assert.ok(mediaQuery, 'installed Base UI media query is optimized in the client environment');
          const { default: flatten } = await import(pathToFileURL(flat.file).href);
          const { default: hash } = await import(pathToFileURL(objectHash.file).href);
          assert.deepEqual(flatten({ nested: { value: 1 } }), { 'nested.value': 1 });
          assert.deepEqual(flatten.unflatten({ 'nested.value': 1 }), { nested: { value: 1 } });
          assert.match(hash({ value: 1 }), /^[a-f0-9]{40}$/);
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
          await clientServer?.close();
          await rm(cacheRoot, { recursive: true, force: true });
        }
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
          for (const [file, view] of [
            ['index', '/routes/-home'],
            ['drafts', '/threads/index.ts'],
            ['editions/new', '/content-editions/edition-create-route'],
            ['editions/index', '/content-editions/creator-editions-route'],
            ['editions/$id', '/content-editions/edition-route'],
            ['studio', '/routes/-studio-state.tsx'],
            ['contexts/$id', '/features/catalogue/editorial-context-route.tsx'],
            ['contexts/new', '/features/catalogue/editorial-context-route.tsx'],
            ['moderation/workbench', '/moderation/workbench-queue/route-page.tsx'],
            ['zones/$id', '/zones/zone-shell.tsx'],
            ['settings', '/settings/settings-page.tsx'],
            ['knowledge/new', '/knowledge/private-page.tsx'],
          ]) {
            const path = '/src/routes/' + file + '.tsx';
            const reference = await routes.environments.ssr.transformRequest(path);
            assert.ok(reference.code.includes('lazyRouteComponent'), file + ': visited component is lazy');
            assert.ok(!reference.code.includes(view), file + ': discovery does not load the view');
            const visited = await routes.environments.ssr.transformRequest(path + '?tsr-split=component');
            assert.ok(visited.code.includes(view), file + ': visiting loads the unchanged view');
          }
          const searchReference = await routes.environments.ssr.transformRequest('/src/routes/search.tsx');
          assert.ok(searchReference.code.includes('/search/search-overlay-address.ts'), 'Search hands off to the overlay');
          assert.ok(!searchReference.code.includes('lazyRouteComponent'), 'the Search redirect has no view');
          const studioLoader = await routes.environments.ssr.transformRequest('/src/routes/studio.tsx?tsr-split=loader');
          assert.ok(studioLoader.code.includes('/studio/hosted-actions.ts'), 'Studio retains the owned Book loader');
          assert.ok(!studioLoader.code.includes('/studio/index.ts'), 'Studio loader stays independent of the editor');
          const settingsReference = await routes.environments.ssr.transformRequest('/src/routes/settings.tsx');
          assert.match(settingsReference.code, /staleReloadMode:\\s*["']blocking["']/);
          assert.ok(
            settingsReference.dynamicDeps.includes('/src/settings/actions.ts'),
            'Settings loads its native read after entering the private route',
          );
          assert.ok(!settingsReference.deps.includes('/src/settings/actions.ts'));
          const subjectReference = await routes.environments.ssr.transformRequest(
            '/src/routes/subjects/$id_.$slug.tsx',
          );
          assert.ok(subjectReference.code.includes('lazyRouteComponent'), 'Subject view is lazy');
          assert.ok(!subjectReference.code.includes('/features/pages/subject.tsx'), 'Subject view stays out of the route reference');
          assert.ok(
            !subjectReference.code.includes('/routes/subjects/-overview.tsx') &&
              !subjectReference.code.includes('/features/catalogue/page-render-binding.tsx'),
            'route loaders do not import the Subject React binding',
          );
          const subjectHead = await routes.environments.ssr.transformRequest('/src/features/pages/subject-head.ts');
          assert.ok(subjectHead.code.includes('/subject-summary-reading/model.ts'), 'metadata retains localized summary selection');
          assert.ok(!subjectHead.code.includes('/overview.tsx'), 'metadata does not load the Subject reading components');
          const rules = await routes.environments.ssr.transformRequest('/src/community/realm-rules-authoring/panel.tsx');
          assert.ok(rules.code.includes('/paraglide/messages/realm_rules_authoring_open.js'));
          assert.ok(!rules.code.includes('/paraglide/messages.js'), 'rules labels do not load the full catalogue');
          const publicViews = await routes.environments.ssr.transformRequest('/src/settings/public-views.tsx');
          assert.ok(publicViews.code.includes('/paraglide/messages/settings_public_posts.js'));
          assert.ok(!publicViews.code.includes('/paraglide/messages.js'), 'public views do not load the full catalogue');
        } finally { await routes.close(); }
        const root = await mkdtemp(resolve('../../.temp/generated-message-map-'));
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
        const server = await createServer({
          configFile: false, root, plugins: [messageImports(root), generatedMessageSourceMaps(root)],
          server: { middlewareMode: true, watch: null, hmr: false },
          optimizeDeps: { noDiscovery: true, include: [] },
        });
        try {
          const generated = await server.environments.ssr.transformRequest('/src/paraglide/messages/en.js');
          assert.equal(generated.map.mappings, '', 'SSR must not recreate generated catalogue maps');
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
          await server.close();
          await rm(root, { recursive: true, force: true });
        }
      `,
    ],
    cwd: resolve(import.meta.dir, '..'),
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 55_000,
  });
  expect(result.exitCode, result.stdout.toString() + result.stderr.toString()).toBe(0);
}, 60_000);

test('Collection member route retains its blocking loader and splits only its view', () => {
  const result = Bun.spawnSync({
    cmd: [
      'node',
      '--input-type=module',
      '-e',
      `
        import assert from 'node:assert/strict';
        import { createServer } from 'vite';
        import { tanStackRouterCodeSplitter, tanstackRouterGenerator } from '@tanstack/router-plugin/vite';
        const options = ${JSON.stringify(routeSplitOptions)};
        const routes = await createServer({
          configFile: false,
          logLevel: 'silent',
          plugins: [tanstackRouterGenerator(options), tanStackRouterCodeSplitter(options)],
          server: { middlewareMode: true, watch: null, hmr: false },
          optimizeDeps: { noDiscovery: true, include: [] },
        });
        const path = '/src/routes/collections/$id_.members.$memberId.tsx';
        try {
          const reference = await routes.environments.ssr.transformRequest(path);
          assert.ok(!reference.code.includes('?tsr-split=loader'), 'the object loader must stay in the route');
          assert.match(reference.code, /staleReloadMode:\\s*["']blocking["']/);
          assert.ok(reference.code.includes('readSharedCollectionMember'));
          assert.ok(reference.code.includes('readSharedCollectionContext'));
          assert.ok(reference.code.includes('lazyRouteComponent'));
          assert.ok(!reference.code.includes('/collection-public-reading/guide-start.tsx'));
          const view = await routes.environments.ssr.transformRequest(path + '?tsr-split=component');
          assert.ok(view.code.includes('/collection-public-reading/guide-start.tsx'));
        } finally { await routes.close(); }
      `,
    ],
    cwd: resolve(import.meta.dir, '..'),
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 25_000,
  });
  expect(result.exitCode, result.stdout.toString() + result.stderr.toString()).toBe(0);
}, 30_000);

test('the served Studio component defers the signed-in workspace import', () => {
  const result = Bun.spawnSync({
    cmd: [
      'node',
      '--input-type=module',
      '-e',
      `
        import assert from 'node:assert/strict';
        import { createServer } from 'vite';
        import { tanStackRouterCodeSplitter, tanstackRouterGenerator } from '@tanstack/router-plugin/vite';
        const routeSplitOptions = ${JSON.stringify(routeSplitOptions)};
        const routes = await createServer({
          configFile: false, logLevel: 'silent',
          plugins: [
            tanstackRouterGenerator(routeSplitOptions),
            tanStackRouterCodeSplitter(routeSplitOptions),
          ],
          server: { middlewareMode: true, watch: null, hmr: false },
          optimizeDeps: { noDiscovery: true, include: [] },
        });
        try {
          const studioComponent = await routes.environments.client.transformRequest('/src/routes/studio.tsx?tsr-split=component');
          assert.match(studioComponent.code, /import\\([^)]*-studio-visit\\.tsx/, 'Studio loads its workspace dynamically');
          assert.ok(studioComponent.code.includes('/session/query.ts'), 'Studio retains the shared browser session');
          assert.ok(!studioComponent.code.includes('/studio/index.ts'), 'Studio hydration stays independent of the editor');
          const studioVisit = await routes.environments.client.transformRequest('/src/routes/-studio-visit.tsx');
          assert.ok(studioVisit.code.includes('/studio/index.ts'), 'The signed-in workspace retains the Studio editor');
        } finally {
          await routes.close();
        }
      `,
    ],
    cwd: resolve(import.meta.dir, '..'),
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 25_000,
  });
  expect(result.exitCode, result.stdout.toString() + result.stderr.toString()).toBe(0);
}, 30_000);
