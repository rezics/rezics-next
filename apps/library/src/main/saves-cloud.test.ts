import { fixtureAccess } from '../../scripts/device-access-fixture';
import { PRIVATE_FILE_CHUNK_BYTES, type PrivateFileInput, type PrivateFileSnapshot } from '@rezics/client';
import { createLauncher } from '@rezics/launcher-core';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { writeBindings } from './profile-bindings';
import { accountStorage } from './save-inventory';
import { createCloud, describeSaves } from './saves-cloud';
import { digest, receiveSave } from './save-transfer';
import { TaskHub } from './task-hub';

const accountId = randomUUID();
const profileId = randomUUID();

function privateStorage(kind: 'local' | 'visual-novel' = 'visual-novel') {
  const snapshots: PrivateFileSnapshot[] = [];
  const profile = { generation: 0, revision: 1 };
  const capacity = { quotaFiles: 128, quotaBytes: 8 * 1024 ** 3, trashBytes: 0 };
  const chunks: { sha256: string; base64: string }[] = [];
  const sent: number[] = [];
  const received: number[] = [];
  const fetcher = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      expect(request.headers.get('authorization')).toBe('DPoP synthetic');
      if (path.endsWith('/application-data/launcher/profile/' + profileId)) {
        return Response.json({
          kind: 'profile',
          id: profileId,
          ...profile,
          writable: true,
          value: { kind, subjectId: null, label: 'Story', edition: '', patch: '' },
        });
      }
      expect(path).toStartWith('/v1/accounts/' + accountId + '/private-files');
      if (path.endsWith('/private-files')) {
        if (request.method === 'GET')
          return Response.json({
            snapshots,
            usedBytes: snapshots.reduce((sum, s) => sum + (s.state === 'complete' ? s.bytes : 0), 0),
            chargedBytes: snapshots.reduce(
              (sum, s) => sum + (s.state === 'complete' ? Math.ceil(s.bytes * 0.4) : 0),
              0,
            ),
            reservedBytes: snapshots.reduce(
              (sum, s) => sum + (s.state === 'complete' ? 0 : s.bytes),
              capacity.trashBytes,
            ),
            next: null,
            usedFiles: snapshots.filter((s) => s.state === 'complete').length,
            reservedFiles: snapshots.filter((s) => s.state === 'uploading').length + Number(capacity.trashBytes > 0),
            quotaFiles: capacity.quotaFiles,
            quotaBytes: capacity.quotaBytes,
          });
        const body = (await request.json()) as PrivateFileInput;
        if (!snapshots.length)
          snapshots.push({
            ...body,
            generation: 1,
            createdAt: new Date().toISOString(),
            nextChunk: 0,
            state: 'uploading',
          });
        expect(body.snapshotId).toBe(snapshots[0]!.snapshotId);
        return Response.json(snapshots[0]);
      }
      const current = snapshots[0]!;
      expect(path).toContain(current.snapshotId);
      if (path.endsWith(':complete')) {
        current.state = 'complete';
        return Response.json(current);
      }
      if (path.endsWith(':retire')) {
        snapshots.shift();
        return Response.json({ done: true });
      }
      const index = Number(path.split('/').at(-1));
      if (request.method === 'PUT') {
        sent.push(index);
        if (sent.length === 2) return Response.json({}, { status: 503 });
        chunks.push((await request.json()) as (typeof chunks)[number]);
        current.nextChunk++;
        return Response.json({ done: true });
      }
      received.push(index);
      if (received.length === 2) return Response.json({}, { status: 429 });
      return Response.json(chunks[index]);
    },
    { preconnect: fetch.preconnect },
  );
  return { snapshots, chunks, sent, received, fetcher, profile, capacity };
}

