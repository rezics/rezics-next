import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, link, unlink, type FileHandle } from 'node:fs/promises';
import { resolve } from 'node:path';
import { SHOP_CHUNK_BYTES, SHOP_FILE_BYTES, decodeShopChunk, type ShopChunk } from '@rezics/client';

type Pin = { size: number; sha256: string };
function validate({ size, sha256 }: Pin) {
  if (!Number.isSafeInteger(size) || size < 1 || size > SHOP_FILE_BYTES || !/^[a-f0-9]{64}$/.test(sha256))
    throw new Error('Invalid file pin.');
}
const safe = constants.O_NOFOLLOW | constants.O_NONBLOCK;
async function hashLocal(file: FileHandle, size: number) {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(SHOP_CHUNK_BYTES);
  for (let offset = 0; offset < size; offset += buffer.length) {
    const count = Math.min(buffer.length, size - offset);
    if ((await file.read(buffer, 0, count, offset)).bytesRead !== count) throw new Error('Short read.');
    hash.update(buffer.subarray(0, count));
  }
  return hash.digest('hex');
}

/** A new private staging file in a directory controlled by the caller. Retry always checks a fresh
 * authorization, even if an interrupted job had already persisted its last byte. */
export async function downloadShopFile(
  pin: Pin,
  output: string,
  resume: boolean,
  read: (offset: number) => Promise<ShopChunk>,
) {
  validate(pin);
  const destination = resolve(output);
  const partial = destination + '.' + pin.sha256 + '.part';
  const handle = await open(
    partial,
    constants.O_RDWR | safe | (resume ? 0 : constants.O_CREAT | constants.O_EXCL),
    0o600,
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > pin.size) throw new Error('Unexpected staging file.');
    const start = Math.floor(Math.min(stat.size, pin.size - 1) / SHOP_CHUNK_BYTES) * SHOP_CHUNK_BYTES;
    for (let offset = start; offset < pin.size;) {
      const part = decodeShopChunk(pin, offset, await read(offset));
      if ((await handle.write(part, 0, part.length, offset)).bytesWritten !== part.length)
        throw new Error('Short write.');
      offset += part.length;
    }
    await handle.sync();
    if ((await handle.stat()).size !== pin.size || (await hashLocal(handle, pin.size)) !== pin.sha256)
      throw new Error('Invalid delivery.');
    await link(partial, destination);
  } finally {
    await handle.close();
  }
  await unlink(partial);
}

export async function uploadShopFile(
  pin: Pin,
  input: string,
  start: number,
  write: (offset: number, data: string) => Promise<void>,
) {
  validate(pin);
  const handle = await open(input, constants.O_RDONLY | safe);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size !== pin.size || (await hashLocal(handle, pin.size)) !== pin.sha256)
      throw new Error('Choose the approved file.');
    const buffer = Buffer.alloc(SHOP_CHUNK_BYTES);
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      start > stat.size ||
      (start < stat.size && start % buffer.length !== 0)
    )
      throw new Error('Invalid upload offset.');
    for (let offset = start; offset < stat.size; offset += buffer.length) {
      const count = Math.min(buffer.length, stat.size - offset);
      if ((await handle.read(buffer, 0, count, offset)).bytesRead !== count) throw new Error('Short read.');
      await write(offset, buffer.subarray(0, count).toString('base64'));
    }
  } finally {
    await handle.close();
  }
}
