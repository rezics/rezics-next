import { satisfiesExtensionVersion, type ExtensionDependency, type ExtensionManifest } from '@rezics/launcher-contract';
import { afterEach, expect, test } from 'bun:test';
import { fixtureDirectories } from './fixtures/directories.ts';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { satisfies } from 'semver';
import { DependencyGraph } from '../src/extensions/dependencies.ts';
import { ExtensionRegistry } from '../src/extensions/registry.ts';

function needs(name: string, version = '^1.0.0', optional = false): ExtensionDependency {
  return { id: 'demo.' + name, version, ...(optional && { optional }) };
}
function packageFor(name: string, dependencies: ExtensionDependency[] = [], version = '1.0.0'): ExtensionManifest {
  return {
    schemaVersion: 1,
    id: 'demo.' + name,
    version,
    name,
    ...(dependencies.length && { dependencies }),
    contributes: { views: [{ id: 'home', title: 'Home', location: 'library', text: 'Ready' }] },
  };
}
function node(name: string, dependencies: ExtensionDependency[] = [], enabled = true, version = '1.0.0') {
  return { manifest: packageFor(name, dependencies, version), enabled, revision: name + version };
}

test('browser provider checks agree with host semver on the allowed stable subset', () => {
  const versions = [
    '0.0.0',
    '0.0.1',
    '0.1.0',
    '0.2.9',
    '1.0.0',
    '1.1.0',
    '1.1.1',
    '2.0.0',
    '999999999.999999999.999999999',
  ];
  for (const start of versions) {
    const ranges = ['', '^', '~', '>=', '<=', '<', '>'].map((prefix) => prefix + start);
    ranges.push('>=' + start + ' <2.0.0', '>0.0.0 <=' + start);
    for (const range of ranges) {
      expect(versions.filter((version) => satisfiesExtensionVersion(version, range))).toEqual(
        versions.filter((version) => satisfies(version, range)),
      );
    }
  }
  expect(satisfiesExtensionVersion('1.10.0', '^1.2.0')).toBe(true);
  expect(satisfiesExtensionVersion('1.2.10', '~1.2.3')).toBe(true);
  expect(satisfiesExtensionVersion('1.1.0', '*')).toBe(false);
  expect(satisfiesExtensionVersion('1.1.0-beta', '^1.0.0')).toBe(false);
});

test('stable ranges follow SemVer including pre-1.0 caret and exact upper boundaries', () => {
  for (const [range, accepted, refused] of [
    ['1.2.3', '1.2.3', '1.2.4'],
    ['^0.2.0', '0.2.7', '0.3.0'],
    ['^0.0.2', '0.0.2', '0.0.3'],
    ['~1.2.3', '1.2.9', '1.3.0'],
    ['>=1.2.0 <2.0.0', '1.2.0', '2.0.0'],
    ['>1.0.0 <=3.1.0', '3.1.0', '1.0.0'],
  ]) {
    const graph = new DependencyGraph([
      node('ok', [], true, accepted),
      node('bad', [], true, refused),
      node('reader', [needs('ok', range), needs('bad', range, true)]),
    ]);
    const plan = graph.plan('demo.reader');
    expect(plan.blocked).toBe(false);
    expect(plan.dependencies).toMatchObject([
      { status: 'incompatible', installedVersion: refused },
      { status: 'ready', installedVersion: accepted },
    ]);
  }
});

test('required cycles suspend members and dependents, optional edges never close a cycle', () => {
  const entries = [
    node('a', [needs('b')]),
    node('b', [needs('c')]),
    node('c', [needs('a')]),
    node('root', [needs('a')]),
    node('hint', [needs('root', '^1.0.0', true)]),
    node('one', [needs('two', '^1.0.0', true)]),
    node('two', [needs('one')]),
  ];
  const graph = new DependencyGraph(entries);
  expect(graph.plan('demo.a').dependencies[0]).toMatchObject({
    status: 'cycle',
    chain: ['demo.a', 'demo.b', 'demo.c', 'demo.a'],
  });
  expect(graph.plan('demo.root').dependencies[0]).toMatchObject({
    status: 'blocked',
    chain: ['demo.root', 'demo.a', 'demo.b', 'demo.c', 'demo.a'],
  });
  expect(graph.plan('demo.hint')).toMatchObject({ blocked: false, dependencies: [{ status: 'blocked' }] });
  expect(graph.plan('demo.one')).toMatchObject({
    blocked: false,
    dependencies: [{ status: 'ready' }],
    requiredBy: ['demo.two'],
  });
  expect(graph.plan('demo.two')).toMatchObject({ blocked: false, dependencies: [{ status: 'ready' }], requiredBy: [] });
  const reversed = new DependencyGraph(entries.reverse());
  for (const { manifest } of entries) expect(reversed.plan(manifest.id)).toEqual(graph.plan(manifest.id));
});

