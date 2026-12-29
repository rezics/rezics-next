import { expect, test } from 'bun:test';
import { extensionHost, startCommand } from './host-fixture';
import { createHash } from 'node:crypto';
import { copyFile, link, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ExtensionDependency } from '../../../examples/launcher/agent-sdk/sdk';
import { initExtension, testExtension } from './extension-author';

function generatedSdk(directory: string): Promise<typeof import('../../../examples/launcher/agent-sdk/sdk')> {
  return import(pathToFileURL(join(directory, 'sdk.ts')).href);
}

async function workspace(run: (root: string) => Promise<void>) {
  const parent = resolve(import.meta.dir, '../.temp');
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, 'author-sdk-'));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function terminal(root: string, profile: string) {
  return async (name: string, input?: string | object, exit = 0) => {
    const args = typeof input === 'object' ? ['-'] : input ? [input] : [];
    const { code, stdout, stderr } = await startCommand([...extensionHost, '--data-dir', profile, name, ...args], {
      cwd: root,
      stdin: typeof input === 'object' ? Buffer.from(JSON.stringify(input)) : 'ignore',
      env: { ...process.env, REZICS_CATALOG_URL: 'https://offline.invalid' },
      timeout: 15_000,
      windowsHide: true,
    }).done;
    expect(code, stderr + stdout).toBe(exit);
    if (!stdout && exit !== 0) return stderr;
    return JSON.parse(stdout);
  };
}

test('a fresh author debugs a command and shares only the tested package with a second offline profile', async () => {
  await workspace(async (root) => {
    const author = terminal(root, 'author');
    const player = terminal(root, 'player');
    const init = { directory: 'hello', id: 'nova.greeter' };
    const { manifest, fixture } = await author('extension-init', init);
    const { command } = await generatedSdk(join(root, 'hello'));
    expect(await author('extension-init', init, 1)).toMatch(/exist/i);
    expect(await author('extension-test', fixture)).toMatchObject({ passed: true });
    expect(await author('list-extensions')).toMatchObject({ extensions: [] });

    // Change only the guest implementation. A stale expectation blocks release and points at the failing assertion.
    const doc = JSON.parse(await readFile(manifest, 'utf8'));
    doc.contributes.commands[0].script = command(({ argument, settings }) =>
      settings.greeting ? 'Hello ' + argument : argument,
    );
    await writeFile(manifest, JSON.stringify(doc));
    await writeFile(join(root, 'hello/private-save.txt'), 'private fixture data');
    const request = { fixture: 'hello/fixture.json', repository: 'nova/greeter', directory: 'dist' };
    const failure = await author('extension-debug', fixture, 1);
    expect(failure.results).toEqual([
      { id: 'nova.greeter/welcome', kind: 'commands', passed: false, actual: 'Hello Nova', expected: 'Welcome, Nova!' },
    ]);
    expect((await author('extension-prepare', request, 1)).passed).toBe(false);
    expect(await readdir(root)).not.toContain('dist');
    const checks = JSON.parse(await readFile(fixture, 'utf8'));
    checks.checks[0].expect = 'Hello Nova';
    await writeFile(fixture, JSON.stringify(checks));
    await writeFile(join(root, 'release.json'), JSON.stringify(request));
    const release = await author('extension-prepare', 'release.json');
    expect(release).toMatchObject({
      passed: true,
      tag: 'v1.0.0',
      preview: {
        source: {
          kind: 'github',
          sha256: release.sha256,
          url: 'https://github.com/nova/greeter/releases/download/v1.0.0/nova.greeter.rezext',
        },
      },
    });
    await author('extension-prepare', request, 1);
    const asset = await readFile(release.file);
    expect(createHash('sha256').update(asset).digest('hex')).toBe(release.sha256);
    expect(asset.toString()).toBe(JSON.stringify(doc));
    expect((await author('pack-extension', 'hello/pack.json')).sha256).toBe(release.sha256);
    const source = { kind: 'file', file: release.file };
    const review = await player('preview-extension', { source });
    expect(review.source.sha256).toBe(release.sha256);
    await player('install-extension', { source, revision: review.revision });
    // Reopen without the shared asset. Player activation depends only on the reviewed local installation.
    await rm(release.file);
    expect(await player('run-extension-command', { command: 'nova.greeter/welcome', argument: 'Luna' })).toBe(
      'Hello Luna',
    );
    expect(await readdir(join(root, 'author/.temp'))).toEqual([]);
  });
}, 60000);

