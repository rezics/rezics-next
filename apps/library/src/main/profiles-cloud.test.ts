import { fixtureAccess } from '../../scripts/device-access-fixture';
import type { ApplicationDataKey, ApplicationDataRecord, ApplicationDataValues } from '@rezics/client';
import type { Instance, PlayerCollection, VisualNovelJournalDraft } from '@rezics/launcher-contract';
import { afterEach, expect, mock, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { CloudContext } from './cloud-context';
import { lookupProfile } from './profile-bindings';
import { collectProfileMods, reviewMods } from './profile-mods';
import { createCloud } from './profiles-cloud';

const catalogUrl = 'https://api.example.invalid';
const account = '018943aa-abcd-4abc-9abc-0123456789ab';
const subjectId = '018943aa-abcd-4abc-9abc-0123456789ac';
const collectionId = '018943aa-abcd-4abc-9abc-0123456789ad';
const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

function cloud() {
  const records = new Map<string, ApplicationDataRecord>();
  function read({ kind, id }: ApplicationDataKey): ApplicationDataRecord {
    return records.get(kind + id) ?? { kind, id, generation: 0, revision: 0, value: null };
  }
  function write(key: ApplicationDataKey, value: ApplicationDataRecord['value']) {
    const current = read(key);
    records.set(key.kind + key.id, { ...current, value, revision: current.revision + 1 });
  }
  return { read, write, records };
}

async function device(storage: ReturnType<typeof cloud>, prefix: string, fetcher?: typeof fetch) {
  const root = resolve(import.meta.dir, '../../.temp');
  await mkdir(root, { recursive: true });
  const dataDir = await mkdtemp(join(root, 'profiles-'));
  dirs.push(dataDir);
  const controller = new AbortController();
  const instances: Instance[] = ['a', 'b'].map((suffix) => ({
    kind: 'visual-novel',
    id: 'game-' + prefix + suffix,
    name: 'C:\\private\\vn',
    subjectId,
  }));
  const collections: PlayerCollection[] = [];
  const local = {
    status: 'reading' as const,
    rating: 8,
    routes: [{ name: 'Hidden local route', completed: true }],
    notes: 'Private local note',
    revision: 'local-1',
  };
  const writes: VisualNovelJournalDraft[] = [];
  const core = {
    listInstances: async () => instances,
    library: {
      list: async () => ({ instances, collections, revision: 'r1' }),
      importCollection: async (item: PlayerCollection) => collections.push(item),
    },
    visualNovelJournal: {
      read: async () => local,
      update: async (_id: string, item: VisualNovelJournalDraft) => writes.push(item),
    },
  };
  const sync = {
    read: async (_account: string, key: ApplicationDataKey) => ({ ...storage.read(key), writable: true }),
    snapshot: async () => ({ items: [...storage.records.values()] }),
    enqueue: async (_account: string, base: ApplicationDataRecord, value: ApplicationDataRecord['value']) => {
      expect(storage.read(base).revision).toBe(base.revision);
      storage.write(base, value);
    },
    flush: async () => {},
  };
  const { handlers } = createCloud(
    {
      core,
      sync,
      dataDir,
      catalogUrl,
      currentAccount: () => ({ accountId: account, signal: controller.signal }),
      authorize: async (scopes: string[]) => {
        expect(scopes).toEqual(['private_file:read']);
        return { accountId: account, signal: controller.signal, ...fixtureAccess(catalogUrl, 'synthetic') };
      },
      changed() {},
    } as unknown as CloudContext,
    fetcher,
  );
  async function create(suffix: string, patch: string) {
    const review = await handlers.reviewPortableProfile(account, {
      kind: 'profile',
      instanceId: 'game-' + prefix + suffix,
      id: '',
      draft: { label: 'Story', edition: 'Original', patch },
    });
    await handlers.applyPortableProfile(account, review.key, 'push');
    return review.id;
  }
  return { dataDir, handlers, create, local, writes, collections, controller, instances, core };
}

test('two editions of one Subject travel between computers only by deliberate one-to-one links', async () => {
  const storage = cloud();
  const first = await device(storage, 'first');
  const id = await first.create('a', '1.0');
  const second = await first.create('b', 'Translated');
  expect(id).not.toBe(second);
  const index = await first.handlers.listPortableProfiles(account, 'game-firsta');
  expect(index.profiles.map((entry) => entry.value.patch)).toEqual(['1.0', 'Translated']);
  expect(JSON.stringify(index.profiles)).not.toContain('private');
  expect(await lookupProfile(first.dataDir, catalogUrl, 'another', 'game-firsta')).toBeUndefined();
  expect(await lookupProfile(first.dataDir, 'https://other.example.invalid', account, 'game-firsta')).toBeUndefined();
  const other = await device(storage, 'other');
  expect(await lookupProfile(other.dataDir, catalogUrl, account, 'game-othera')).toBeUndefined();
  const bind = (instanceId: string) =>
    other.handlers.reviewPortableProfile(account, { kind: 'profile', id, instanceId });
  const match = await bind('game-otherb');
  await other.handlers.applyPortableProfile(account, match.key, 'link');
  expect((await bind('game-othera')).choices).not.toContain('link');
  expect(await lookupProfile(other.dataDir, catalogUrl, account, 'game-otherb')).toBe(id);
  const group = { kind: 'collection', id: collectionId } as const;
  storage.write(group, { title: 'Two editions', mode: 'manual', members: [id, second] });
  expect((await other.handlers.reviewPortableProfile(account, group)).choices).not.toContain('pull');
  const remaining = await other.handlers.reviewPortableProfile(account, {
    kind: 'profile',
    id: second,
    instanceId: 'game-othera',
  });
  await other.handlers.applyPortableProfile(account, remaining.key, 'link');
  const copy = await other.handlers.reviewPortableProfile(account, group);
  await other.handlers.applyPortableProfile(account, copy.key, 'pull');
  expect(other.collections[0]).toMatchObject({ members: ['game-otherb', 'game-othera'] });
  const unlink = await bind('game-otherb');
  await other.handlers.applyPortableProfile(account, unlink.key, 'unlink');
  expect(await lookupProfile(other.dataDir, catalogUrl, account, 'game-otherb')).toBeUndefined();
  expect(await lookupProfile(first.dataDir, catalogUrl, account, 'game-firsta')).toBe(id);
});

test('private routes and notes stay independent and stale reviews never replace either copy', async () => {
  const storage = cloud();
  const { handlers, create, local, writes, controller } = await device(storage, 'one');
  const id = await create('a', '1.0');
  const key = { kind: 'journal', id } as const;
  const remote: ApplicationDataValues['journal'] = {
    status: 'completed',
    rating: 9,
    routes: [{ name: 'Hidden remote route', completed: false }],
    notes: 'Private remote note',
  };
  storage.write(key, remote);
  const compare = (routes = false, notes = false) =>
    handlers.reviewPortableProfile(account, { ...key, instanceId: 'game-onea', routes, notes });
  const review = await compare();
  expect(JSON.stringify(review)).not.toMatch(/Private|Hidden/);
  await handlers.applyPortableProfile(account, review.key, 'push');
  expect(storage.read(key).value).toEqual({ ...remote, status: local.status, rating: 8 });
  const routeReview = await compare(true);
  expect(JSON.stringify(routeReview)).not.toMatch(/Private/);
  await handlers.applyPortableProfile(account, routeReview.key, 'pull');
  expect(writes[0]).toMatchObject({ routes: remote.routes, notes: local.notes });
  const noteReview = await compare(false, true);
  await handlers.applyPortableProfile(account, noteReview.key, 'pull');
  expect(writes[1]).toMatchObject({ routes: local.routes, notes: remote.notes });
  const stale = await compare();
  storage.write(key, { ...remote, notes: 'changed elsewhere' });
  await expect(handlers.applyPortableProfile(account, stale.key, 'push')).rejects.toThrow('changed');
  const edited = await compare();
  local.revision = 'local-2';
  await expect(handlers.applyPortableProfile(account, edited.key, 'pull')).rejects.toThrow('changed');
  const abandoned = await compare();
  controller.abort();
  await expect(handlers.applyPortableProfile(account, abandoned.key, 'pull')).rejects.toThrow();
  expect(writes).toHaveLength(2);
});

test('mod toggles require a matching loader, local artifacts and digests before separate approval', async () => {
  const remote: ApplicationDataValues['mods'] = {
    game: 'rezics.minecraft',
    version: '1.21',
    loader: 'fabric',
    loaderVersion: '0.16',
    artifacts: [
      {
        source: 'modrinth',
        id: 'modrinth.example',
        version: '1',
        releaseId: 'R1',
        enabled: true,
        requires: [],
        digest: 'a'.repeat(64),
      },
    ],
  };
  const artifact = remote.artifacts[0]!;
  const game: Instance = {
    kind: 'minecraft',
    name: 'Test',
    id: 'game-mc',
    minecraft: { loader: 'fabric', version: '1.21', fabricVersion: '0.16', prepared: true },
  };
  const core = {
    portableMinecraftMods: async () => ({
      other: [],
      managed: [
        {
          ...artifact,
          id: 'modrinth:example',
          enabled: false,
          modDetails: { integrity: { digest: artifact.digest }, requires: [] },
        },
      ],
    }),
    previewModState: mock(async () => ({ enabled: true, revision: 'verified', changes: [{ id: 'modrinth:example' }] })),
    applyModState: mock(async () => {}),
  } as unknown as CloudContext['core'];
  const compare = (manifest: ApplicationDataValues['mods']) =>
    reviewMods(core, game, 'fabric', manifest, new AbortController().signal);
  const blocked = async (manifest: ApplicationDataValues['mods']) => {
    const { local, warnings, step } = await compare(manifest);
    expect(local).not.toBeNull();
    expect(warnings.length).toBeGreaterThan(0);
    expect(step).toBeNull();
    return warnings;
  };
  await blocked({ ...remote, loader: 'forge', loaderVersion: '51.0.33' });
  const missing = { ...artifact, id: 'modrinth.extra', releaseId: 'R2', digest: 'c'.repeat(64) };
  const warnings = await blocked({ ...remote, artifacts: [artifact, missing] });
  expect(warnings.some((warning) => warning.includes(missing.id))).toBeTrue();
  await blocked({ ...remote, artifacts: [{ ...artifact, digest: 'b'.repeat(64) }] });
  expect(core.previewModState).not.toHaveBeenCalled();

  const begin = mock(async () => ({ job: 'verified-files' }));
  const signal = new AbortController().signal;
  const collect = (artifacts: typeof remote.artifacts) =>
    collectProfileMods(
      { ...core, manualMods: { ...core.manualMods, begin } } as unknown as typeof core,
      game,
      { ...remote, artifacts },
      signal,
    );
  await expect(collect([{ ...missing, requires: [artifact.id] }])).rejects.toThrow('omits a required');
  expect(begin).not.toHaveBeenCalled();
  const sha512 = 'c'.repeat(128);
  const requested = await collect([artifact, { ...missing, digest: sha512, requires: [artifact.id] }]);
  expect(requested.queue?.job).toBe('verified-files');
  expect(begin).toHaveBeenCalledWith(
    [
      {
        id: missing.id,
        algorithm: 'sha512',
        digest: sha512,
        page: 'https://modrinth.com/mod/extra',
        version: '1',
        releaseId: 'R2',
      },
    ],
    signal,
  );
  expect(core.applyModState).not.toHaveBeenCalled();

  const exact = await compare(remote);
  expect(exact.warnings).toEqual([]);
  expect(core.previewModState).toHaveBeenCalledWith(game.id, 'modrinth:example', true);
  expect(core.applyModState).not.toHaveBeenCalled();
  await exact.step!.apply();
  expect(core.applyModState).toHaveBeenCalledWith(game.id, 'modrinth:example', true, 'verified');
});

test('recovering a cleared profile verifies the local game family and surviving backup before linking', async () => {
  const storage = cloud();
  const id = crypto.randomUUID();
  const backup = {
    profileId: id,
    snapshotId: crypto.randomUUID(),
    worldId: null,
    parentId: null,
    savedAt: '2026-01-01T00:00:00.000Z',
    sourceDevice: '123456789abc',
    nativeScope: null,
    gameVersion: null,
    generation: 1,
    nextChunk: 1,
    bytes: 5,
    sha256: 'c'.repeat(64),
    createdAt: new Date().toISOString(),
    kind: 'vn-save',
    state: 'complete',
  };
  const pc = await device(
    storage,
    'local',
    Object.assign(
      async () =>
        Response.json({
          snapshots: [backup],
          next: null,
          quotaBytes: null,
          usedFiles: 1,
          reservedFiles: 0,
          quotaFiles: 128,
          reservedBytes: 0,
          usedBytes: 5,
          chargedBytes: 2,
        }),
      {
        preconnect: fetch.preconnect,
      },
    ),
  );
  const game = pc.instances[0]!;
  game.kind = 'local';
  const recover = () =>
    pc.handlers.reviewPortableProfile(account, {
      id,
      kind: 'profile',
      instanceId: game.id,
      draft: { label: 'Orbit', edition: 'Deluxe', patch: '' },
    });
  await expect(recover()).rejects.toThrow('game type');
  backup.kind = 'local-save';
  const proposal = await recover();
  backup.kind = 'vn-save';
  await expect(pc.handlers.applyPortableProfile(account, proposal.key, 'push')).rejects.toThrow('game type');
  expect(await lookupProfile(pc.dataDir, catalogUrl, account, game.id)).toBeUndefined();
  backup.kind = 'local-save';
  await pc.handlers.applyPortableProfile(account, (await recover()).key, 'push');
  expect(await lookupProfile(pc.dataDir, catalogUrl, account, game.id)).toBe(id);
  expect(storage.read({ kind: 'profile', id }).value).toMatchObject({ kind: 'local', edition: 'Deluxe' });
});

test('collecting a cloud mod list rereads the linked profile and never queues a provider as a file', async () => {
  const storage = cloud();
  const { instances, handlers, core, create } = await device(storage, 'mods');
  const game = instances[0]!;
  game.kind = 'minecraft';
  game.minecraft = { loader: 'fabric', version: '1.21', fabricVersion: '0.16', prepared: true };
  const id = await create('a', '1.21');
  const selection = { kind: 'mods', id, instanceId: game.id, loader: 'fabric' } as const;
  const begin = mock(async () => ({ job: 'reviewed' }));
  Object.assign(core, { manualMods: { begin }, portableMinecraftMods: async () => ({ managed: [], other: [] }) });
  const file = {
    source: 'local' as const,
    id: 'local.compass',
    version: '',
    releaseId: '',
    enabled: true,
    requires: ['provider.example'],
    digest: '7'.repeat(64),
  };
  const manifest = {
    game: 'rezics.minecraft',
    version: '1.21',
    loader: 'fabric',
    loaderVersion: '0.16',
    artifacts: [file, { ...file, id: 'provider.example', enabled: false, requires: [], digest: '5'.repeat(64) }],
  };
  storage.write(selection, manifest);
  const prior = await handlers.reviewPortableProfile(account, selection);
  expect(prior.choices).toContain('collect');
  storage.write(selection, manifest);
  await expect(handlers.applyPortableProfile(account, prior.key, 'collect')).rejects.toThrow('changed');
  expect(begin).not.toHaveBeenCalled();
  const review = await handlers.reviewPortableProfile(account, selection);
  expect(await handlers.applyPortableProfile(account, review.key, 'collect')).toEqual({ job: 'reviewed' });
  expect(begin.mock.calls).toHaveLength(1);
  expect(begin).toHaveBeenCalledWith(
    [{ id: file.id, algorithm: 'sha256', digest: file.digest }],
    expect.any(AbortSignal),
  );
  expect(storage.read(selection).revision).toBe(2);
});
