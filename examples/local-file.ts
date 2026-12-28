import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

export async function localBytes(path: string, limit: number) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || !info.size || info.size > limit)
      throw new Error('Choose a nonempty regular file within the input limit.');
    const bytes = new Uint8Array(info.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new Error('Input changed. Read the export again.');
      offset += bytesRead;
    }
    const after = await file.stat();
    if (after.size !== info.size || after.mtimeMs !== info.mtimeMs || after.ctimeMs !== info.ctimeMs)
      throw new Error('Input changed. Read the export again.');
    return bytes;
  } finally {
    await file.close();
  }
}