test('game, library, server and loader templates exercise real activation, scripts and isolated fixture files', async () => {
  await workspace(async (root) => {
    for (const template of ['game', 'library', 'servers', 'loader']) {
      const project = await initExtension(root, { directory: template, id: 'nova.' + template, template });
      const fixture = JSON.parse(await readFile(project.fixture, 'utf8'));
      const run = () => testExtension(root, project.directory, fixture, true);
      expect((await run()).passed).toBe(true);
      if (template === 'servers') {
        fixture.checks[0].expect = 'different.example:25565';
        expect((await run()).passed).toBe(false);
      }
      if (template === 'game') {
        fixture.game.executable = 'Other.exe';
        expect((await run()).passed).toBe(false);
        fixture.game.executable = '../Escape.exe';
        await expect(run()).rejects.toThrow('portable');
      }
      if (template === 'loader') {
        const { loader } = await generatedSdk(project.directory);
        const manifest = JSON.parse(await readFile(project.manifest, 'utf8'));
        Object.assign(manifest.contributes.loaders[0], {
          strategy: 'script',
          script: loader(({ files, state }) => files.map((name) => ({ name, enabled: name === state }))),
        });
        await writeFile(project.manifest, JSON.stringify(manifest));
        const check = fixture.checks[0];
        check.state = 'water.pak';
        check.expect.reverse();
        fixture.checks.push({
          ...check,
          state: '',
          expect: [
            { name: 'sky.pak', enabled: false },
            { name: 'water.pak', enabled: false },
          ],
        });
        expect((await run()).passed).toBe(true);
        check.files.push('../Escape.pak');
        await expect(run()).rejects.toThrow('portable');
      }
    }
    expect(await readdir(join(root, '.temp'))).toEqual([]);
  });
});

