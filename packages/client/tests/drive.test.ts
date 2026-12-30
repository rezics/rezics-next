import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { DRIVE_CHUNK_BYTES, type DriveCall, type DriveRequest, type DriveResponse } from '@rezics/operations/drive';
import { digestFile, downloadStream, uploadFile } from '../src/drive.ts';

test('resuming a Drive upload verifies the whole selection and uses the server prefix with stable retry keys', async () => {
  const file = new Blob([new Uint8Array(DRIVE_CHUNK_BYTES), 'end']);
  const sha256 = await digestFile(file);
  const upload = {
    id: crypto.randomUUID(),
    name: 'main',
    parentId: null,
    fileId: null,
    bytes: file.size,
    sha256,
    nextIndex: 0,
    expiresAt: new Date().toISOString(),
  };
  const sent: string[] = [];
  const call: DriveCall = async <K extends keyof DriveRequest>(op: K, input: DriveRequest[K], key?: string) => {
    if (op === 'status') return { ...upload, nextIndex: 1 } as DriveResponse[K];
    sent.push(String(key));
    if (op === 'append') {
      expect(input).toMatchObject({
        index: 1,
        base64: 'ZW5k',
        sha256: createHash('sha256').update('end').digest('hex'),
      });
      return { nextIndex: 2 } as DriveResponse[K];
    }
    if (op === 'complete')
      return {
        id: upload.id,
        fileId: crypto.randomUUID(),
        bytes: file.size,
        sha256,
        createdAt: new Date().toISOString(),
      } as DriveResponse[K];
    throw new Error('Unexpected operation');
  };
  const options = { resume: upload, name: upload.name, parentId: null };
  await expect(uploadFile(call, new Blob([file.slice(0, -1), 'x']), options)).rejects.toMatchObject({ status: 409 });
  expect(sent).toEqual([]);
  expect((await uploadFile(call, file, options)).sha256).toBe(sha256);
  expect(sent).toEqual([upload.id + '-1', upload.id + '-complete']);
});

test('valid Drive chunks from different versions cannot be committed as one verified download', async () => {
  const version = {
    id: crypto.randomUUID(),
    fileId: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    bytes: DRIVE_CHUNK_BYTES + 1,
    sha256: await digestFile(new Blob([new Uint8Array(DRIVE_CHUNK_BYTES), 'x'])),
  };
  const requested: number[] = [];
  const stream = downloadStream(async (_op, { index }) => {
    requested.push(index);
    const bytes = index === 0 ? Buffer.alloc(DRIVE_CHUNK_BYTES) : Buffer.from('y');
    return { index, base64: bytes.toString('base64'), sha256: createHash('sha256').update(bytes).digest('hex') };
  }, version);
  const reader = stream.getReader();
  expect(requested).toEqual([]);
  expect((await reader.read()).value?.length).toBe(DRIVE_CHUNK_BYTES);
  expect(requested).toEqual([0]);
  await expect(reader.read()).rejects.toMatchObject({ status: 422 });
});
