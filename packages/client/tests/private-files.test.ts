import { expect, test } from 'bun:test';
import {
  beginPrivateFile,
  deletePrivateFile,
  downloadPrivateFileChunk,
  listPrivateFiles,
  uploadPrivateFileChunk,
  type PrivateFileInput,
  type PrivateFileSnapshot,
} from '../src/index.ts';
import { recordingClient } from './recording-client.ts';

const account = '019a1b2c-3d4e-7f00-8a00-000000000001';
const input: PrivateFileInput = {
  snapshotId: crypto.randomUUID(),
  profileId: 'edition-one',
  parentId: null,
  savedAt: '2026-01-01T00:00:00.000Z',
  sourceDevice: '123456789abc',
  nativeScope: null,
  gameVersion: null,
  worldId: null,
  kind: 'vn-save',
  bytes: 3,
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
};
const current: PrivateFileSnapshot = {
  ...input,
  generation: 2,
  createdAt: '2026-12-01T01:02:03Z',
  state: 'complete',
  nextChunk: 1,
};
const path = `https://kernel.test/v1/accounts/${account}/private-files/${input.snapshotId}`;

function fixture(replies: unknown[]) {
  const { client, sent: requests } = recordingClient(
    replies.map((reply) => (reply instanceof Response ? reply : Response.json(reply))),
    { headers: { authorization: 'Bearer private' } },
  );
  return { client, requests };
}

test('transport confines bytes to the account endpoint, verifies downloads and withdraws a snapshot in one command', async () => {
  const wire = { base64: 'YWJj', sha256: input.sha256 };
  const { client, requests } = fixture([{ done: true }, wire, { ...wire, base64: 'Y2Jh' }, { done: true }]);
  const source = new TextEncoder().encode('abc');
  await uploadPrivateFileChunk(client, account, input.snapshotId, 0, source);
  expect(await requests[0]!.json()).toEqual(wire);
  expect(await downloadPrivateFileChunk(client, account, input.snapshotId, 0)).toEqual(source);
  await expect(downloadPrivateFileChunk(client, account, input.snapshotId, 0)).rejects.toMatchObject({ status: 422 });
  await deletePrivateFile(client, account, input.snapshotId);
  expect(requests.map((request) => [request.method, request.url])).toEqual([
    ['PUT', path + '/chunks/0'],
    ['GET', path + '/chunks/0'],
    ['GET', path + '/chunks/0'],
    ['POST', path + ':retire'],
  ]);
  for (const request of requests) {
    expect(request.headers.get('authorization')).toBe('Bearer private');
    expect(request.redirect).toBe('error');
  }
});

test('reject path or metadata injection before sending, and reject a mismatched receipt or inconsistent inventory', async () => {
  const { client, requests } = fixture([
    { ...current, profileId: 'edition-two' },
    {
      snapshots: [current],
      usedFiles: 1,
      reservedFiles: 0,
      quotaFiles: 128,
      usedBytes: 0,
      chargedBytes: 0,
      reservedBytes: 0,
      next: null,
      quotaBytes: 8 * 1024 ** 3,
    },
    Response.json({ note: 'never quote private metadata' }, { status: 403 }),
  ]);
  await expect(beginPrivateFile(client, account, { ...input, worldId: 'extra' })).rejects.toMatchObject({
    status: 400,
  });
  await expect(
    beginPrivateFile(client, account, { ...input, path: 'secret' } as PrivateFileInput),
  ).rejects.toMatchObject({ status: 400 });
  await expect(deletePrivateFile(client, '../', input.snapshotId)).rejects.toMatchObject({ status: 400 });
  await expect(downloadPrivateFileChunk(client, account, input.snapshotId, -1)).rejects.toMatchObject({ status: 400 });
  expect(requests).toHaveLength(0);
  await expect(beginPrivateFile(client, account, input)).rejects.toMatchObject({ status: 502 });
  await expect(listPrivateFiles(client, account)).rejects.toMatchObject({ status: 502 });
  await expect(listPrivateFiles(client, account)).rejects.toMatchObject({
    status: 403,
    message: 'Private file request failed (403).',
  });
});

test('local saves round-trip in mixed inventory and cannot carry a world ID', async () => {
  const local: PrivateFileInput = { ...input, snapshotId: crypto.randomUUID(), kind: 'local-save' };
  const copy = { ...current, ...local, generation: 3 };
  const inventory = {
    snapshots: [copy, current],
    usedBytes: 6,
    usedFiles: 2,
    reservedFiles: 0,
    quotaFiles: 128,
    chargedBytes: 4,
    reservedBytes: 0,
    quotaBytes: 8 * 1024 ** 3,
  };
  const { client, requests } = fixture([
    copy,
    { ...inventory, next: null },
    { ...inventory, next: null, snapshots: [{ ...copy, worldId: 'unexpected' }, current] },
    { ...inventory, next: null, chargedBytes: 7 },
  ]);
  await expect(beginPrivateFile(client, account, { ...local, worldId: 'world' })).rejects.toMatchObject({
    status: 400,
  });
  expect(requests).toHaveLength(0);
  expect(await beginPrivateFile(client, account, local)).toEqual(copy);
  expect(await listPrivateFiles(client, account)).toEqual({ ...inventory, trashFiles: 0, trashBytes: 0 });
  await expect(listPrivateFiles(client, account)).rejects.toMatchObject({ status: 502 });
  await expect(listPrivateFiles(client, account)).rejects.toMatchObject({ status: 502 });
});

test('complete inventory spans pages without a hard cap, splitting active reservations from owned saves', async () => {
  const snapshots = Array.from({ length: 128 }, (_, i) => ({
    ...current,
    snapshotId: crypto.randomUUID(),
    generation: 130 - i,
  }));
  const pending = { ...current, state: 'uploading', nextChunk: 0 };
  const usage = {
    usedFiles: 128,
    reservedFiles: 2,
    quotaFiles: 130,
    usedBytes: 384,
    chargedBytes: 0,
    reservedBytes: 8,
    quotaBytes: null,
  };
  const first = { ...usage, snapshots, next: 2 };
  const last = { ...usage, snapshots: [pending], next: null };
  const { client, requests } = fixture([first, last]);
  expect(await listPrivateFiles(client, account)).toEqual({
    ...usage,
    trashFiles: 1,
    trashBytes: 5,
    snapshots: [...snapshots, pending],
  });
  expect(new URL(requests[1]!.url).searchParams.get('before')).toBe('2');
  for (const changed of [{ reservedBytes: 0 }, { chargedBytes: 1 }, { quotaFiles: 129 }, { reservedFiles: 1 }]) {
    const stale = fixture([first, { ...last, ...changed }]);
    await expect(listPrivateFiles(stale.client, account)).rejects.toMatchObject({ status: 409 });
  }
});