test('a separate loader requires its game provider and only the loader is packaged', async () => {
  await workspace(async (root) => {
    const author = terminal(root, 'author');
    const sources = resolve(import.meta.dir, '../../../examples/launcher/extensions');
    const project = join(root, 'loader');
    await mkdir(project);
    await copyFile(join(sources, 'starlight/manifest.json'), join(project, 'game.json'));
    await copyFile(join(sources, 'starlight-loader/manifest.json'), join(project, 'manifest.json'));
    const fixture = {
      manifest: 'manifest.json',
      game: { name: 'Starlight', executable: 'Starlight.exe' },
      settings: { details: false },
      checks: [
        { kind: 'commands', id: 'help', expect: 'Starlight uses Starlight Loader.' },
        {
          kind: 'loaders',
          id: 'mods',
          files: ['alpha.pak', 'beta.pak'],
          state: JSON.stringify({ enabled: ['beta.pak'] }),
          expect: [
            { name: 'beta.pak', enabled: true },
            { name: 'alpha.pak', enabled: false },
          ],
        },
      ],
    };
    const path = join(project, 'fixture.json');
    await writeFile(path, JSON.stringify(fixture));
    const missing = await author('extension-test', path, 1);
    expect(missing.results[1].error).toMatch(/Missing example.starlight.*companions/);
    expect(missing.dependencyPlan).toMatchObject({
      blocked: true,
      dependencies: [{ id: 'example.starlight', status: 'missing', version: '^1.0.0' }],
    });
    const companion = { id: 'example.starlight', manifest: 'game.json' };
    const together = { ...fixture, companions: [companion] };
    await writeFile(path, JSON.stringify(together));
    const report = await author('extension-debug', path);
    expect(report.passed).toBe(true);
    expect(report.dependencyPlan).toMatchObject({
      blocked: false,
      dependencies: [{ id: 'example.starlight', status: 'ready', installedVersion: '1.0.0' }],
    });
    expect(report.context.games[0].id).toBe('example.starlight/game');
    expect(report.companions).toEqual([
      { id: 'example.starlight', version: '1.0.0', sha256: expect.stringMatching(/^[a-f0-9]{64}$/u) },
    ]);
    const mismatch = await testExtension(
      root,
      project,
      { ...together, game: { ...fixture.game, executable: 'Elsewhere.exe' } },
      false,
    );
    expect(mismatch.dependencyPlan?.blocked).toBe(false);
    expect(mismatch.results[0]?.error).toContain('Inactive target example.starlight/game');
    const release = await author('extension-prepare', {
      fixture: 'loader/fixture.json',
      repository: 'nova/loader',
      directory: 'dist',
    });
    expect(await readdir(join(root, 'dist'))).toEqual(['example.starlight-loader.rezext']);
    expect(JSON.parse(await readFile(release.file, 'utf8'))).toEqual(
      JSON.parse(await readFile(join(project, 'manifest.json'), 'utf8')),
    );
    expect(await readdir(join(root, 'author/.temp'))).toEqual([]);
    // The documented player import uses a full path. Collection membership is detachable.
    const player = terminal(root, 'player');
    const provider = JSON.parse(await readFile(join(project, 'game.json'), 'utf8'));
    provider.contributes.games[0].collection = true;
    await writeFile(join(root, 'provider.json'), JSON.stringify(provider));
    const source = { kind: 'file', file: 'provider.json' };
    const loaderSource = { kind: 'file', file: release.file };
    const waiting = await player('preview-extension', { source: loaderSource });
    expect(waiting.dependencyPlan.blocked).toBe(true);
    await player('install-extension', { source: loaderSource, revision: waiting.revision });
    const installedLoader = async () =>
      (await player('list-extensions')).extensions.find(
        (entry: { manifest: { id: string } }) => entry.manifest.id === 'example.starlight-loader',
      );
    expect(await installedLoader()).toMatchObject({ enabled: true, dependencyPlan: { blocked: true } });
    const review = await player('preview-extension', { source });
    await player('install-extension', { source, revision: review.revision });
    expect(await installedLoader()).toMatchObject({ enabled: true, dependencyPlan: { blocked: false } });
    // A version-only edit must also stop if a dependent would lose activation.
    await writeFile(join(root, 'provider.json'), JSON.stringify({ ...provider, version: '2.0.0' }));
    expect((await player('preview-extension', { source })).dependencyPlan.affected).toEqual([
      'example.starlight-loader',
    ]);
    expect(await player('dev-extension', 'provider.json', 1)).toMatch(/dependency changes/);
    expect(await installedLoader()).toMatchObject({ enabled: true, dependencyPlan: { blocked: false } });
    const executable = join(root, 'Starlight.exe');
    await writeFile(executable, '');
    const instance = await player('import-local-game', { name: 'Starlight', executable });
    const command = { instanceId: instance.id, command: 'example.starlight-loader/help' };
    expect(await player('run-extension-command', command)).toContain('Mods/loader.json');
    const library = await player('game-library');
    const id = 'example.starlight/game';
    expect(library.providers).toContainEqual({
      id,
      title: 'Starlight',
      extension: 'example.starlight',
      eligible: [instance.id],
    });
    const next = await player('edit-game-library', {
      action: 'membership',
      id,
      instanceIds: [instance.id],
      include: false,
      revision: library.revision,
    });
    expect(next.excluded[id]).toEqual([instance.id]);
    expect(next.instances[0].id).toBe(instance.id);

    const run = (companions: unknown[]) => testExtension(root, project, { ...fixture, companions }, false);
    await expect(run([{ ...companion, id: 'example.other' }])).rejects.toThrow('ID mismatch');
    await expect(run([{ ...companion, id: 'example.starlight-loader' }])).rejects.toThrow('primary extension ID');
    await expect(run([companion, companion])).rejects.toThrow('unique');
    await expect(run(Array(5).fill(companion))).rejects.toThrow('up to four');
    for (const manifest of ['../game.json', 'https://example.invalid/game.json', join(project, 'game.json')])
      await expect(run([{ ...companion, manifest }])).rejects.toThrow('bare');
    await link(join(project, 'game.json'), join(root, 'outside.json'));
    await expect(run([companion])).rejects.toThrow('unlinked');
    await expect(
      testExtension(root, project, { ...fixture, checks: [{ kind: 'commands', id: 'help' }] }, false),
    ).rejects.toThrow('checks[0] Set expect');
  });
}, 60000);