test('a dense 48-package diamond visits each pin once and excludes inactive dependents from impact', () => {
  const entries = Array.from({ length: 48 }, (_, i) =>
    node(
      'e' + i,
      Array.from({ length: Math.min(i, 16) }, (_, j) => needs('e' + (i - 1 - j))),
    ),
  );
  const graph = new DependencyGraph(entries);
  expect(graph.pins('demo.e47')).toHaveLength(48);
  expect(graph.plan('demo.e0').requiredBy).toHaveLength(16);
  expect(graph.plan('demo.e0').affected).toHaveLength(47);
  expect(graph.preview(packageFor('e0', [], '1.1.0')).plan.affected).toEqual([]);
  expect(graph.preview(packageFor('e0', [], '2.0.0')).plan.affected).toHaveLength(47);
  const cycle = new DependencyGraph([node('e0', [needs('e47')]), ...entries.slice(1)]);
  for (const { manifest } of entries) expect(cycle.plan(manifest.id).blocked).toBe(true);
  const mixed = new DependencyGraph([
    node('a'),
    node('b', [needs('a')], false),
    node('c', [needs('a'), needs('gone')]),
    node('d', [needs('a')]),
  ]);
  expect(mixed.plan('demo.a')).toMatchObject({ requiredBy: ['demo.b', 'demo.c', 'demo.d'], affected: ['demo.d'] });
});

const directories = fixtureDirectories('dependencies-');
afterEach(directories.cleanup);

async function fixture() {
  const root = await directories.create();
  const offline = async (): Promise<never> => {
    throw new Error('Unexpected request');
  };
  const registry = new ExtensionRegistry(root, Object.assign(offline, { preconnect: offline }));
  const get = async (name: string) =>
    (await registry.list()).extensions.find((entry) => entry.manifest.id === 'demo.' + name)!;
  const preview = async (manifest: ExtensionManifest) => {
    const source = { kind: 'file' as const, file: join(root, manifest.id + '.rezext') };
    await writeFile(source.file, JSON.stringify(manifest));
    const review = await registry.review(source);
    return { review, install: () => registry.review(source, undefined, review.revision) };
  };
  const install = async (manifest: ExtensionManifest) => (await preview(manifest)).install();
  const edit = async (name: string, action: 'enable' | 'disable' | 'rollback' | 'remove') => {
    const { manifest, revision } = await get(name);
    return registry.edit({ action, id: manifest.id, revision });
  };
  return { registry, root, get, preview, install, edit };
}

test('registry plans follow install, disable, enable, remove and version changes while preserving preference', async () => {
  const { registry, get, install, edit } = await fixture();
  await install(packageFor('player', [needs('bridge')]));
  await install(packageFor('bridge', [{ ...needs('api'), github: 'author/api' }]));
  const plan = await registry.withSnapshot(
    async (state) => state.extensions.find((entry) => entry.manifest.id === 'demo.player')!.dependencyPlan,
  );
  expect(plan).toMatchObject({
    blocked: true,
    dependencies: [{ status: 'blocked', chain: ['demo.player', 'demo.bridge', 'demo.api'] }],
  });
  expect((await get('bridge')).dependencyPlan?.dependencies[0]?.status).toBe('missing');
  await install(packageFor('api'));
  expect((await get('api')).dependencyPlan).toMatchObject({
    requiredBy: ['demo.bridge'],
    affected: ['demo.bridge', 'demo.player'],
  });
  const disabled = await edit('api', 'disable');
  expect(disabled.extensions.find((entry) => entry.manifest.id === 'demo.bridge')).toMatchObject({
    enabled: true,
    dependencyPlan: { blocked: true, dependencies: [{ status: 'disabled' }] },
  });
  await edit('api', 'enable');
  expect((await get('player')).dependencyPlan?.blocked).toBe(false);
  const update = await install(packageFor('api', [], '2.0.0'));
  expect(update.dependencyPlan?.affected).toEqual(['demo.bridge', 'demo.player']);
  expect((await get('bridge')).dependencyPlan?.dependencies[0]?.status).toBe('incompatible');
  await edit('api', 'rollback');
  expect((await get('player')).dependencyPlan?.blocked).toBe(false);
  await edit('api', 'remove');
  expect((await get('player')).dependencyPlan?.blocked).toBe(true);
});

