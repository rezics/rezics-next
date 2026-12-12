import type { ApplicationDataKey, ApplicationDataRecord, ApplicationDataValues } from '@rezics/client';
import type { Instance, PlayerCollection, VisualNovelJournalDraft } from '@rezics/launcher-contract';
import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { CloudContext } from './cloud-context';
import { lookupProfile } from './profile-bindings';
import { compareManifests, reviewMods } from './profile-mods';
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
        return { accountId: account, signal: controller.signal, token: 'synthetic' };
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
  return { dataDir, handlers, create, local, writes, collections, controller, instances };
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

test('missing loaders, withdrawn files and digest drift block reconstruction, verified toggles need a separate decision', async () => {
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
  expect(compareManifests(null, remote).join(' ')).toMatch(/loader.*Missing modrinth.example/);
  let applied = false;
  let digest = 'b'.repeat(64);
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
          ...remote.artifacts[0],
          id: 'modrinth:example',
          enabled: false,
          modDetails: { integrity: { digest }, requires: [] },
        },
      ],
    }),
    previewModState: async () => ({ enabled: true, revision: 'verified', changes: [{ id: 'modrinth:example' }] }),
    applyModState: async () => {
      applied = true;
    },
  } as unknown as CloudContext['core'];
  const compare = () => reviewMods(core, game, 'fabric', remote, new AbortController().signal);
  expect((await compare()).step).toBeNull();
  digest = 'a'.repeat(64);
  const exact = await compare();
  expect(applied).toBe(false);
  await exact.step!.apply();
  expect(applied).toBe(true);
});

test('recovering a cleared profile verifies the local game family and surviving backup before linking', async () => {
  const storage = cloud();
  const id = crypto.randomUUID();
  const backup = {
    profileId: id,
    snapshotId: crypto.randomUUID(),
    worldId: null,
    parentId: null,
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
    Object.assign(async () => Response.json({ snapshots: [backup], quotaBytes: 8 * 1024 ** 3, usedBytes: 5 }), {
      preconnect: fetch.preconnect,
    }),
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
  backup.state = 'deleting';
  await expect(pc.handlers.applyPortableProfile(account, proposal.key, 'push')).rejects.toThrow('game type');
  expect(await lookupProfile(pc.dataDir, catalogUrl, account, game.id)).toBeUndefined();
  backup.state = 'complete';
  await pc.handlers.applyPortableProfile(account, (await recover()).key, 'push');
  expect(await lookupProfile(pc.dataDir, catalogUrl, account, game.id)).toBe(id);
  expect(storage.read({ kind: 'profile', id }).value).toMatchObject({ kind: 'local', edition: 'Deluxe' });
});