test('a dev watcher cannot restart with collection or replacement privileges the player has not reviewed', async () => {
  await workspace(async (root) => {
    const author = terminal(root, 'author');
    const { manifest } = await author('extension-init', { directory: 'game', id: 'nova.game', template: 'game' });
    const source = { kind: 'file', file: manifest };
    const { revision } = await author('preview-extension', { source });
    await author('install-extension', { source, revision });
    const doc = JSON.parse(await readFile(manifest, 'utf8'));
    doc.contributes.games[0].collection = true;
    await writeFile(manifest, JSON.stringify(doc));
    expect(await author('dev-extension', manifest, 1)).toMatch(/expanded permissions/);
    delete doc.contributes.games[0].collection;
    doc.contributes.surfaces[0].mode = 'replace';
    await writeFile(manifest, JSON.stringify(doc));
    expect(await author('dev-extension', manifest, 1)).toMatch(/expanded permissions/);
    const current = (await author('list-extensions')).extensions[0].manifest;
    expect(current.contributes.games[0].collection).toBeUndefined();
    expect(current.contributes.surfaces[0].mode).toBe('extend');
    const replacement = await author('preview-extension', { source });
    await author('install-extension', { source, revision: replacement.revision });
    doc.contributes.surfaces[0].blocks.push({ kind: 'widget', id: 'saves.history' });
    await writeFile(manifest, JSON.stringify(doc));
    expect(await author('dev-extension', manifest, 1)).toMatch(/expanded permissions/);
  });
}, 45000);

test('a fixture explains a transitive blocker or cycle and still runs with an absent optional integration', async () => {
  await workspace(async (root) => {
    const project = await initExtension(root, { id: 'nova.owner', directory: 'owner' });
    const manifest = JSON.parse(await readFile(project.manifest, 'utf8'));
    const base = JSON.parse(await readFile(project.fixture, 'utf8'));
    const game = join(project.directory, 'game.json');
    const companions = [{ id: 'nova.game', manifest: 'game.json' }];
    const run = (requirements: ExtensionDependency[]) =>
      writeFile(project.manifest, JSON.stringify({ ...manifest, dependencies: requirements })).then(() =>
        testExtension(root, project.directory, { ...base, companions }, true),
      );
    const requiresGame = [{ id: 'nova.game', version: '^1.0.0' }];
    const provide = (id: string) =>
      writeFile(game, JSON.stringify({ ...manifest, id: 'nova.game', dependencies: [{ id, version: '1.0.0' }] }));
    await provide('nova.engine');
    const blocked = await run(requiresGame);
    expect(blocked.passed).toBe(false);
    expect(blocked.results[0]?.error).toContain('nova.owner → nova.game → nova.engine');
    expect(blocked.companionPlans?.[0]?.dependencyPlan?.dependencies[0]?.status).toBe('missing');
    await provide('nova.owner');
    const cycle = await run(requiresGame);
    expect(cycle.passed).toBe(false);
    expect(cycle.results[0]?.error).toContain('cycle');
    const optional = await run([{ id: 'nova.extra', version: '~1.0.0', optional: true }]);
    expect(optional.passed).toBe(true);
    expect(optional.dependencyPlan?.dependencies[0]?.status).toBe('missing');
  });
}, 15000);

test('a development save cannot add or remove a dependency without explicit review', async () => {
  await workspace(async (root) => {
    const project = await initExtension(root, { id: 'nova.owner', directory: 'owner' });
    const original = JSON.parse(await readFile(project.manifest, 'utf8'));
    const author = terminal(root, 'author');
    const watch = Bun.spawn([...extensionHost, '--data-dir', 'author', 'dev-extension', project.manifest], {
      cwd: root,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      signal: AbortSignal.timeout(15000),
      windowsHide: true,
    });
    const reader = watch.stdout.getReader();
    const output = new TextDecoder();
    const stderr = new Response(watch.stderr).text();
    let events = '';
    try {
      while (!events.includes('\n')) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error('Watcher exited before installation.');
        events += output.decode(chunk.value, { stream: true });
      }
      await writeFile(
        project.manifest,
        JSON.stringify({ ...original, dependencies: [{ id: 'nova.game', version: '^1.0.0' }] }),
      );
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        events += output.decode(chunk.value, { stream: true });
      }
      expect(await watch.exited, await stderr).toBe(0);
      expect(
        events
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line)),
      ).toMatchObject([{ status: 'watching' }, { status: 'review-required', reason: 'dependencies' }]);
    } finally {
      reader.releaseLock();
      if (watch.exitCode === null) watch.kill();
      await watch.exited;
    }
    expect((await author('list-extensions')).extensions[0].manifest.dependencies).toBeUndefined();
    expect(await author('dev-extension', project.manifest, 1)).toMatch(/dependency changes/);
    const source = { kind: 'file', file: project.manifest };
    const review = await author('preview-extension', { source });
    await author('install-extension', { source, revision: review.revision });
    await writeFile(project.manifest, JSON.stringify(original));
    expect(await author('dev-extension', project.manifest, 1)).toMatch(/dependency changes/);
  });
}, 50000);

