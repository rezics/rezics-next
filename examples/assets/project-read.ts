import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

let remaining = 32 * 1024 ** 2;
export async function read(path: string): Promise<unknown> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || !info.size || info.size > 8 * 1024 ** 2 || info.size > remaining)
      throw new Error('Choose regular JSON files up to 8 MiB each and 32 MiB total.');
    const bytes = new Uint8Array(info.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new Error('Input changed. Read the export again.');
      offset += bytesRead;
    }
    const after = await file.stat();
    if (after.size !== info.size || after.mtimeMs !== info.mtimeMs || after.ctimeMs !== info.ctimeMs)
      throw new Error('Input changed. Read the export again.');
    remaining -= bytes.length;
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      throw new Error('Expected a UTF-8 JSON document.');
    }
  } finally {
    await file.close();
  }
}
