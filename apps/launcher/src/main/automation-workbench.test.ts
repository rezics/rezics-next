import { verifyDPoP } from '@rezics/auth-contract/dpop';
import { expect, test } from 'bun:test';
import { extensionHost, startCommand } from '../../scripts/host-fixture';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createLauncherHost } from './host';

const examples = resolve(import.meta.dir, '../../../../examples/launcher/extensions');

async function folder() {
  const base = resolve(import.meta.dir, '../../.temp');
  await mkdir(base, { recursive: true });
  return mkdtemp(join(base, 'workbench-cli-'));
}

function terminal(root: string, profile: string, endpoint = 'https://api.example.test') {
  return async (command: string, input?: string | object, credential?: string, error?: RegExp) => {
    const file = join(root, 'command.json');
    if (typeof input === 'object') await writeFile(file, JSON.stringify(input));
    const args = input === undefined ? [] : [typeof input === 'string' ? input : file];
    const { code, stdout, stderr } = await startCommand(
      [
        ...extensionHost,
        '--data-dir',
        join(root, profile),
        command,
        ...args,
        ...(command === 'sync-preferences' ? ['--device'] : []),
      ],
      {
        cwd: root,
        windowsHide: true,
        env: { ...process.env, REZICS_CATALOG_URL: endpoint, REZICS_AUTH_URL: endpoint },
        stdin: 'ignore',
        timeout: 20_000,
      },
    ).done;
    if (credential) expect(stdout + stderr).not.toContain(credential);
    if (error) {
      expect(code).toBe(1);
      expect(stderr).toMatch(error);
      return;
    }
    expect(code, stderr).toBe(0);
    return JSON.parse(stdout);
  };
}

test('an author ships a separate game and loader to a second offline profile and the player edits the real mod list', async () => {
  const root = await folder();
  const author = terminal(root, 'author');
  const player = terminal(root, 'player');
  let host: Awaited<ReturnType<typeof createLauncherHost>> | undefined;
  const changes: string[] = [];
  try {
    const game = join(root, 'game');
    await mkdir(join(game, 'Mods'), { recursive: true });
    const executable = join(game, 'Starlight.exe');
    const config = join(game, 'Mods/loader.json');
    await writeFile(executable, 'test executable');
    await writeFile(join(game, 'Mods/alpha.pak'), 'alpha');
    await writeFile(join(game, 'Mods/beta.pak'), 'beta');
    const original = JSON.stringify({ enabled: ['beta.pak'], theme: 'blue' });
    await writeFile(config, original);
    const { id: instanceId } = await player('import-local-game', { name: 'Starlight', executable });
    const originalLibrary = await player('game-library');
    expect(JSON.stringify(originalLibrary)).not.toContain(executable);
    expect(originalLibrary.providers.map((provider: { id: string }) => provider.id)).toEqual([
      'rezics.minecraft',
      'rezics.visual-novel',
    ]);
    const add = { action: 'create', title: 'Campaign', instanceIds: [instanceId], revision: originalLibrary.revision };
    const afterAdd = await player('edit-game-library', add);
    expect(afterAdd.collections[0]).toMatchObject({ title: 'Campaign', members: [instanceId] });
    await player('edit-game-library', add, undefined, /changed/i);
    host = await createLauncherHost({
      dataDir: join(root, 'player'),
      webUrl: 'https://example.test',
      catalogUrl: 'https://api.example.test',
      launcherVersion: '0.1.0',
      openExternal: async () => {},
      fetch: (() => {
        throw new Error('Unexpected network access');
      }) as unknown as typeof fetch,
      automation: {
        onExtensionsChanged: () => changes.push('extensions'),
        onModFolderChanged: (id) => changes.push(id),
      },
    });
    // A loader becomes available when the game provider arrives, without a restart or a build.
    for (const name of ['starlight-loader', 'starlight']) {
      const manifest = join(examples, name, 'manifest.json');
      const file = name + '.rezext';
      const validation = await author('validate-extension', manifest);
      const pack = await author('pack-extension', { manifest, file });
      expect(pack.id).toBe(validation.manifest.id);
      const source = { kind: 'file', file };
      const preview = await player('preview-extension', { source });
      expect(preview.source.sha256).toBe(pack.sha256);
      if (name === 'starlight-loader') {
        expect(preview.dependencyPlan.blocked).toBe(true);
        expect(preview.dependencyPlan.dependencies[0]).toMatchObject({
          id: 'example.starlight',
          version: '^1.0.0',
          status: 'missing',
        });
      }
      await player('install-extension', { source, revision: preview.revision });
      const context = await player('extension-context', { instanceId });
      expect(context.loaders).toHaveLength(name === 'starlight' ? 1 : 0);
    }
    const command = 'example.starlight-loader/help';
    expect(await player('run-extension-command', { command, instanceId })).toContain('Mods/loader.json');
    const selection = { instanceId, loader: 'example.starlight-loader/mods' };
    const list = await player('extension-mods', selection);
    expect(list.mods).toEqual([
      { name: 'beta.pak', enabled: true },
      { name: 'alpha.pak', enabled: false },
    ]);
    const change = { ...selection, action: 'toggle', name: 'alpha.pak', enabled: true };
    const review = await player('preview-extension-mod', change);
    expect(JSON.parse(review.after)).toEqual({ theme: 'blue', enabled: ['beta.pak', 'alpha.pak'] });
    expect(await readFile(config, 'utf8')).toBe(original);
    await player('apply-extension-mod', { ...change, revision: review.revision });
    expect(await readFile(config, 'utf8')).toBe(review.after);
    expect(changes).toEqual(['extensions', 'extensions', instanceId]);
    // End the running host, then use the same profile from an independent process.
    await host.close();
    host = undefined;
    const restore = { ...selection, action: 'restore' };
    const backup = await player('preview-extension-mod', restore);
    await player('apply-extension-mod', { ...restore, revision: backup.revision });
    expect(await readFile(config, 'utf8')).toBe(original);
    await player('edit-extension', { action: 'safe-mode', enabled: true });
    expect((await player('extension-context', { instanceId })).loaders).toEqual([]);
    expect((await player('list-installed'))[0].id).toBe(instanceId);
    expect((await player('game-library')).collections).toEqual(afterAdd.collections);
  } finally {
    await host?.close();
    await rm(root, { recursive: true, force: true });
  }
}, 90_000);

