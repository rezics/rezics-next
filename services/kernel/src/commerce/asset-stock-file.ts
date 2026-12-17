import { createHash } from 'node:crypto';
import { openSync, closeSync, constants, fstatSync, readSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { shopChunkBytes } from './asset-shop-contract.ts';

export type StockFile = { size: number; read(offset: number): Promise<Buffer> };
const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const checksum = (body: Buffer) => createHash('sha256').update(body).digest('hex');

// Pin every chunk in one startup pass. Large payloads never live in the inventory or cross
// the transaction in one buffer. Do not deliver new bytes if an operator changes the stock.
export function indexStockFile(path: string, size: number, sha256: string, cache: boolean): StockFile {
  const fd = openSync(path, flags);
  const chunks: string[] = [];
  const full = createHash('sha256');
  const scratch = Buffer.alloc(Math.min(size, shopChunkBytes));
  const cached = cache ? Buffer.alloc(size) : undefined;
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size !== size) throw new Error('Test shop length mismatch.');
    for (let offset = 0; offset < size; offset += shopChunkBytes) {
      const chunk = scratch.subarray(0, Math.min(shopChunkBytes, size - offset));
      if (readSync(fd, chunk, 0, chunk.length, offset) !== chunk.length) throw new Error('Incomplete stock file.');
      full.update(chunk);
      chunks.push(checksum(chunk));
      if (cached) chunk.copy(cached, offset);
    }
    if (full.digest('hex') !== sha256) throw new Error('Test shop digest mismatch.');
  } finally {
    closeSync(fd);
  }
  return {
    size,
    async read(offset) {
      const length = Math.min(size - offset, shopChunkBytes);
      if (length <= 0 || offset < 0 || offset % shopChunkBytes !== 0) throw new Error('Invalid file offset.');
      if (cached) return cached.subarray(offset, offset + length);
      const file = await open(path, flags);
      try {
        const stat = await file.stat();
        if (!stat.isFile() || stat.size !== size) throw new Error('Stock changed.');
        const data = Buffer.alloc(length);
        const { bytesRead } = await file.read(data, 0, length, offset);
        if (bytesRead !== length || checksum(data) !== chunks[offset / shopChunkBytes])
          throw new Error('Stock changed.');
        return data;
      } finally {
        await file.close();
      }
    },
  };
}