test('revoking a required provider interrupts running consumers and keeps optional consumers available', async () => {
  const { registry, get, install } = await fixture();
  await install(packageFor('api'));
  await install(packageFor('bridge', [needs('api')]));
  await install(packageFor('client', [needs('bridge')]));
  await install(packageFor('hint', [needs('api', '^1.0.0', true)]));
  const state = await registry.list();
  const provider = await get('api');
  const finish = Promise.withResolvers<void>();
  const signals: AbortSignal[] = [];
  const run = (signal: AbortSignal) => {
    signals.push(signal);
    return finish.promise;
  };
  const client = registry.execute(state, await get('client'), undefined, run);
  const hint = registry.execute(state, await get('hint'), undefined, run);
  await registry.revoke({
    id: provider.manifest.id,
    version: provider.manifest.version,
    sha256: provider.source.sha256,
  });
  expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
  finish.resolve();
  await expect(client).rejects.toThrow('revoked');
  await hint;
  expect((await get('client')).dependencyPlan).toMatchObject({
    blocked: true,
    dependencies: [{ status: 'blocked', chain: ['demo.client', 'demo.bridge', 'demo.api'] }],
  });
  expect((await get('hint')).dependencyPlan).toMatchObject({ blocked: false, dependencies: [{ status: 'revoked' }] });
});

test('a replacement skips the revoked current file when saving a restore point', async () => {
  const { registry, get, install, edit } = await fixture();
  await install(packageFor('api'));
  await install(packageFor('api', [], '2.0.0'));
  const unsafe = await get('api');
  await registry.revoke({ id: unsafe.manifest.id, version: unsafe.manifest.version, sha256: unsafe.source.sha256 });
  await install(packageFor('api', [], '3.0.0'));
  expect((await get('api')).rollback?.version).toBe('1.0.0');
  await edit('api', 'rollback');
  expect((await get('api')).manifest.version).toBe('1.0.0');
});

test('reviews, rollback and activation pins follow relevant revisions across a diamond, including same-version edits', async () => {
  const { get, registry, install, preview, edit } = await fixture();
  await install(packageFor('api'));
  await install(packageFor('left', [needs('api')]));
  await install(packageFor('right', [needs('api')]));
  await install(packageFor('leaf', [needs('left'), needs('right')]));
  const original = await get('leaf');
  const fresh = await preview(packageFor('leaf', [needs('left'), needs('right', '~1.0.0', true)], '1.1.0'));
  expect(fresh.review.dependencyPlan?.changes).toEqual({
    added: [needs('right', '~1.0.0', true)],
    removed: [needs('right')],
  });
  expect(fresh.review.permissions?.added).toEqual([]);
  await install(packageFor('other'));
  expect((await get('leaf')).activationRevision).toBe(original.activationRevision);
  await install({ ...packageFor('api'), description: 'same-version edit' });
  expect((await get('leaf')).activationRevision).not.toBe(original.activationRevision);
  await expect(fresh.install()).rejects.toThrow('Review it again');
  await install(packageFor('leaf', [], '2.0.0'));
  const current = await get('leaf');
  expect(current.rollback?.dependencyPlan?.changes?.added).toEqual([needs('left'), needs('right')]);
  await edit('api', 'disable');
  expect((await get('leaf')).activationRevision).toBe(current.activationRevision);
  expect((await get('leaf')).rollback?.dependencyPlan?.blocked).toBe(true);
  await expect(
    registry.edit({ action: 'rollback', id: current.manifest.id, revision: current.revision }),
  ).rejects.toThrow('changed');
  await edit('leaf', 'rollback');
  expect((await get('leaf')).dependencyPlan?.blocked).toBe(true);
});

test('GitHub reviews validate package requirements and never request an untrusted repository hint', async () => {
  const { root, install } = await fixture();
  const repository = 'author/player';
  const url = 'https://github.com/' + repository;
  const requests: string[] = [];
  let dependency = { ...needs('api'), github: '../unsafe' };
  const client = (async (request) => {
    const path = String(request);
    requests.push(path);
    const body = JSON.stringify(packageFor('player', [dependency]));
    if (path.endsWith('/releases/latest'))
      return Response.json({
        id: 1,
        tag_name: '1.0.0',
        draft: false,
        prerelease: false,
        assets: [
          {
            id: 2,
            name: 'player.rezext',
            state: 'uploaded',
            size: body.length,
            digest: 'sha256:' + createHash('sha256').update(body).digest('hex'),
            browser_download_url: url + '/releases/download/1.0.0/player.rezext',
          },
        ],
      });
    if (path.endsWith(repository)) return Response.json({ id: 3, full_name: repository, private: false });
    return new Response(body);
  }) as typeof fetch;
  const registry = new ExtensionRegistry(root, client);
  const source = { kind: 'github' as const, url };
  await expect(registry.review(source)).rejects.toThrow('dependencies.github');
  dependency = { ...dependency, github: 'other/api' };
  const review = await registry.review(source);
  expect(review.dependencyPlan?.blocked).toBe(true);
  await install(packageFor('api'));
  await expect(registry.review(source, undefined, review.revision)).rejects.toThrow('Review it again');
  const reviewed = await registry.review(source);
  expect(reviewed.dependencyPlan?.blocked).toBe(false);
  expect(requests.every((path) => path.startsWith('https://api.github.com/repos/author/player'))).toBe(true);
});
