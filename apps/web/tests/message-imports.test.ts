import { expect, test } from 'bun:test';
import { resolve } from 'node:path';

test('catalogue Web resolves compact messages and the same locale runtime in both Vite environments', async () => {
  const { mkdir, mkdtemp, rm, writeFile } = await import('node:fs/promises');
  const { createServer } = await import('vite');
  const { catalogueParaglideImports, paraglideViteOptions, prepareCatalogueRuntime } =
    await import('../scripts/paraglide-vite.ts');
  const scratch = resolve(import.meta.dir, '../../../.temp');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(resolve(scratch, 'catalogue-messages-'));
  const output = resolve(root, paraglideViteOptions(true).outdir!);
  let server: Awaited<ReturnType<typeof createServer>> | undefined;
  try {
    await mkdir(resolve(root, 'src'), { recursive: true });
    await mkdir(output, { recursive: true });
    await writeFile(
      resolve(output, 'runtime.js'),
      "export let locale = 'en'; export function select(value) { locale = value; }",
    );
    await writeFile(
      resolve(output, 'messages.js'),
      "import { locale } from './runtime.js'; export const m = { label: () => locale };",
    );
    await writeFile(
      resolve(root, 'src/visit.js'),
      "import { m } from './paraglide/messages.js'; import { locale, select } from './paraglide/runtime'; select('ja'); export const labels = [m.label(), locale];",
    );
    await prepareCatalogueRuntime(root);
    server = await createServer({
      configFile: false,
      root,
      plugins: [catalogueParaglideImports(root)],
      server: { middlewareMode: true, watch: null, hmr: false },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    const client = await server.environments.client!.transformRequest('/src/visit.js');
    expect(client?.code).toContain('/.temp/catalogue-paraglide-runtime/messages.js');
    expect(client?.code).toContain('/.temp/catalogue-paraglide-runtime/runtime.js');
    expect((await server.ssrLoadModule('/src/visit.js')).labels).toEqual(['ja', 'ja']);
  } finally {
    await server?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('dev message imports follow public exports through aliases, templates and concurrent locale edits', () => {
  const result = Bun.spawnSync({
    cmd: [
      'node',
      '--input-type=module',
      '-e',
      `
        import assert from 'node:assert/strict';
        import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
        import { resolve } from 'node:path';
        import { createServer } from 'vite';
        import { messageImports } from './scripts/message-imports.ts';
        import { catalogueParaglideImports, liveParaglideRuntime } from './scripts/paraglide-vite.ts';

        const root = await mkdtemp(resolve('../../.temp/message-import-map-'));
        let server;
        const live = resolve(root, liveParaglideRuntime);
        const write = (path, source) => writeFile(path.startsWith('paraglide/')
          ? resolve(live, path.slice('paraglide/'.length)) : resolve(root, 'src', path), source);
        const leaf = (id, value) =>
          'export const ' + id + ' = (inputs = {}, options = {}) => ' + JSON.stringify(value) + ' + (options.locale || "en");';
        try {
          await mkdir(resolve(root, 'src'), { recursive: true });
          await mkdir(resolve(live, 'messages'), { recursive: true });
          await write('paraglide/messages.js', 'throw new Error("the full catalogue was loaded");');
          await write('paraglide/messages/_index.js', [
            "export * from './ordinary.js'",
            "export * from './knowledge_reference_documentid.js'",
            "export * from './knowledge_reference_documentid1.js'",
            "export * from './selection.js'",
          ].join('\\n'));
          await write('paraglide/messages/ordinary.js', leaf('ordinary_key', 'ordinary:'));
          await write('paraglide/messages/knowledge_reference_documentid.js',
            leaf('knowledge_reference_documentid', 'lower:'));
          await write('paraglide/messages/knowledge_reference_documentid1.js',
            leaf('knowledge_reference_documentid1', 'upper:') +
            '\\nexport { knowledge_reference_documentid1 as "knowledge_reference_documentId" }');
          await write('paraglide/messages/selection.js',
            leaf('selectionOne', 'one:') + '\\n' +
            leaf('selectionTwo', 'two:') + '\\n' +
            'export { selectionOne as "selection_one" }' + '\\n' +
            'export { selectionTwo as "selection_two" }');
          await write('visit.js', [
            "import { m } from './paraglide/messages.js';",
            'export const ordinary = (locale) => m.ordinary_key({}, { locale });',
            'export const lower = (locale) => m.knowledge_reference_documentid({}, { locale });',
            'export const upper = (locale) => m.knowledge_reference_documentId({}, { locale });',
            'export const selected = (name, locale) => m[' + String.fromCharCode(96) +
              'selection_' + String.fromCharCode(36) + '{name}' + String.fromCharCode(96) + ']({}, { locale });',
            "const density = { m: 'medium' }; export const medium = density.m;",
          ].join('\\n'));
          await write('namespace.js',
            "import { m } from './paraglide/messages.js'; export const carried = { m };");
          await write('unresolved.js',
            "import { m } from './paraglide/messages.js'; export const missing = m.not_generated;");

          const imports = messageImports(root, 'serve', liveParaglideRuntime);
          server = await createServer({
            configFile: false, root, plugins: [catalogueParaglideImports(root, liveParaglideRuntime), imports],
            server: { middlewareMode: true, watch: null, hmr: false },
            optimizeDeps: { noDiscovery: true, include: [] },
          });
          const transformed = await server.environments.ssr.transformRequest('/src/visit.js');
          assert.ok(transformed.code.includes('knowledge_reference_documentid1.js'));
          assert.ok(transformed.code.includes('knowledge_reference_documentId'));
          assert.equal((transformed.code.match(/selection\\.js/g) ?? []).length, 1,
            'matching exports share one import from their generated leaf');
          assert.ok(!transformed.code.includes('paraglide/messages.js'), 'ordinary calls avoid the full catalogue');
          const visit = await server.ssrLoadModule('/src/visit.js');
          assert.equal(visit.ordinary('de'), 'ordinary:de');
          assert.equal(visit.lower('fr'), 'lower:fr');
          assert.equal(visit.upper('ja'), 'upper:ja');
          assert.equal(visit.selected('one', 'de'), 'one:de');
          assert.equal(visit.selected('two', 'fr'), 'two:fr');
          assert.equal(visit.medium, 'medium', 'a property named m does not shadow the imported namespace');
          const namespace = await server.environments.ssr.transformRequest('/src/namespace.js');
          assert.ok(namespace.code.includes('paraglide/messages.js'), 'passing the namespace keeps the full barrel');
          const unresolved = await server.environments.ssr.transformRequest('/src/unresolved.js');
          assert.ok(unresolved.code.includes('paraglide/messages.js'), 'unresolved public IDs keep the full barrel');

          // Inserting a key can move an existing export across generated groups. The client can
          // receive both source changes before the Worker receives either one.
          const { client, ssr } = server.environments;
          await client.transformRequest('/src/visit.js');
          await write('paraglide/messages/ordinary.js', leaf('new_key', 'new:'));
          await write('paraglide/messages/knowledge_reference_documentid.js',
            leaf('ordinary_key', 'moved:') + '\\n' + leaf('knowledge_reference_documentid', 'lower:'));
          const reloads = [];
          const send = client.hot.send.bind(client.hot);
          client.hot.send = (payload) => {
            if (payload.type === 'full-reload') reloads.push(payload.path);
            send(payload);
          };
          const change = (environment, timestamp, language) => imports.hotUpdate.call({ environment }, {
            server, modules: [], timestamp, file: resolve(root, 'messages', language + '.json').replaceAll('\\\\', '/'),
          });
          assert.deepEqual(change(client, 1, 'de'), [], 'avoid a separate refresh for each importing component');
          change(client, 2, 'fr');
          change(ssr, 1, 'de');
          change(ssr, 2, 'fr');
          assert.deepEqual(reloads, ['*'], 'one browser reload for a remapped catalogue');
          const after = await server.ssrLoadModule('/src/visit.js');
          assert.equal(after.ordinary('de'), 'moved:de', 'Worker reimports a moved key after overlapping edits');
        } finally {
          await server?.close();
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