test('an interrupted VN upload and download resume on the bound edition, with separate restore and deletion', async () => {
  const scratch = resolve(import.meta.dir, '../../.temp');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'cloud-vn-'));
  const dataDir = join(root, 'profile');
  await mkdir(dataDir);
  const tasks = new TaskHub(dataDir);
  try {
    const catalogUrl = 'https://api.example.invalid/v1';
    const core = createLauncher({
      dataDir,
      catalogUrl,
      webUrl: 'https://example.invalid',
      launcherVersion: '0.1.0',
      openExternal: async () => {},
    });
    const executable = join(root, 'story.exe');
    const saveDirectory = join(root, 'private-saves');
    const slot = join(saveDirectory, 'slot');
    const before = Buffer.alloc(PRIVATE_FILE_CHUNK_BYTES + 128, 7);
    await mkdir(saveDirectory);
    await writeFile(executable, 'not part of the save');
    await writeFile(slot, before);
    const { id } = await core.importInstance({ kind: 'visual-novel', name: 'Story', executable, saveDirectory });
    const source = await core.createSnapshot(id, 'Keep this label local');
    const controller = new AbortController();
    const signal = controller.signal;
    const link = (key: string) =>
      writeBindings(dataDir, catalogUrl, accountId, [{ instanceId: id, profileId: key }], signal);
    await link(profileId);
    const storage = privateStorage();
    const desktop = () =>
      createCloud(
        {
          dataDir,
          catalogUrl,
          core,
          tasks,
          authorize: async () => ({ accountId, ...fixtureAccess(catalogUrl, 'synthetic'), signal }),
        },
        storage.fetcher,
      ).handlers;
    let api = desktop();
    const upload = () => api.previewCloudSave(id, profileId, 'upload', source.id);
    const first = await upload();
    expect(storage.snapshots).toHaveLength(0);
    await link(randomUUID());
    await expect(api.applyCloudSave(first.ticket, null)).rejects.toThrow('changed');
    expect(storage.sent).toHaveLength(0);
    await link(profileId);
    // Clearing and recreating the same profile can produce the original revision again.
    const replaced = await upload();
    storage.profile.generation++;
    await expect(api.applyCloudSave(replaced.ticket, null)).rejects.toThrow('changed');
    expect(storage.sent).toHaveLength(0);
    expect(storage.snapshots).toHaveLength(0);
    await expect(api.applyCloudSave((await upload()).ticket, null)).rejects.toThrow('interrupted');
    api = desktop();
    storage.capacity.quotaFiles = 1;
    const resume = await upload();
    expect(resume).toMatchObject({ matching: { nextChunk: 1, state: 'uploading' } });
    await api.applyCloudSave(resume.ticket, null);
    expect(storage.sent).toEqual([0, 1, 1]);
    const bytes = Buffer.concat(storage.chunks.map((c) => Buffer.from(c.base64, 'base64')));
    expect(bytes.includes(root)).toBeFalse();
    expect(bytes.includes('Keep this label local')).toBeFalse();
    expect(bytes.includes('not part of the save')).toBeFalse();
    const remote = storage.snapshots[0]!;
    expect(remote.savedAt).toBe(source.createdAt);
    expect(digest(bytes)).toBe(remote.sha256);
    // A different profile uses discounted space. A new backup still needs its entire reservation.
    storage.snapshots[0] = { ...remote, profileId: randomUUID() };
    const chargedBytes = Math.ceil(remote.bytes * 0.4);
    storage.capacity.quotaBytes = chargedBytes + remote.bytes;
    storage.capacity.trashBytes = 1;
    expect(await api.listCloudSaves(id)).toMatchObject({ remote: [], usedBytes: remote.bytes, chargedBytes });
    storage.capacity.quotaFiles = 2;
    await expect(upload()).rejects.toThrow('No backup slots');
    storage.capacity.quotaFiles++;
    await expect(upload()).rejects.toThrow('not enough space');
    storage.capacity.quotaBytes++;
    expect(await upload()).toMatchObject({ action: 'upload', bytes: remote.bytes });
    storage.snapshots[0] = remote;
    await writeFile(slot, 'later play');
    const download = async () =>
      api.applyCloudSave((await api.previewCloudSave(id, profileId, 'download', remote.snapshotId)).ticket, null);
    await expect(download()).rejects.toThrow('busy');
    api = desktop();
    const imported = await download();
    expect(storage.received).toEqual([0, 1, 1]);
    expect(imported?.id).not.toBe(source.id);
    expect(await readFile(slot, 'utf8')).toBe('later play');
    const review = await core.previewRestore(id, imported!.id);
    await core.restoreSnapshot(id, imported!.id, undefined, review.review!);
    expect(await readFile(slot)).toEqual(before);
    const local = await core.listSnapshots(id);
    const deletion = () => api.previewCloudSave(id, profileId, 'delete', remote.snapshotId);
    const oldUsage = await deletion();
    expect(oldUsage).toMatchObject({ after: { slots: 2, trashFiles: 2, trashBytes: 1 + remote.bytes } });
    storage.capacity.trashBytes++;
    await expect(api.applyCloudSave(oldUsage.ticket, null)).rejects.toThrow('changed');
    const stale = await deletion();
    const variantId = randomUUID();
    storage.snapshots.unshift({ ...remote, snapshotId: variantId, generation: 2, sha256: digest('other variant') });
    await expect(api.applyCloudSave(stale.ticket, null)).rejects.toThrow('changed');
    const variants = (await api.listCloudSaves(id)).remote;
    expect(variants).toHaveLength(2);
    for (const snapshotId of [remote.snapshotId, variantId]) {
      expect(variants.find((snapshot) => snapshot.snapshotId === snapshotId)?.diverged).toBeTrue();
    }
    storage.snapshots.shift();
    await api.applyCloudSave((await deletion()).ticket, null);
    expect(storage.snapshots).toHaveLength(0);
    await writeBindings(dataDir, catalogUrl, accountId, [], signal);
    storage.snapshots.push({ ...remote, snapshotId: randomUUID(), generation: 3 });
    const inventory = accountStorage(
      {
        catalogUrl,
        tasks,
        authorize: async (scopes) => {
          expect(scopes.every((scope) => scope.startsWith('private_file:'))).toBeTrue();
          return { accountId, ...fixtureAccess(catalogUrl, 'synthetic'), signal };
        },
      },
      storage.fetcher,
    ).handlers;
    const orphan = await inventory.inspectAccountStorage();
    const orphanId = orphan.snapshots[0]!.snapshotId;
    storage.snapshots[0]!.state = 'uploading';
    await expect(inventory.removeAccountSave(orphan.review, orphanId)).rejects.toThrow('changed');
    await inventory.removeAccountSave((await inventory.inspectAccountStorage()).review, orphanId);
    expect(storage.snapshots).toHaveLength(0);
    expect(await core.listSnapshots(id)).toEqual(local);
    expect(await readFile(slot)).toEqual(before);
  } finally {
    await tasks.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('a malformed resumed download never reaches import and the next attempt starts fresh', async () => {
  const scratch = resolve(import.meta.dir, '../../.temp');
  await mkdir(scratch, { recursive: true });
  const cache = await mkdtemp(join(scratch, 'cloud-chunks-'));
  const bytes = Buffer.alloc(PRIVATE_FILE_CHUNK_BYTES + 1, 3);
  const record: PrivateFileSnapshot = {
    snapshotId: randomUUID(),
    profileId,
    kind: 'vn-save',
    worldId: null,
    generation: 5,
    state: 'complete',
    parentId: null,
    savedAt: '2026-01-01T00:00:00.000Z',
    sourceDevice: '123456789abc',
    nativeScope: null,
    gameVersion: null,
    createdAt: new Date().toISOString(),
    nextChunk: 2,
    bytes: bytes.length,
    sha256: digest(bytes),
  };
  const control = { signal: new AbortController().signal, progress() {} };
  const attempts: number[] = [];
  let imported = 0;
  const attempt = () =>
    receiveSave(
      cache,
      record,
      control,
      async (index) => {
        attempts.push(index);
        if (attempts.length === 1) return Buffer.alloc(PRIVATE_FILE_CHUNK_BYTES);
        if (attempts.length === 2) throw new Error('offline');
        return bytes.subarray(index * PRIVATE_FILE_CHUNK_BYTES, (index + 1) * PRIVATE_FILE_CHUNK_BYTES);
      },
      async () => ++imported,
    );
  try {
    await expect(attempt()).rejects.toThrow('offline');
    await expect(attempt()).rejects.toThrow('checksum');
    expect(imported).toBe(0);
    await attempt();
    expect(attempts).toEqual([0, 1, 1, 0, 1]);
    expect(imported).toBe(1);
    const successor = {
      ...record,
      snapshotId: randomUUID(),
      generation: 6,
      parentId: record.snapshotId,
      sha256: digest('newer'),
    };
    expect(describeSaves([successor, record], [], []).some((s) => s.diverged)).toBeFalse();
    const older = {
      ...successor,
      snapshotId: randomUUID(),
      generation: 7,
      sha256: digest('earlier'),
      savedAt: '2025-12-25T00:00:00.000Z',
      createdAt: '2026-12-26T00:00:00.000Z',
    };
    expect(describeSaves([older, successor, record], [], [])).toMatchObject([
      { diverged: true, commonGeneration: 5, savedAt: older.savedAt },
      { diverged: true, commonGeneration: 5 },
      { diverged: false },
    ]);
  } finally {
    await rm(cache, { recursive: true, force: true });
  }
});

test('local games transfer only a confirmed, linked snapshot and restore separately on the receiving PC', async () => {
  const scratch = resolve(import.meta.dir, '../../.temp');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'cloud-local-'));
  const storage = privateStorage('local');
  const catalogUrl = 'https://api.example.invalid/v1';
  const hubs: TaskHub[] = [];
  async function device(name: string, readOnly: boolean) {
    const home = join(root, name);
    const dataDir = join(home, 'profile');
    const executable = join(home, 'play.exe');
    const saves = join(home, 'saves');
    await mkdir(dataDir, { recursive: true });
    await mkdir(saves);
    await writeFile(executable, 'private program');
    const core = createLauncher({
      dataDir,
      catalogUrl,
      webUrl: 'https://example.invalid',
      launcherVersion: '0.1.0',
      openExternal: async () => {},
    });
    const { id } = await core.importInstance({ kind: 'local', name: 'Orbit', executable });
    const tasks = new TaskHub(dataDir);
    hubs.push(tasks);
    const controller = new AbortController();
    const { signal } = controller;
    await writeBindings(dataDir, catalogUrl, accountId, [{ instanceId: id, profileId }], signal);
    const api = () =>
      createCloud(
        {
          dataDir,
          catalogUrl,
          tasks,
          core,
          authorize: async (scopes) => {
            if (readOnly) expect(scopes).toEqual(['private_file:read']);
            return { accountId, signal, ...fixtureAccess(catalogUrl, 'synthetic') };
          },
        },
        storage.fetcher,
      ).handlers;
    const select = async (saveDirectory: string) =>
      core.updateLocalGameSettings(id, { saveDirectory }, (await core.readLocalGameSettings(id)).revision);
    return { core, api, id, saves, select, controller, slot: join(saves, 'slot.sav'), dataDir };
  }
  try {
    const a = await device('first', false);
    const b = await device('second', true);
    const original = Buffer.alloc(PRIVATE_FILE_CHUNK_BYTES + 3, 6);
    await writeFile(a.slot, original);
    await writeFile(b.slot, 'current');
    const implicit = await a.core.createSnapshot(a.id);
    let source = a.api();
    expect((await source.listCloudSaves(a.id)).folder).toBeUndefined();
    await a.select(a.saves);
    await b.select(b.saves);
    const upload = (id: string) => source.previewCloudSave(a.id, profileId, 'upload', id);
    await expect(upload(implicit.id)).rejects.toThrow('dedicated');
    const secondExecutable = join(root, 'other.exe');
    await writeFile(secondExecutable, 'other program');
    const sibling = await a.core.importInstance({
      kind: 'local',
      name: 'Another edition',
      executable: secondExecutable,
      saveDirectory: a.saves,
    });
    expect((await source.listCloudSaves(a.id)).folder).toBeUndefined();
    const siblingSaves = join(root, 'other-saves');
    await mkdir(siblingSaves);
    await a.core.updateLocalGameSettings(
      sibling.id,
      { saveDirectory: siblingSaves },
      (await a.core.readLocalGameSettings(sibling.id)).revision,
    );
    for (const name of ['launch.exe', 'token.dat', 'notes.txt', '.env', 'config.json']) {
      const extra = join(a.saves, name);
      await writeFile(extra, 'private');
      await expect(upload((await a.core.createSnapshot(a.id)).id)).rejects.toThrow('dedicated');
      await rm(extra);
    }
    const outside = join(root, 'secret');
    await writeFile(outside, 'do not transfer');
    const linked = join(a.saves, 'other.sav');
    await link(outside, linked);
    await expect(upload((await a.core.createSnapshot(a.id)).id)).rejects.toThrow('dedicated');
    await rm(linked);
    if (process.platform !== 'win32') {
      await symlink(outside, linked);
      await expect(a.core.createSnapshot(a.id)).rejects.toThrow('link');
      await rm(linked);
    }
    const good = await a.core.createSnapshot(a.id, 'private label');
    const review = () => upload(good.id);
    const first = await review();
    expect(first).toMatchObject({ folder: a.saves, files: [{ name: 'slot.sav', bytes: original.length }] });
    await expect(source.applyCloudSave(first.ticket, null)).rejects.toThrow('confirm');
    const moved = await review();
    const replacement = join(root, 'another');
    await mkdir(replacement);
    await a.select(replacement);
    await expect(source.applyCloudSave(moved.ticket, null, true)).rejects.toThrow('changed');
    await expect(review()).rejects.toThrow('dedicated');
    await a.select(a.saves);
    const damaged = await review();
    const backup = join(a.dataDir, 'instances', a.id, 'snapshots', good.id, 'selected', 'slot.sav');
    await writeFile(backup, Buffer.alloc(original.length, 8));
    await expect(source.applyCloudSave(damaged.ticket, null, true)).rejects.toThrow();
    expect(storage.snapshots).toHaveLength(0);
    await writeFile(backup, original);
    await writeFile(a.slot, 'newer local progress');
    await expect(source.applyCloudSave((await review()).ticket, null, true)).rejects.toThrow('interrupted');
    source = a.api();
    const retry = await review();
    expect(retry).toMatchObject({ matching: { nextChunk: 1, state: 'uploading' } });
    await source.applyCloudSave(retry.ticket, null, true);
    const remote = storage.snapshots[0]!;
    expect(remote).toMatchObject({ kind: 'local-save', worldId: null, profileId, state: 'complete' });
    const bytes = Buffer.concat(storage.chunks.map((part) => Buffer.from(part.base64, 'base64')));
    expect(digest(bytes)).toBe(remote.sha256);
    for (const excluded of [root, a.id, 'private program', 'private label', 'do not transfer', 'newer local progress'])
      expect(bytes.includes(excluded)).toBeFalse();
    const receiver = b.api();
    const download = () => receiver.previewCloudSave(b.id, profileId, 'download', remote.snapshotId);
    const stale = await download();
    expect(stale.folder).toBe(b.saves);
    await rename(b.saves, b.saves + '-old');
    await mkdir(b.saves);
    await expect(receiver.applyCloudSave(stale.ticket, null, true)).rejects.toThrow('changed');
    await rm(b.saves, { recursive: true });
    await rename(b.saves + '-old', b.saves);
    await expect(receiver.applyCloudSave((await download()).ticket, null, true)).rejects.toThrow('busy');
    const imported = await receiver.applyCloudSave((await download()).ticket, null, true);
    expect(storage.received).toEqual([0, 1, 1]);
    expect(await readFile(b.slot, 'utf8')).toBe('current');
    const id = imported!.id;
    const preview = () => b.core.previewRestore(b.id, id);
    const target = await preview();
    expect(target.targets[0]?.path).toBe(b.saves);
    await writeFile(b.slot, 'changed');
    await expect(b.core.restoreSnapshot(b.id, id, undefined, target.review!)).rejects.toThrow('changed');
    await writeFile(join(b.saves, 'notes.txt'), 'keep this');
    await expect(preview()).rejects.toThrow('unsupported');
    await rm(join(b.saves, 'notes.txt'));
    await b.select(replacement);
    await expect(preview()).rejects.toThrow('changed');
    await b.select(b.saves);
    const accountReview = await download();
    b.controller.abort();
    await expect(receiver.applyCloudSave(accountReview.ticket, null, true)).rejects.toThrow('changed');
    await b.core.restoreSnapshot(b.id, id, undefined, (await preview()).review!);
    expect(await readFile(b.slot)).toEqual(original);
    expect((await b.core.listSnapshots(b.id)).some((s) => s.label === 'Before restore')).toBeTrue();
    expect(await readFile(a.slot, 'utf8')).toBe('newer local progress');
    expect(await readFile(outside, 'utf8')).toBe('do not transfer');
  } finally {
    await Promise.all(hubs.map((tasks) => tasks.close()));
    await rm(root, { recursive: true, force: true });
  }
});
