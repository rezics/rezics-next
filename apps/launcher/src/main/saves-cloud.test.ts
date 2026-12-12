import { PRIVATE_FILE_CHUNK_BYTES, type PrivateFileInput, type PrivateFileSnapshot } from '@rezics/client';
import { createLauncher } from '@rezics/launcher-core';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { writeBindings } from './profile-bindings';
import { accountStorage } from './save-inventory';
import { createCloud, describeSaves } from './saves-cloud';
import { digest, receiveSave } from './save-transfer';
import { TaskHub } from './task-hub';

const accountId = randomUUID();
const profileId = randomUUID();

function privateStorage() {
  const snapshots: PrivateFileSnapshot[] = [];
  const profile = { generation: 0, revision: 1 };
  const chunks: { sha256: string; base64: string }[] = [];
  const sent: number[] = [];
  const received: number[] = [];
  const fetcher = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      expect(request.headers.get('authorization')).toBe('Bearer synthetic');
      if (path.endsWith('/application-data/launcher/profile/' + profileId)) {
        return Response.json({
          kind: 'profile',
          id: profileId,
          ...profile,
          writable: true,
          value: { kind: 'visual-novel', subjectId: null, label: 'Story', edition: '', patch: '' },
        });
      }
      expect(path).toStartWith('/v1/accounts/' + accountId + '/private-files');
      if (path.endsWith('/private-files')) {
        if (request.method === 'GET')
          return Response.json({
            snapshots,
            usedBytes: snapshots.reduce((sum, s) => sum + s.bytes, 0),
            quotaBytes: 8 * 1024 ** 3,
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
  return { snapshots, chunks, sent, received, fetcher, profile };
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
        { dataDir, catalogUrl, core, tasks, authorize: async () => ({ accountId, token: 'synthetic', signal }) },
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
    const resume = await upload();
    expect(resume).toMatchObject({ matching: { nextChunk: 1, state: 'uploading' } });
    await api.applyCloudSave(resume.ticket, null);
    expect(storage.sent).toEqual([0, 1, 1]);
    const bytes = Buffer.concat(storage.chunks.map((c) => Buffer.from(c.base64, 'base64')));
    expect(bytes.includes(root)).toBeFalse();
    expect(bytes.includes('Keep this label local')).toBeFalse();
    expect(bytes.includes('not part of the save')).toBeFalse();
    const remote = storage.snapshots[0]!;
    expect(digest(bytes)).toBe(remote.sha256);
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
    const stale = await deletion();
    storage.snapshots.unshift({ ...remote, snapshotId: randomUUID(), generation: 2, sha256: digest('other variant') });
    await expect(api.applyCloudSave(stale.ticket, null)).rejects.toThrow('changed');
    expect((await api.listCloudSaves(id)).remote.every((s) => s.diverged)).toBeTrue();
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
          return { accountId, token: 'synthetic', signal };
        },
      },
      storage.fetcher,
    ).handlers;
    const orphan = await inventory.inspectAccountStorage();
    const orphanId = orphan.snapshots[0]!.snapshotId;
    storage.snapshots[0]!.state = 'deleting';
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
  } finally {
    await rm(cache, { recursive: true, force: true });
  }
});