test('a mod author checks the active Minecraft ZIP scope, conflicting grants and a portable release', async () => {
  await workspace(async (root) => {
    const cli = terminal(root, 'author');
    const example = resolve(import.meta.dir, '../../../examples/launcher/agent-sdk/diorama');
    const published = JSON.parse(await readFile(join(example, 'manifest.json'), 'utf8'));
    const fixturePath = join(example, 'fixture.json');
    const scope = { modId: 'diorama', folder: 'config/diorama/wardrobe', format: 'zip' };
    const debug = await cli('extension-debug', fixturePath);
    expect(debug.context.surfaceSlots).toContain('models');
    expect(debug.results).toMatchObject([
      { kind: 'resources', id: 'example.diorama/wardrobe', passed: true, expected: scope, actual: scope },
      { kind: 'surfaces', id: 'example.diorama/guide', passed: true },
    ]);

    // The built-in template carries the same portable documents, including in the standalone host.
    const project = await cli('extension-init', { template: 'resource', id: 'nova.outfits', directory: 'outfits' });
    const manifest = JSON.parse(await readFile(project.manifest, 'utf8'));
    const fixture = JSON.parse(await readFile(project.fixture, 'utf8'));
    expect(manifest.contributes).toEqual(published.contributes);
    expect(fixture).toEqual(JSON.parse(await readFile(fixturePath, 'utf8')));
    const release = await cli('extension-prepare', {
      fixture: 'outfits/fixture.json',
      repository: 'nova/outfits',
      directory: 'dist',
    });
    expect(JSON.parse(await readFile(release.file, 'utf8'))).toEqual(manifest);
    expect((await cli('extension-test', { ...fixture, manifest: release.file })).results[0].id).toBe(
      'nova.outfits/wardrobe',
    );

    const run = (input: unknown) => testExtension(root, project.directory, input, true);
    const mismatch = structuredClone(fixture);
    mismatch.checks[0].expect.folder = 'config/diorama/other';
    expect((await run(mismatch)).results[0]).toMatchObject({ passed: false, actual: scope });
    mismatch.checks[0].expect.folder = 'config/other/wardrobe';
    await expect(run(mismatch)).rejects.toThrow('config/<modId>');
    const local = await run({ ...fixture, game: { name: 'Local', executable: 'Local.exe' } });
    expect(local.results[0]?.error).toContain('minecraft');
    await expect(run({ ...fixture, game: { ...fixture.game, executable: 'untrusted.exe' } })).rejects.toThrow(
      'Expected only',
    );
    // Resolving through the model service catches overlaps even when both context entries are present.
    await writeFile(join(project.directory, 'peer.json'), JSON.stringify(published));
    const clash = await run({ ...fixture, companions: [{ id: published.id, manifest: 'peer.json' }] });
    expect(clash.context?.resources).toHaveLength(2);
    expect(clash.results[0]?.error).toContain('Conflicting resource folders');
    expect(clash.passed).toBe(false);
    expect(await readdir(join(root, 'author/.temp'))).toEqual([]);
  });
}, 45000);

test('the Orchard fixture seeds edition markers and routes the second author’s files by suffix', async () => {
  await workspace(async (root) => {
    const base = resolve(import.meta.dir, '../../../examples/launcher/extensions/orchard');
    const fixture = JSON.parse(await readFile(join(base, 'fixture.json'), 'utf8'));
    expect((await testExtension(root, base, fixture, true)).passed).toBe(true);
    fixture.game.evidence.pop();
    expect((await testExtension(root, base, fixture, true)).passed).toBe(false);
    fixture.game.evidence.push('../marker.dat');
    await expect(testExtension(root, base, fixture, true)).rejects.toThrow('game.evidence');
  });
});