test('a signed-in caller moves favorites across profiles through the private application data endpoint with explicit conflict review', async () => {
  const root = await folder();
  const accountId = '019a1b2c-3d4e-7f00-8a00-000000000001';
  const key = 'b2fa71d8-da44-44bf-970d-a45fdcd01be8';
  const credential = 'fixture-credential';
  const cloud = { kind: 'settings', id: 'default', revision: 2, generation: 1, value: null as object | null };
  const bodies: unknown[] = [];
  let jkt: string | undefined;
  let scope: string | undefined;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const proof = await verifyDPoP(
        request.headers.get('DPoP'),
        request.method,
        url,
        url.pathname.startsWith('/v1/') ? credential : undefined,
      );
      if (!proof) return new Response(null, { status: 401 });
      if (url.pathname === '/device_authorization') {
        jkt = proof.jkt;
        scope = new URLSearchParams(await request.text()).get('scope')!;
        return Response.json({
          device_code: 'd'.repeat(43),
          user_code: 'TEST-1234',
          verification_uri: url.origin + '/device',
          expires_in: 60,
          interval: 1,
        });
      }
      if (proof.jkt !== jkt) return new Response(null, { status: 401 });
      if (url.pathname === '/token')
        return Response.json({
          token_type: 'DPoP',
          access_token: credential,
          account_id: accountId,
          scope,
          expires_in: 300,
          refresh_token: 'r'.repeat(43),
          grant_id: 'g'.repeat(43),
          refresh_expires_in: 1200,
        });
      if (url.pathname === '/revoke') return new Response(null);
      if (
        new URL(request.url).pathname !== '/v1/accounts/' + accountId + '/application-data/launcher/settings/default' ||
        request.headers.get('authorization') !== 'DPoP ' + credential
      )
        return new Response(null, { status: 403 });
      if (request.method === 'PUT') {
        const body = (await request.json()) as { value: object | null; expectedRevision: number; generation: number };
        if (body.expectedRevision !== cloud.revision || body.generation !== cloud.generation)
          return new Response(null, { status: 409 });
        bodies.push(body);
        cloud.revision++;
        cloud.value = body.value;
        return Response.json(cloud);
      }
      return Response.json({ ...cloud, writable: true });
    },
  });
  try {
    const a = terminal(root, 'a', server.url.origin);
    const b = terminal(root, 'b', server.url.origin);
    const favorites = ['community.mod-tool'];
    await a('edit-extension', { action: 'favorites', ids: favorites });
    const review = await a('sync-preferences', { accountId, action: 'preview' }, credential);
    cloud.revision++;
    await a(
      'sync-preferences',
      { accountId, action: 'push', revision: review.revision, key },
      credential,
      /Preview sync again/,
    );
    expect(bodies).toEqual([]);
    const next = await a('sync-preferences', { accountId, action: 'preview' }, credential);
    await a('sync-preferences', { accountId, action: 'push', revision: next.revision, key }, credential);
    expect(bodies).toEqual([
      {
        expectedRevision: 3,
        generation: 1,
        value: { favoriteExtensions: favorites, overlay: { enabled: true, shortcut: 'ctrl-shift-space' } },
      },
    ]);
    const pull = await b('sync-preferences', { accountId, action: 'preview' }, credential);
    await b('sync-preferences', { accountId, action: 'pull-favorites', revision: pull.revision }, credential);
    expect(await b('list-extensions')).toMatchObject({ favorites, extensions: [] });
    const clean = await b('sync-preferences', { accountId, action: 'preview' }, credential);
    await b(
      'sync-preferences',
      { accountId, action: 'clear', revision: clean.revision, key: crypto.randomUUID() },
      credential,
    );
    expect(cloud.value).toBeNull();
    expect((await b('read-portable-preferences')).favoriteExtensions).toEqual(favorites);
  } finally {
    server.stop(true);
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
